import { DataTexture, FloatType, NoColorSpace, RepeatWrapping, RGFormat, type Texture } from 'three';
import { optionalAssetUrl } from '../core/assets.ts';
import type { ResidentLod } from '../core/tiers.ts';
import type { FurMaps } from '../render/shaders/resident-fur.ts';

interface Reader { loadAsync(url: string): Promise<Texture> }
interface Source { reader: Reader; url: string }

async function firstReadable(sources: Source[]): Promise<Texture | undefined> {
  for (const { reader, url } of sources) {
    try {
      const map = await reader.loadAsync(url);
      map.colorSpace = NoColorSpace;
      map.flipY = false;
      return map;
    } catch {
      // Try an authored image if this particular compressed map cannot be decoded.
    }
  }
  return undefined;
}

/** Two physical coordinates per existing vertex, generated from this resident's flow. */
async function readPhase(url: string): Promise<DataTexture | undefined> {
  try {
    const response = await fetch(url);
    if (!response.ok) return undefined;
    const bytes = new DataView(await response.arrayBuffer());
    if (!bytes.byteLength || bytes.byteLength % 8 !== 0) return undefined;
    const count = bytes.byteLength / 8;
    const width = Math.min(256, count), height = Math.ceil(count / width);
    const data = new Float32Array(width * height * 2);
    for (let i = 0; i < count * 2; i++) {
      const value = bytes.getFloat32(i * 4, true);
      if (!Number.isFinite(value)) return undefined;
      data[i] = value;
    }
    const texture = new DataTexture(data, width, height, RGFormat, FloatType);
    texture.userData.vertexCount = count;
    texture.name = url;
    texture.needsUpdate = true;
    return texture;
  } catch {
    return undefined;
  }
}

export async function loadFurMaps(id: string, lod: ResidentLod, compressed: Reader | undefined, images: Reader): Promise<FurMaps | undefined> {
  const directory = `art/cats/textures/${id}/`;
  function sources(name: string, size: number, alpha = false): Source[] {
    const available: Source[] = [];
    const add = (reader: Reader, file: string) => {
      const url = optionalAssetUrl(directory + file);
      if (url) available.push({ reader, url });
    };
    if (compressed) add(compressed, `${name}-${size}.ktx2`);
    // JPEG is usable for linear RGB flow and red-channel opacity. Length needs PNG alpha.
    for (const ext of alpha ? ['png'] : ['png', 'jpg']) {
      add(images, `${name}-${size}.${ext}`);
      add(images, `${name}.${ext}`);
    }
    return available;
  }
  const inputs = [sources('flow', 1024), sources('strand', 256), sources('coat', 1024, true)];
  const coordinates = optionalAssetUrl(directory + `phase-${lod}.bin`);
  if (!coordinates || inputs.some(group => group.length === 0)) return undefined;
  const [[flow, strand, coat], phase] = await Promise.all([Promise.all(inputs.map(firstReadable)), readPhase(coordinates)]);
  if (!flow || !strand || !coat || !phase) {
    flow?.dispose(); strand?.dispose(); coat?.dispose(); phase?.dispose();
    return undefined;
  }
  strand.wrapS = strand.wrapT = RepeatWrapping;
  return { flow, strand, coat, phase };
}
