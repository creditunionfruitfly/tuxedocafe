import { describe, expect, it } from 'vitest';
import { integrateFurPhase } from '../../tools/engine/integrate-fur-phase.ts';

const positions = new Float32Array([0, 0, 0, .1, 0, 0, .1, .1, 0, 0, .1, 0]);
const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
const indices = new Uint32Array([0, 1, 2, 0, 2, 3]);
const field = (x: number, y: number): Float32Array => new Float32Array([x, y, 0, x, y, 0, x, y, 0, x, y, 0]);

describe('offline physical fur phase integration', () => {
  it('reproduces a constant physical comb exactly on the indexed plane', () => {
    const phase = integrateFurPhase(positions, normals, indices, field(0, 1));
    expect(phase.byteLength).toBe(4 * 8);
    for (let i = 0; i < 4; i++) {
      expect(phase[i * 2]).toBeCloseTo(positions[i * 3]!, 6);
      expect(phase[i * 2 + 1]).toBeCloseTo(positions[i * 3 + 1]!, 6);
    }
  });

  it('rotates phase with actual flow while geometry and indices stay fixed', () => {
    const phase = integrateFurPhase(positions, normals, indices, field(1, 0));
    for (let i = 0; i < 4; i++) {
      expect(phase[i * 2]).toBeCloseTo(-positions[i * 3 + 1]!, 6);
      expect(phase[i * 2 + 1]).toBeCloseTo(positions[i * 3]!, 6);
    }
  });

  it('pins disconnected UV components independently and remains deterministic', () => {
    const p = new Float32Array([...positions, ...positions.map((value, i) => value + (i % 3 === 0 ? 3 : 0))]);
    const n = new Float32Array([...normals, ...normals]);
    const idx = new Uint32Array([...indices, ...indices.map(value => value + 4)]);
    const f = new Float32Array([...field(0, 1), ...field(0, 1)]);
    const first = integrateFurPhase(p, n, idx, f);
    for (let i = 0; i < 8; i++) expect(first[i]).toBeCloseTo(first[i + 8]!, 6);
    expect(integrateFurPhase(p, n, idx, f)).toEqual(first);
  });
});
