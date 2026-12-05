import {
  AmbientLight, BufferAttribute, Color, DataTexture, DirectionalLight, FloatType, LinearFilter, LinearMipmapLinearFilter,
  Mesh, MeshStandardMaterial, OrthographicCamera, PlaneGeometry, RepeatWrapping, RGFormat, Scene, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { applyStrandFur } from '../../src/render/shaders/resident-fur.ts';
import { integrateFurPhase } from '../../tools/engine/integrate-fur-phase.ts';

// A flat, unpainted test patch isolates the shader from the residents' painted hairs.
export function measureFurField() {
  const size = 256;
  const renderer = new WebGLRenderer({ antialias: false });
  const target = new WebGLRenderTarget(size, size);
  const scene = new Scene();
  const camera = new OrthographicCamera(-.027, .027, .027, -.027, .01, 1);
  camera.position.z = .2;
  const key = new DirectionalLight(0xffffff, 1.1);
  key.position.set(1, 0, 1);
  scene.add(key, new AmbientLight(0xffffff, 2));
  const geometry = new PlaneGeometry(.06, .06, 2, 2);
  const mesh = new Mesh(geometry, new MeshStandardMaterial());
  scene.add(mesh);
  const solid = (r: number, g: number, b: number, a = 255) =>
    new DataTexture(new Uint8Array([r, g, b, a]), 1, 1);
  const xFlow = solid(255, 128, 128), yFlow = solid(128, 255, 128);
  const position = geometry.getAttribute('position');
  function bake(flowX: number, flowY: number) {
    const directions = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) directions.set([flowX, flowY, 0], i * 3);
    const phase = integrateFurPhase(new Float32Array(position.array), new Float32Array(geometry.getAttribute('normal').array),
      Uint32Array.from(geometry.index!.array), directions);
    return new DataTexture(phase, position.count, 1, RGFormat, FloatType);
  }
  const phaseX = bake(1, 0), phaseY = bake(0, 1);
  const flat = solid(128, 128, 128);
  const lengths = [0, 3, 35].map(mm => solid(0, 0, 0, Math.round(mm / 35 * 255)));
  const pixels = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < 64 * 64; i++) {
    const across = 2 * Math.PI * (i % 64) / 8;
    const along = 2 * Math.PI * Math.floor(i / 64) / 64;
    const coverage = Math.round(128 + 102 * Math.cos(across + .12 * Math.sin(along)));
    pixels.set([coverage, coverage, coverage, 255], i * 4);
  }
  const strands = new DataTexture(pixels, 64, 64);
  strands.magFilter = LinearFilter;
  strands.minFilter = LinearMipmapLinearFilter;
  strands.generateMipmaps = true;
  strands.wrapS = strands.wrapT = RepeatWrapping;
  const textures = [xFlow, yFlow, phaseX, phaseY, flat, strands, ...lengths];
  for (const texture of textures) texture.needsUpdate = true;
  function sample(flow: DataTexture, strand: DataTexture, coat: DataTexture, sheen: number) {
    mesh.material.dispose();
    mesh.material = new MeshStandardMaterial({ color: new Color(.36, .36, .36), roughness: 1 });
    applyStrandFur(mesh, mesh.material, { flow, strand, coat, phase: flow === xFlow ? phaseX : phaseY }, { sheen });
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    const raw = new Uint8Array(size * size * 4);
    renderer.readRenderTargetPixels(target, 0, 0, size, size, raw);
    let x = 0, y = 0, mean = 0;
    const margin = 8;
    for (let row = margin; row < size - margin; row++) {
      for (let col = margin; col < size - margin; col++) {
        const i = (row * size + col) * 4, value = raw[i]!;
        x += Math.abs(raw[i + 4]! - value);
        y += Math.abs(raw[i + size * 4]! - value);
        mean += value;
      }
    }
    const area = (size - 2 * margin) ** 2;
    return { x: x / area, y: y / area, mean: mean / area };
  }
  try {
    // Even illumination separates pigment contrast from slopes lit by the key.
    key.intensity = 0;
    const pigment = {
      zero: sample(yFlow, strands, lengths[0]!, 0), short: sample(yFlow, strands, lengths[1]!, 0),
      long: sample(yFlow, strands, lengths[2]!, 0), turned: sample(xFlow, strands, lengths[2]!, 0),
    };
    mesh.rotation.z = Math.PI / 2;
    const turnedMesh = sample(yFlow, strands, lengths[2]!, 0);
    mesh.rotation.z = 0;
    key.intensity = 1.1;
    const sheenAlong = sample(xFlow, flat, lengths[2]!, 1), sheenAcross = sample(yFlow, flat, lengths[2]!, 1);
    key.intensity = 0;
    geometry.setAttribute('_surface', new BufferAttribute(new Float32Array(geometry.getAttribute('position').count).fill(1), 1));
    const leather = sample(yFlow, strands, lengths[2]!, 1);
    return { ...pigment, turnedMesh, sheenAlong, sheenAcross, leather, glError: renderer.getContext().getError() };
  } finally {
    for (const texture of textures) texture.dispose();
    mesh.material.dispose();
    geometry.dispose();
    target.dispose();
    renderer.dispose();
  }
}
