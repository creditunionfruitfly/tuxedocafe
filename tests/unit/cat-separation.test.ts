import { expect, it } from 'vitest';
import cats from '../../data/cats.json' with { type: 'json' };
import behavior from '../../data/behavior.json' with { type: 'json' };
import { Brain } from '../../src/cats/brain.ts';
import { Mover, separateCats } from '../../src/cats/mover.ts';
import { residentScale, startSpot } from '../../src/cats/resident.ts';
import { createRng } from '../../src/core/rng.ts';
import { blocked, FURNITURE, ROOM } from '../../src/scenes/collision.ts';

function clearance(a: Mover, b: Mover, t = 1): number {
  const dx = a.previousX - b.previousX, dz = a.previousZ - b.previousZ;
  return Math.hypot(dx + (a.x - b.x - dx) * t, dz + (a.z - b.z - dz) * t) - a.radius - b.radius;
}

it('splits overlap by motion and keeps the original render poses and speeds', () => {
  const a = new Mover({ x: 0, z: 1 }, 0, .8), b = new Mover({ x: .2, z: 1 });
  a.speed = 1; b.speed = 2;
  separateCats([a, b]);
  expect(a.radius).toBeCloseTo(.176);
  expect(clearance(a, b)).toBeCloseTo(0, 8);
  expect(-a.x).toBeCloseTo(b.x - .2);
  expect([a.previousX, b.previousX, a.speed, b.speed]).toEqual([0, .2, 1, 2]);
});

it('resolves three coincident centers in a single fixed step', () => {
  const pile = [0, 1, 2].map(() => new Mover({ x: 0, z: 1 }));
  separateCats(pile);
  for (const a of pile) for (const b of pile) if (a !== b) expect(clearance(a, b)).toBeGreaterThanOrEqual(-1e-8);
});

it('keeps the resting cat fixed even when the walking cat is backed against a bowl or wall', () => {
  for (const [x, z, offset] of [[1.4, -.22, .38], [0, ROOM.maxZ - .23, -.38]] as const) {
    const walker = new Mover({ x, z }), sleeper = new Mover({ x, z: z + offset });
    walker.speed = .7;
    separateCats([sleeper, walker]);
    expect([sleeper.x, sleeper.z]).toEqual([x, z + offset]);
    expect(clearance(walker, sleeper)).toBeCloseTo(0, 8);
    expect(FURNITURE.some(box => blocked(walker.x, walker.z, box, walker.radius))).toBe(false);
    expect(walker.z).toBeLessThanOrEqual(ROOM.maxZ - walker.radius);
  }
});

it('queues two arrivals at the same water spot without replacing their target', () => {
  const spot = behavior.spots.water;
  const a = new Mover({ x: spot.x, z: .4 }, Math.PI), b = new Mover({ x: spot.x, z: 1.2 }, Math.PI);
  for (const m of [a, b]) expect(m.goTo(spot, .7)).toBe(true);
  for (let frame = 0; frame < 180; frame++) {
    for (const m of [a, b]) { m.begin(); m.step(1 / 30); }
    separateCats([a, b]);
    expect(clearance(a, b)).toBeGreaterThanOrEqual(-1e-8);
  }
  expect(Math.abs(a.z - spot.z)).toBeLessThan(.02);
  expect(b.speed).toBe(0);
  expect(b.z - spot.z).toBeGreaterThan(.8);
  expect(b.target).toMatchObject({ x: spot.x, z: spot.z });
});

it('detours around a resting cat without moving it', () => {
  const walker = new Mover({ x: 1.4, z: 1.2 }, Math.PI);
  const sleeper = new Mover({ x: 1.4, z: .5 });
  const goal = behavior.spots.water;
  expect(walker.goTo(goal, .7)).toBe(true);
  let deviation = 0;
  for (let i = 0; i < 300; i++) {
    walker.begin(); sleeper.begin(); walker.step(1 / 30);
    separateCats([walker, sleeper]);
    deviation = Math.max(deviation, Math.abs(walker.x - goal.x));
    expect(clearance(walker, sleeper)).toBeGreaterThanOrEqual(-1e-8);
  }
  expect([sleeper.x, sleeper.z]).toEqual([1.4, .5]);
  expect(deviation).toBeGreaterThan(.4);
  expect(Math.hypot(walker.x - goal.x, walker.z - goal.z)).toBeLessThan(.02);
});

it('lets all eight visitors arrive, pause at water and leave through the queue', () => {
  const goal = behavior.spots.water;
  const movers = Array.from({ length: 8 }, (_, i) => new Mover({
    x: goal.x + (i % 3 - 1) * .65, z: .5 + Math.floor(i / 3) * .7,
  }, Math.PI));
  const arrivals = new Map<Mover, number>();
  for (const m of movers) expect(m.goTo(goal, .7)).toBe(true);
  for (let frame = 0; frame < 2700; frame++) {
    for (const m of movers) { m.begin(); m.step(1 / 30); }
    separateCats(movers);
    for (const m of movers) {
      if (!m.moving && !arrivals.has(m)) {
        expect(Math.hypot(m.x - goal.x, m.z - goal.z)).toBeLessThan(.02);
        arrivals.set(m, frame);
      }
      if (arrivals.get(m) === frame - 120) {
        expect(m.goTo({ x: -3 + arrivals.size * .6, z: 2.5 }, .7)).toBe(true);
      }
    }
  }
  expect(arrivals.size).toBe(8);
  expect(movers.every(m => !m.moving && m.z > 2.45)).toBe(true);
});

it('blocks a crossing between two otherwise clear poses', () => {
  const a = new Mover({ x: -.5, z: 1 }), b = new Mover({ x: .5, z: 1 });
  a.x = .5; b.x = -.5;
  separateCats([a, b]);
  expect(clearance(a, b, .5)).toBeGreaterThanOrEqual(0);
});

it('checks all eight brains for 60 seconds, including interpolated midpoints', () => {
  const world = createRng('r3-5'), placed: { x: number; z: number }[] = [];
  const brains = cats.cats.map(({ id }) => {
    const rng = world.fork('cat:' + id);
    const start = id === 'mochi' ? { x: .6, z: -1.5 } : startSpot(rng, placed);
    placed.push(start);
    return new Brain(id, rng, start, residentScale(id));
  });
  const movers = brains.map(brain => brain.mover);
  expect(movers).toHaveLength(8);
  let min = Infinity;
  for (let frame = 0; frame < 1800; frame++) {
    for (const brain of brains) brain.step(1 / 30, { player: null, cats: brains });
    separateCats(movers);
    for (let i = 0; i < movers.length; i++) for (let j = 0; j < i; j++) {
      const a = movers[i]!, b = movers[j]!;
      const x = a.previousX - b.previousX, z = a.previousZ - b.previousZ;
      const dx = a.x - b.x - x, dz = a.z - b.z - z;
      const t = Math.max(0, Math.min(1, -(x * dx + z * dz) / (dx * dx + dz * dz || 1)));
      min = Math.min(min, clearance(a, b), clearance(a, b, .5), clearance(a, b, t));
    }
  }
  expect(min).toBeGreaterThanOrEqual(-.02);
});
