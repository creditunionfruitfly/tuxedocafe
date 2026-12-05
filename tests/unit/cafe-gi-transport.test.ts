import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { extractGiGeometry } from '../../src/render/gi/cafe-gi.ts';
import { TriangleBvh, solveGi, traceRadiance, type GiGeometry, type GiLight, type Vec3 } from '../../src/render/gi/transport.ts';
import { giFragmentShader, giVertexShader } from '../../src/render/gi/shader.ts';

const light: GiLight = { skyTop: [1, 1, 1], skyHorizon: [1, 1, 1], skyGround: [1, 1, 1], direction: [0, 1, 0], color: [1, 1, 1], intensity: 0 };
const empty = (): GiGeometry => ({ triangles: new Float32Array(), colors: new Float32Array(), emission: new Float32Array() });
const floor = (color: Vec3): GiGeometry => ({ triangles: new Float32Array([-100, 0, -100, 100, 0, -100, 100, 0, 100, -100, 0, -100, 100, 0, 100, -100, 0, 100]), colors: new Float32Array([...color, ...color]), emission: new Float32Array(6) });

describe('café runtime triangle transport', () => {
  it('finds two-sided nearest triangles, respects distance bounds and parallel slabs', () => {
    const bvh = new TriangleBvh(floor([.8, .2, .1]));
    expect(bvh.intersect([0, 1, 0], [0, -1, 0])?.distance).toBe(1);
    expect(bvh.intersect([0, -1, 0], [0, 1, 0])?.normal[1]).toBe(-1);
    expect(bvh.intersect([0, 1, 0], [0, -1, 0], .5)).toBeUndefined();
    expect(bvh.intersect([0, 1, 0], [1, 0, 0])).toBeUndefined();
  });
  it('uses world transforms, dielectric ORM albedo and excludes displayed sky', () => {
    const root = new Group(), material = new MeshStandardMaterial({ metalness: 1 });
    material.userData = { bakeAlbedo: [.6, .2, .1], materialFamily: 'oak' };
    material.metalnessMap = {} as NonNullable<typeof material.metalnessMap>;
    const mesh = new Mesh(new BoxGeometry(), material); mesh.position.set(2, 3, 4); root.add(mesh);
    const sky = new Mesh(new BoxGeometry(), new MeshStandardMaterial()); sky.material.name = 'sky'; root.add(sky);
    const geometry = extractGiGeometry(root);
    expect(geometry.triangles.length / 9).toBe(12);
    expect(Math.min(...geometry.triangles.filter((_, i) => i % 3 === 0))).toBe(1.5);
    expect(geometry.colors[0]).toBeCloseTo(.6);
    expect(geometry.colors[1]).toBeCloseTo(.2);
  });
  it('transports colored diffuse sky through a real surface bounce', () => {
    const bvh = new TriangleBvh(floor([.8, .2, .1]));
    expect(traceRadiance(bvh, [0, 1, 0], [0, -1, 0], light, 0)).toEqual([0, 0, 0]);
    const bounced = traceRadiance(bvh, [0, 1, 0], [0, -1, 0], light, 1);
    expect(bounced[0]).toBeCloseTo(.8); expect(bounced[1]).toBeCloseTo(.2); expect(bounced[2]).toBeCloseTo(.1);
  });
  it('preserves two successive surface colors in multi-bounce transport', () => {
    const room = floor([.8, .2, .1]);
    const wall = [.25, 0, -100, .25, 100, -100, .25, 100, 100, .25, 0, -100, .25, 100, 100, .25, 0, 100];
    const bvh = new TriangleBvh({ triangles: new Float32Array([...room.triangles, ...wall]), colors: new Float32Array([...room.colors, .2, .7, .1, .2, .7, .1]), emission: new Float32Array(12) });
    expect(traceRadiance(bvh, [0, 1, 0], [0, -1, 0], light, 1, 46)).toEqual([0, 0, 0]);
    const twice = traceRadiance(bvh, [0, 1, 0], [0, -1, 0], light, 2, 46);
    expect(twice[0]).toBeCloseTo(.16); expect(twice[1]).toBeCloseTo(.14); expect(twice[2]).toBeCloseTo(.01);
  });
  it('occludes the sky in a closed room without introducing uniform ambient', () => {
    const root = new Group(); root.add(new Mesh(new BoxGeometry(4, 4, 4), new MeshStandardMaterial({ color: 0x888888 })));
    const result = solveGi(new TriangleBvh(extractGiGeometry(root)), { min: [0, 0, 0], max: [0, 0, 0], size: [1, 1, 1], rays: 32, bounces: 3 }, light);
    expect([...result]).toEqual(new Array(16).fill(0));
  });
  it('evaluates changing directional source visibility at bounce surfaces', () => {
    const dark = { ...light, skyTop: [0, 0, 0] as Vec3, skyHorizon: [0, 0, 0] as Vec3, skyGround: [0, 0, 0] as Vec3, intensity: Math.PI };
    const bvh = new TriangleBvh(floor([.8, .2, .1]));
    expect(traceRadiance(bvh, [0, 1, 0], [0, -1, 0], dark, 1)[0]).toBeCloseTo(.8);
    expect(traceRadiance(bvh, [0, 1, 0], [0, -1, 0], { ...dark, direction: [0, -1, 0] }, 1)).toEqual([0, 0, 0]);
    const ceiling = floor([.5, .5, .5]);
    for (let i = 1; i < ceiling.triangles.length; i += 3) ceiling.triangles[i] = 2;
    const room = floor([.8, .2, .1]);
    const blocked = new TriangleBvh({ triangles: new Float32Array([...room.triangles, ...ceiling.triangles]), colors: new Float32Array([...room.colors, ...ceiling.colors]), emission: new Float32Array(12) });
    expect(traceRadiance(blocked, [0, 1, 0], [0, -1, 0], dark, 1)).toEqual([0, 0, 0]);
  });
  it('convolves radiance into irradiance with pi energy and deterministic coefficients', () => {
    const grid = { min: [0, 0, 0] as Vec3, max: [0, 0, 0] as Vec3, size: [1, 1, 1] as Vec3, rays: 256, bounces: 3 };
    const bvh = new TriangleBvh(empty()), a = solveGi(bvh, grid, light), b = solveGi(bvh, grid, light);
    expect(a).toEqual(b);
    expect(a[0]).toBeCloseTo(Math.PI, 4); expect(a[1]).toBeCloseTo(Math.PI, 4);
    for (const i of [4, 8, 12]) expect(Math.abs(a[i]!)).toBeLessThan(.003);
  });
  it('keeps truncated directional RGB lobes positive without changing traced mean energy', () => {
    const sky = { ...light, skyTop: [1, .5, .2] as Vec3, skyHorizon: [0, 0, 0] as Vec3, skyGround: [0, 0, 0] as Vec3 };
    const out = solveGi(new TriangleBvh(empty()), { min: [0, 0, 0], max: [0, 0, 0], size: [1, 1, 1], rays: 256, bounces: 3 }, sky);
    expect(out[0]).toBeCloseTo(Math.PI / 4, 4); expect(out[1]).toBeCloseTo(Math.PI / 8, 4);
    for (let channel = 0; channel < 3; channel++) {
      const norm = Math.hypot(out[4 + channel]!, out[8 + channel]!, out[12 + channel]!);
      expect(norm).toBeLessThan(out[channel]!);
      expect(out[channel]! - norm).toBeGreaterThan(0);
    }
  });
  it('integrates a calibrated broad area directly and after a colored bounce, with real occlusion', () => {
    const area: GiLight = { ...light, skyTop: [0, 0, 0], skyHorizon: [0, 0, 0], skyGround: [0, 0, 0], areaLights: [{ center: [0, 2, 0], u: [2, 0, 0], v: [0, 0, 2], color: [1, 1, 1], power: 16 }] };
    const grid = { min: [0, .5, 0] as Vec3, max: [0, .5, 0] as Vec3, size: [1, 1, 1] as Vec3, rays: 64, bounces: 0 };
    const visible = solveGi(new TriangleBvh(empty()), grid, area);
    expect(visible[0]).toBeGreaterThan(.2);
    const twice = solveGi(new TriangleBvh(empty()), grid, { ...area, areaLights: [{ ...area.areaLights![0]!, power: 32 }] });
    expect(twice[0]).toBeCloseTo(visible[0]! * 2, 5);
    const ceiling = floor([0, 0, 0]); for (let i = 1; i < ceiling.triangles.length; i += 3) ceiling.triangles[i] = 1;
    expect([...solveGi(new TriangleBvh(ceiling), grid, area)]).toEqual(new Array(16).fill(0));
    const bounced = traceRadiance(new TriangleBvh(floor([.8, .2, .1])), [0, .5, 0], [0, -1, 0], area, 1);
    expect(bounced[0]).toBeGreaterThan(0); expect(bounced[0] / bounced[1]).toBeCloseTo(4);
    expect(bounced[1] / bounced[2]).toBeCloseTo(2);
    const backwards = { ...area, areaLights: [{ ...area.areaLights![0]!, v: [0, 0, -2] as Vec3 }] };
    expect([...solveGi(new TriangleBvh(empty()), grid, backwards)]).toEqual(new Array(16).fill(0));
  });
  it('keeps practical energy at night, applies emissive multipliers, and avoids primary-hit double counting', () => {
    const source = floor([0, 0, 0]); source.emission.set([1, .6, .25, 1, .6, .25]);
    const dark: GiLight = { ...light, skyTop: [0, 0, 0], skyHorizon: [0, 0, 0], skyGround: [0, 0, 0] };
    const grid = { min: [0, 1, 0] as Vec3, max: [0, 1, 0] as Vec3, size: [1, 1, 1] as Vec3, rays: 16, bounces: 0 };
    const bvh = new TriangleBvh(source), first = solveGi(bvh, grid, dark);
    expect(first[0]).toBeGreaterThan(0); expect(first[0]! / first[1]!).toBeCloseTo(1 / .6);
    expect(solveGi(bvh, { ...grid, rays: 256 }, dark)).toEqual(first);
    const doubled = solveGi(bvh, grid, { ...dark, emissionScale: 2 }); expect(doubled[0]).toBeCloseTo(first[0]! * 2, 5);
    expect([...solveGi(bvh, grid, { ...dark, emissionScale: 0 })]).toEqual(new Array(16).fill(0));
  });
  it('calibrates the actual exported pendant surface area to the authored 24 W total', () => {
    const root = new Group(), material = new MeshStandardMaterial({ emissive: 0xffffff }); material.name = 'light';
    root.add(new Mesh(new BoxGeometry(1, 1, 1), material));
    const geometry = extractGiGeometry(root);
    expect(geometry.emission[0]).toBeCloseTo(24 / (Math.PI * 6), 6);
  });
  it('samples deformed world positions, final world normals and linear coefficient textures', () => {
    const vertex = giVertexShader('#include <common>\n#include <skinning_vertex>\n#include <worldpos_vertex>');
    expect(vertex).toContain('modelMatrix * cafeGiPosition'); expect(vertex.indexOf('vec4 cafeGiPosition')).toBeGreaterThan(vertex.indexOf('skinning_vertex'));
    const fragment = giFragmentShader('#include <common>\n#include <lights_fragment_maps>');
    expect(fragment).toContain('inverseTransformDirection(normal, viewMatrix)'); expect(fragment).toContain('iblIrradiance = vec3(0.0)');
    expect(fragment).toContain('reflect(-geometryViewDir, normal)');
    expect(fragment).toContain('material.roughness, irradiance, radiance');
    expect(fragment.match(/texture\(cafeGi/g)).toHaveLength(4);
  });
});
