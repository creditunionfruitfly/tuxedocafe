import { expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, ShaderLib, Vector3, type DataTexture, type WebGLRenderer } from 'three';
import { createCatShadows } from '../../src/render/cat-shadows.ts';
import type { Tier } from '../../src/core/tiers.ts';

function room() {
  const root = new Group(), material = new MeshStandardMaterial();
  const floor = new Mesh(new BoxGeometry(10, .1, 8), material);
  floor.position.set(0, -.05, -1); root.add(floor);
  return { root, material, floor };
}
function cat(x = 0, y = 0, z = 0) {
  const root = new Group(); root.position.set(x, y, z);
  for (const [name, x, y, z] of [
    ['pelvis', 0, .3, -.2], ['spine_03', 0, .34, 0], ['spine_05', 0, .36, .2],
    ['head', 0, .47, .35], ['tail_01', 0, .34, -.24], ['tail_03', .08, .37, -.35],
    ['tail_05', .17, .4, -.47], ['tail_07', .24, .42, -.55], ['tail_09', .24, .43, -.62], ['tail_11', .2, .45, -.7], ['tail_12', .17, .46, -.73],
    ['front_L_scapula', -.1, .35, .15], ['front_L_fore', -.1, .2, .2], ['front_L_paw', -.1, .04, .25], ['front_L_toe', -.1, .03, .29],
  ] as const) {
    const joint = new Group(); joint.name = name; joint.position.set(x, y, z); root.add(joint);
  }
  return { root };
}
const sun = new Vector3(0, 1, 0);
const bytes = (texture: DataTexture): Uint8Array => texture.image.data as Uint8Array;
function coverage(texture: DataTexture): number {
  let sum = 0; const data = bytes(texture);
  for (let i = 2; i < data.length; i += 4) sum += data[i]!;
  return sum;
}
function centroid(texture: DataTexture): [number, number] {
  const data = bytes(texture); let sum = 0, x = 0, z = 0;
  for (let i = 0; i < 256 * 256; i++) {
    const weight = data[i * 4 + 2]!; sum += weight;
    x += (-8 + (i % 256 + .5) / 256 * 16) * weight;
    z += (-8 + (Math.floor(i / 256) + .5) / 256 * 14) * weight;
  }
  return [x / sum, z / sum];
}
function sample(texture: DataTexture, x: number, z: number): { opacity: number; height: number } {
  const index = (Math.floor((z + 8) / 14 * 256) * 256 + Math.floor((x + 8) / 16 * 256)) * 4;
  const data = bytes(texture);
  return { opacity: data[index + 2]!, height: (data[index]! * 256 + data[index + 1]!) / 65535 * 3 - .25 };
}

it('adds no geometry or shader work on Low or Ultra', () => {
  for (const tier of ['low', 'ultra'] as const) {
    const { root, material } = room(), key = material.customProgramCacheKey();
    const shadows = createCatShadows(root, tier as Tier);
    shadows.update([cat()], sun); expect(shadows.texture).toBeNull();
    expect(material.customProgramCacheKey()).toBe(key); expect(root.children).toHaveLength(1);
    shadows.dispose();
  }
});

it('registers one shared receiving-material patch without changing room draws or triangles', () => {
  const { root, material, floor } = room(), count = floor.geometry.getAttribute('position').count;
  const shadows = createCatShadows(root, 'phone');
  const shader = { vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader, uniforms: {} } as Parameters<typeof material.onBeforeCompile>[0];
  material.onBeforeCompile(shader, {} as WebGLRenderer);
  expect(shader.vertexShader).toContain('vCatShadowWorld = ( modelMatrix');
  expect(shader.fragmentShader).toContain('reflectedLight.indirectDiffuse *= shade');
  expect(shader.fragmentShader).toContain('vCatShadowUp > 0.6');
  expect(shader.fragmentShader).toContain('abs( receiverY - vCatShadowWorld.y ) < 0.055');
  expect(Object.keys(shader.uniforms)).toEqual(['catShadowMap', 'catShadowSlope', 'catShadowStrength']);
  expect(root.children).toHaveLength(1); expect(floor.geometry.getAttribute('position').count).toBe(count);
  expect(bytes(shadows.texture!).byteLength).toBe(256 * 256 * 4);
  let disposed = false; shadows.texture!.addEventListener('dispose', () => { disposed = true; });
  shadows.dispose(); expect(disposed).toBe(true);
});

it('unions overlapping cats and follows translation, heading and current joint pose', () => {
  const { root } = room(), shadows = createCatShadows(root, 'phone'), resident = cat();
  shadows.update([resident], sun); const texture = shadows.texture!, initial = bytes(texture).slice(), sum = coverage(texture), center = centroid(texture);
  expect(sum).toBeGreaterThan(0);
  shadows.update([resident, cat()], sun); expect(bytes(texture)).toEqual(initial);
  resident.root.position.x = 1;
  shadows.update([resident], sun); expect(centroid(texture)[0] - center[0]).toBeCloseTo(1, 1);
  const translated = bytes(texture).slice(); resident.root.rotation.y = Math.PI / 2;
  shadows.update([resident], sun); expect(bytes(texture)).not.toEqual(translated);
  expect(centroid(texture)[0]).toBeCloseTo(1 + center[1], 1);
  const walking = bytes(texture).slice();
  resident.root.getObjectByName('pelvis')!.position.set(0, .15, -.3);
  resident.root.getObjectByName('head')!.position.set(0, .6, -.05);
  resident.root.getObjectByName('front_L_paw')!.position.z = .5;
  shadows.update([resident], sun); expect(bytes(texture)).not.toEqual(walking);
  shadows.update([], sun); expect(coverage(texture)).toBe(0); shadows.dispose();
});

it('projects away from the sun and updates registration with light direction', () => {
  const { root } = room(), shadows = createCatShadows(root, 'desktop'), resident = cat();
  shadows.update([resident], sun); const center = centroid(shadows.texture!);
  shadows.update([resident], new Vector3(1, 1, 0)); const left = centroid(shadows.texture!);
  shadows.update([resident], new Vector3(-1, 1, 0)); const right = centroid(shadows.texture!);
  expect(left[0]).toBeLessThan(center[0] - .25); expect(right[0]).toBeGreaterThan(center[0] + .25);
  expect(sample(shadows.texture!, 0, 0).height).toBeCloseTo(0, 3); shadows.dispose();
});

it('uses actual furniture/step heights and prevents projection through or from below platforms', () => {
  const { root, material } = room();
  const table = new Mesh(new BoxGeometry(1, .1, 1), material); table.position.set(0, .75, 0); root.add(table);
  const step = new Mesh(new BoxGeometry(1, .2, 1), material); step.position.set(2, .1, 0); root.add(step);
  const shadows = createCatShadows(root, 'phone');
  shadows.update([cat()], sun);
  expect(sample(shadows.texture!, 0, 0).height).toBeCloseTo(.8, 3);
  expect(sample(shadows.texture!, 0, 0).opacity).toBe(0);
  shadows.update([cat(0, .8)], sun); expect(sample(shadows.texture!, 0, 0).opacity).toBeGreaterThan(0);
  shadows.update([cat(2, .2)], sun);
  expect(sample(shadows.texture!, 2, 0).height).toBeCloseTo(.2, 3);
  expect(sample(shadows.texture!, 2, 0).opacity).toBeGreaterThan(0);
  expect(sample(shadows.texture!, -2, 0).opacity).toBe(0);
  shadows.dispose();
});
