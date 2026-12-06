import { expect, it } from 'vitest';
import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial } from 'three';
import { INCANDESCENT_RGB } from '../../src/render/pendant-light.ts';
import { clockGi } from '../../src/render/cafe-clock.ts';
import { sampleDaylight } from '../../src/render/daylight.ts';
import { extractGiGeometry } from '../../src/render/gi/cafe-gi.ts';
import { solveGi, solveGiFields, traceRadiance, TriangleBvh, type GiLight, type Vec3 } from '../../src/render/gi/transport.ts';

it('uses linear 2700 K chromaticity, rather than a display RGB orange', () => {
  const [r, g, b] = INCANDESCENT_RGB;
  const x = .4124564 * r + .3575761 * g + .1804375 * b;
  const y = .2126729 * r + .7151522 * g + .0721750 * b;
  const z = .0193339 * r + .1191920 * g + .9503041 * b;
  expect(x / (x + y + z)).toBeCloseTo(.45931, 4);
  expect(y / (x + y + z)).toBeCloseTo(.41066, 4);
});

it('keeps the daytime practical scale and all exterior boundary lighting unchanged', () => {
  for (const hour of [0, 6, 12, 18]) {
    const state = sampleDaylight(new Date(2026, 11, 5, hour), 0), solved = clockGi(state);
    for (const key of ['skyTop', 'skyHorizon', 'skyGround', 'direction', 'color', 'intensity'] as const) expect(solved[key]).toEqual(state[key]);
    expect(solved.areaLights!.filter(source => !source.interiorOnly)).toHaveLength(1);
    if (hour === 12) {
      expect(solved.emissionColorMix).toBe(0);
      expect(solved.emissionScale).toBe(.55 + 1.45 * state.practicalStrength);
    }
  }
});

it('raises real interior bounce from the pendants while a closed wall preserves exterior darkness', () => {
  const root = new Group(), wall = new MeshStandardMaterial(); wall.color = new Color(.6, .4, .2);
  const shell = new Mesh(new BoxGeometry(8, 3.5, 8), wall); shell.position.y = 1.75; root.add(shell);
  const bulb = new MeshStandardMaterial({ emissive: 0xffffff }); bulb.name = 'light';
  const lamp = new Mesh(new BoxGeometry(.4, .08, .4), bulb); lamp.position.set(0, 2.6, 0); root.add(lamp);
  const bvh = new TriangleBvh(extractGiGeometry(root));
  const state = sampleDaylight(new Date(2026, 11, 5, 0), 0), night = clockGi(state);
  const old: GiLight = { ...night, emissionScale: 2, emissionColorMix: 0,
    areaLights: night.areaLights!.filter(source => !source.interiorOnly) };
  const summed: Vec3 = [0, 0, 0], before: Vec3 = [0, 0, 0];
  for (let sample = 0; sample < 128; sample++) {
    const a = traceRadiance(bvh, [0, .7, 0], [0, -1, 0], night, 1, sample);
    const b = traceRadiance(bvh, [0, .7, 0], [0, -1, 0], old, 1, sample);
    for (let channel = 0; channel < 3; channel++) { summed[channel] = summed[channel]! + a[channel]!; before[channel] = before[channel]! + b[channel]!; }
  }
  const luminance = (v: Vec3) => .2126 * v[0] + .7152 * v[1] + .0722 * v[2];
  expect(luminance(summed)).toBeGreaterThan(luminance(before) * 4);
  const practicalOnly = { ...night, areaLights: night.areaLights!.filter(source => !source.interiorOnly) };
  const lampBounce: Vec3 = [0, 0, 0];
  for (let sample = 0; sample < 128; sample++) {
    const value = traceRadiance(bvh, [0, .7, 0], [0, -1, 0], practicalOnly, 1, sample);
    for (let channel = 0; channel < 3; channel++) lampBounce[channel] = lampBounce[channel]! + value[channel]!;
  }
  expect(lampBounce[0] / lampBounce[1]).toBeCloseTo(INCANDESCENT_RGB[0] / INCANDESCENT_RGB[1] * .6 / .4, 4);
  expect(lampBounce[1] / lampBounce[2]).toBeCloseTo(INCANDESCENT_RGB[1] / INCANDESCENT_RGB[2] * .4 / .2, 4);
  expect(summed[2]).toBeGreaterThan(lampBounce[2]);
  expect(summed[2] / summed[0]).toBeGreaterThan(lampBounce[2] / lampBounce[0]);
  const grid = { min: [0, .7, 6] as Vec3, max: [0, .7, 6] as Vec3, size: [1, 1, 1] as Vec3, rays: 96, bounces: 3 };
  expect(solveGi(bvh, grid, night)).toEqual(solveGi(bvh, grid, old));
  // Outdoor receivers clamp to indoor probe coordinates. Their stored field
  // must therefore retain the prior solve even when that probe is inside.
  const indoorGrid = { ...grid, min: [0, .7, 0] as Vec3, max: [0, .7, 0] as Vec3 };
  const fields = solveGiFields(bvh, indoorGrid, night);
  expect(fields.exteriorCoefficients).toEqual(solveGi(bvh, indoorGrid, old));
  expect(fields.coefficients).not.toEqual(fields.exteriorCoefficients);
  const noon = clockGi(sampleDaylight(new Date(2026, 11, 5, 12), 0));
  const dayFields = solveGiFields(bvh, indoorGrid, noon);
  expect(dayFields.exteriorCoefficients).toBe(dayFields.coefficients);
  const volume = { min: [-1, .3, -1] as Vec3, max: [1, 2, 1] as Vec3, size: [4, 4, 4] as Vec3, rays: 16, bounces: 1 };
  const fullBaseline = solveGi(bvh, volume, old), boundary = solveGiFields(bvh, volume, night).exteriorCoefficients;
  for (let z = 0; z < 4; z++) for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const at = (x + 4 * (y + 4 * z)) * 16;
    const expected = x === 0 || x === 3 || y === 0 || y === 3 || z === 0 || z === 3
      ? fullBaseline.slice(at, at + 16) : new Float32Array(16);
    expect(boundary.slice(at, at + 16)).toEqual(expected);
  }
});
