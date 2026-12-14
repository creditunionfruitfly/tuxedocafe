/** Derive continuous resident strand coordinates from the actual flow atlas and registered mesh. */
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPixels } from 'ndarray-pixels';
import { sculptSurface } from '../../art/cats/luxe.ts';
import { io } from './gltf.ts';
import { integrateFurPhase } from '../engine/integrate-fur-phase.ts';

const ROOT = 'public/assets/art/cats';
const MIP = 1; // 512² retains regional comb direction while reducing compressed noise.
const RGBA32 = 13; // Basis Universal transcoder format used by Three's KTX2Loader.

interface BasisFile {
  isValid(): boolean;
  getWidth(): number;
  getHeight(): number;
  getLevels(): number;
  startTranscoding(): number;
  getImageLevelInfo(level: number, layer: number, face: number): { origWidth: number; origHeight: number };
  getImageTranscodedSizeInBytes(level: number, layer: number, face: number, format: number): number;
  transcodeImage(target: Uint8Array, level: number, layer: number, face: number, format: number, flags: number, x: number, y: number): number;
  close(): void;
  delete(): void;
}
interface BasisModule { initializeBasis(): void; KTX2File: new (data: Uint8Array) => BasisFile }

export async function basis(): Promise<BasisModule> {
  const directory = new URL('../../node_modules/three/examples/jsm/libs/basis/', import.meta.url);
  const script = readFileSync(fileURLToPath(new URL('basis_transcoder.js', directory)), 'utf8');
  const wasmBinary = new Uint8Array(readFileSync(fileURLToPath(new URL('basis_transcoder.wasm', directory))));
  const sandbox: { module: { exports: unknown }; exports: object; [key: string]: unknown } = {
    module: { exports: {} }, exports: {}, console, WebAssembly, Uint8Array, ArrayBuffer,
    TextDecoder, TextEncoder, setTimeout, clearTimeout, performance,
  };
  runInNewContext(script, sandbox, { filename: 'basis_transcoder.js' });
  const factory = sandbox.module.exports as (options: { wasmBinary: Uint8Array }) => Promise<BasisModule>;
  if (typeof factory !== 'function') throw new Error('Three Basis transcoder did not initialize');
  const module = await factory({ wasmBinary });
  module.initializeBasis();
  return module;
}

export function decodeFlow(module: BasisModule, path: string, mip = MIP): { rgba: Uint8Array; width: number; height: number } {
  const file = new module.KTX2File(new Uint8Array(readFileSync(path)));
  try {
    if (!file.isValid() || file.getWidth() !== 1024 || file.getHeight() !== 1024 || file.getLevels() <= mip) {
      throw new Error(`${path}: expected valid 1024² flow with mips`);
    }
    if (!file.startTranscoding()) throw new Error(`${path}: Basis transcoding failed to start`);
    const { origWidth: width, origHeight: height } = file.getImageLevelInfo(mip, 0, 0);
    const rgba = new Uint8Array(file.getImageTranscodedSizeInBytes(mip, 0, 0, RGBA32));
    if (!file.transcodeImage(rgba, mip, 0, 0, RGBA32, 0, -1, -1) || rgba.length !== width * height * 4) {
      throw new Error(`${path}: Basis RGBA32 decode failed`);
    }
    return { rgba, width, height };
  } finally {
    file.close();
    file.delete();
  }
}

async function decodeRaster(path: string): Promise<{ rgba: Uint8Array; width: number; height: number }> {
  const pixels = await getPixels(readFileSync(path), path.endsWith('.png') ? 'image/png' : 'image/jpeg');
  const [width, height, channels] = pixels.shape;
  if (!width || !height || channels !== 4) throw new Error(`${path}: expected RGB/RGBA flow image`);
  // ndarray-pixels returns contiguous RGBA bytes with [x,y,channel] indexing.
  return { rgba: Uint8Array.from(pixels.data), width, height };
}

function sampleFlow(image: { rgba: Uint8Array; width: number; height: number }, u: number, v: number, result: Float32Array, offset: number): void {
  const { rgba, width, height } = image;
  if (!Number.isFinite(u) || !Number.isFinite(v)) throw new Error('Non-finite fur UV');
  // glTF UV0 is registered to top-left atlas rows. Match clamp-to-edge bilinear sampling.
  const x = Math.min(width - 1, Math.max(0, u * width - 0.5));
  const y = Math.min(height - 1, Math.max(0, v * height - 0.5));
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1);
  const fx = x - x0, fy = y - y0;
  for (let channel = 0; channel < 3; channel++) {
    const a = rgba[(y0 * width + x0) * 4 + channel]! * (1 - fx) + rgba[(y0 * width + x1) * 4 + channel]! * fx;
    const b = rgba[(y1 * width + x0) * 4 + channel]! * (1 - fx) + rgba[(y1 * width + x1) * 4 + channel]! * fx;
    result[offset + channel] = ((a * (1 - fy) + b * fy) / 255) * 2 - 1;
  }
}

function binaryLE(phase: Float32Array): Buffer {
  const out = Buffer.allocUnsafe(phase.length * 4);
  for (let i = 0; i < phase.length; i++) out.writeFloatLE(phase[i]!, i * 4);
  return out;
}

export async function buildResidentFurPhase(): Promise<void> {
  const started = performance.now();
  const decoder = await basis();
  const catalog = JSON.parse(readFileSync('data/cats.json', 'utf8')) as { cats: { id: string }[] };
  const ids = catalog.cats.map(cat => cat.id);
  const textureManifest = JSON.parse(readFileSync('art/cats/textures/sources.json', 'utf8')) as { maps: Record<string, unknown> };
  if (!ids.length || new Set(ids).size !== ids.length || ids.some(id => !/^[a-z0-9-]+$/.test(id))) {
    throw new Error('Invalid or duplicate resident IDs in data/cats.json');
  }
  const meshes = [];
  for (let lod = 0; lod < 3; lod++) {
    const document = await io.read(`${ROOT}/cat_master_lod${lod}.glb`);
    const body = document.getRoot().listMeshes().find(mesh => mesh.getName() === 'cat_body');
    const fur = body?.listPrimitives().filter(part => part.getMaterial()?.getName() === 'cat_fur') ?? [];
    if (fur.length !== 1) throw new Error(`LOD${lod}: expected exactly one cat_fur primitive, got ${fur.length}`);
    const part = fur[0]!;
    const positions = part.getAttribute('POSITION'), normals = part.getAttribute('NORMAL');
    const uvs = part.getAttribute('TEXCOORD_0'), indices = part.getIndices();
    if (!positions || !normals || !uvs || !indices || normals.getCount() !== positions.getCount() || uvs.getCount() !== positions.getCount()) {
      throw new Error(`LOD${lod}: fur primitive lacks registered positions, normals, indices or UV0`);
    }
    const count = positions.getCount(), xyz = new Float32Array(count * 3), normal = new Float32Array(count * 3), uv = new Float32Array(count * 2);
    const element: number[] = [];
    for (let i = 0; i < count; i++) {
      element.length = 0;
      positions.getElement(i, element); xyz.set(element, i * 3);
      element.length = 0;
      normals.getElement(i, element); normal.set(element, i * 3);
      element.length = 0;
      uvs.getElement(i, element); uv.set(element, i * 2);
    }
    const index = Uint32Array.from(indices.getArray()!);
    if (index.length % 3 || index.some(value => value >= count)) throw new Error(`LOD${lod}: invalid fur index`);
    meshes.push({ lod, count, xyz, normal, uv, index, surface: part.getAttribute('_SURFACE') });
  }
  let files = 0, total = 0;
  for (const id of ids) {
    const prefix = `${ROOT}/textures/${id}`;
    // Check the registered source map as well as the generated file: a removed
    // source must not be revived by a stale public/ output from an earlier build.
    const source = ['flow-1024.ktx2', 'flow-1024.png', 'flow.png', 'flow-1024.jpg', 'flow.jpg']
      .filter(name => Object.hasOwn(textureManifest.maps, `${id}/${name}`))
      .map(name => `${prefix}/${name}`).find(existsSync);
    if (!source) {
      for (let lod = 0; lod < 3; lod++) {
        const path = `${prefix}/phase-lod${lod}.bin`;
        if (existsSync(path)) unlinkSync(path);
        if (existsSync(`${path}.prov.yaml`)) unlinkSync(`${path}.prov.yaml`);
      }
      console.log(`Fur phase: ${id} flow absent; leaving base render`);
      continue;
    }
    const image = source.endsWith('.ktx2') ? decodeFlow(decoder, source) : await decodeRaster(source);
    const sampledLevel = source.endsWith('.ktx2') ? `KTX mip ${MIP}` : 'base raster';
    for (const mesh of meshes) {
      const flow = new Float32Array(mesh.count * 3);
      for (let i = 0; i < mesh.count; i++) sampleFlow(image, mesh.uv[i * 2]!, mesh.uv[i * 2 + 1]!, flow, i * 3);
      const xyz = mesh.xyz.slice(), normal = mesh.normal.slice();
      sculptSurface(id, xyz, normal, i => !mesh.surface?.getScalar(i));
      const phase = integrateFurPhase(xyz, normal, mesh.index, flow);
      if (phase.length !== mesh.count * 2 || phase.some(value => !Number.isFinite(value))) {
        throw new Error(`${id} LOD${mesh.lod}: invalid integrated phase`);
      }
      const path = `${ROOT}/textures/${id}/phase-lod${mesh.lod}.bin`;
      const bytes = binaryLE(phase);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, bytes);
      writeFileSync(`${path}.prov.yaml`, `source: ${source}\ntool: "art/cats/luxe.ts resident rest sculpt; flow decode; continuous fur phase integration"\ndate: '2026-12-14'\nlicense: original\nauthor_role: artist\nnotes: "RG32F little-endian; ${mesh.count} glTF cat_fur vertices in original order; ${sampledLevel} (${image.width}x${image.height}), direct-v bilinear flow."\n`);
      total += bytes.length; files++;
    }
  }
  console.log(`Fur phase: ${files} RG32F maps, ${total} bytes, ${(performance.now() - started).toFixed(0)} ms`);
}
