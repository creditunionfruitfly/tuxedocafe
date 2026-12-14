import { MeshStandardMaterial, Object3D, ShaderLib, type WebGLRenderer } from 'three';
import { expect, it } from 'vitest';
import { streetLighting } from '../../src/render/street-lighting.ts';

it('binds the baked channel and updates both projected light positions using shared uniforms', () => {
  const cars = [6, -5].map(speed => {
    const node = new Object3D();
    node.position.z = -11;
    node.userData = { halfLength: 2, headlightHeight: .54, headlightOffset: .62 };
    return { node, speed };
  });
  const lighting = streetLighting(cars), paint = new MeshStandardMaterial();
  lighting.bind(paint);
  const shader = { ...ShaderLib.standard, uniforms: {} } as Parameters<typeof paint.onBeforeCompile>[0];
  paint.onBeforeCompile(shader, {} as WebGLRenderer);
  expect(shader.vertexShader).toContain('vStreetBake = uv1');
  expect(shader.fragmentShader).toContain('streetLamps[2]');
  cars[0]!.node.position.x = 4;
  lighting.update(.66);
  expect(shader.uniforms.streetNight!.value).toBe(.66);
  expect(shader.uniforms.streetLamps!.value[0].toArray()).toEqual([6, .54, -11, .62]);
  expect(shader.uniforms.streetLamps!.value[1].toArray()).toEqual([-2, .54, -11, -.62]);
  paint.dispose();
});
