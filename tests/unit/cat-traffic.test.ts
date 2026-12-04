import { expect, it } from 'vitest';
import cats from '../../data/cats.json' with { type: 'json' };
import { residentScale, startSpot } from '../../src/cats/resident.ts';
import { Brain } from '../../src/cats/brain.ts';
import { Mover, separateCats } from '../../src/cats/mover.ts';
import { createRng } from '../../src/core/rng.ts';
import { clear, reachable, route, walkable } from '../../src/scenes/navigation.ts';
import behavior from '../../data/behavior.json' with { type: 'json' };

it('escapes the narrow clearance margin at the mat and routes around both bowls', () => {
  const start = { x: 1.4, z: -.22 }, end = { x: 1.9, z: -1.6 };
  expect(walkable(start.x, start.z)).toBe(false);
  const path = route(start, end, undefined, .22);
  expect(path.at(-1)).toEqual(end);
  let prev = start;
  for (const waypoint of path) {
    expect(clear(prev, waypoint, .22)).toBe(true);
    prev = waypoint;
  }
});

it('gives up a blocked approach without playing the care clip or pushing the occupant', () => {
  const visitor = new Brain('mochi', createRng('blocked'), { x: 1.4, z: .8 });
  const resident = new Brain('pixel', createRng('rest'), behavior.spots.water);
  visitor.needs.thirst = 1;
  visitor.interrupt([{ kind: 'go', to: behavior.spots.water, gait: 'walk' },
    { kind: 'clip', clip: 'cat.care.drink_lap', seconds: 4 }], 'drink');
  const world = { player: null, cats: [visitor, resident] };
  let backedOff = false;
  for (let i = 0; i < 480; i++) {
    visitor.step(1 / 30, world);
    resident.mover.begin();
    separateCats([visitor.mover, resident.mover]);
    expect(visitor.action).not.toBe('cat.care.drink_lap');
    if (visitor.mover.z > 1.1) backedOff = true;
  }
  expect(backedOff).toBe(true);
  expect(resident.mover.x).toBe(behavior.spots.water.x);
  expect(resident.mover.z).toBe(behavior.spots.water.z);
});

it('releases an interrupted destination immediately', () => {
  const cat = new Brain('mochi', createRng('change'), { x: 0, z: 1 });
  cat.mover.goTo(behavior.spots.food, .7);
  cat.interrupt([{ kind: 'clip', clip: 'cat.rest.sit_idle', seconds: 2 }]);
  expect(cat.mover.target).toBeNull();
});

it('two relaxed friends pause and blink, without walking into one another', () => {
  const a = new Brain('mochi', createRng('one'), { x: 0, z: 1 });
  const b = new Brain('waffles', createRng('two'), { x: .85, z: 1 });
  const cats = [a, b], movers = cats.map(cat => cat.mover);
  for (const cat of cats) cat.interrupt([{ kind: 'go', to: { x: cat.mover.x, z: 2 }, gait: 'walk' }], 'explore');
  let mutual = 0, blinks = 0;
  for (let i = 0; i < 100; i++) {
    for (const cat of cats) cat.step(1 / 30, { cats, player: null });
    separateCats(movers);
    for (const cat of cats) if (cat.pulses.includes('cat.social.slow_blink')) blinks++;
    if (cats.every(cat => cat.action === 'cat.social.tail_up_greeting' && !cat.mover.moving)) mutual++;
  }
  expect(blinks).toBeGreaterThan(1);
  expect(mutual).toBeGreaterThan(15);
  expect(a.mover.yaw).toBeCloseTo(Math.PI / 2, 1);
  expect(b.mover.yaw).toBeCloseTo(-Math.PI / 2, 1);
});

it('keeps a route open around an obstacle between grid points', () => {
  const cat = new Mover({ x: .45, z: -.7 });
  const end = { x: 2.85, z: -.7 };
  expect(cat.goTo(end, .7)).toBe(true);
  for (let i = 0; i < 300; i++) {
    cat.begin(); cat.step(1 / 30); separateCats([cat]);
    expect(walkable(cat.x, cat.z, cat.radius)).toBe(true);
  }
  expect(cat.moving).toBe(false);
  expect(cat.x).toBeCloseTo(end.x);
});

it('bounds walking in place and idle queues in the original stall reproducer', () => {
  const world = createRng('traffic4'), placed: { x: number; z: number }[] = [];
  const brains = cats.cats.map(({ id }) => {
    const rng = world.fork('cat:' + id);
    const start = id === 'mochi' ? { x: .6, z: -1.5 } : startSpot(rng, placed);
    placed.push(start);
    return new Brain(id, rng, start, residentScale(id));
  });
  const movers = brains.map(b => b.mover);
  const samples = movers.map(m => ({ x: m.x, z: m.z, walking: 0, waiting: 0 }));
  let longestWalk = 0, longestWait = 0;
  for (let i = 0; i < 180 * 30; i++) {
    for (const b of brains) b.step(1 / 30, { player: null, cats: brains });
    separateCats(movers);
    movers.forEach((m, index) => {
      const s = samples[index]!;
      if (!m.moving || Math.hypot(m.x - s.x, m.z - s.z) > .09) {
        s.x = m.x; s.z = m.z; s.walking = s.waiting = 0;
      }
      s.walking = m.speed > .05 ? s.walking + 1 : 0;
      longestWalk = Math.max(longestWalk, s.walking);
      longestWait = Math.max(longestWait, ++s.waiting);
    });
  }
  expect(longestWalk).toBeLessThan(3 * 30);
  expect(longestWait).toBeLessThan(14 * 30);
});

it('rejects disconnected spawn pockets and keeps every authored approach reachable', () => {
  expect(walkable(-.579, -4.463)).toBe(true);
  expect(reachable(-.579, -4.463)).toBe(false);
  const spots = [...Object.values(behavior.spots), ...behavior.litter.map(box => box.from),
    ...behavior.perches.map(p => p.from)];
  for (const spot of spots) {
    expect(reachable(spot.x, spot.z)).toBe(true);
    expect(route({ x: 0, z: 1 }, spot).length).toBeGreaterThan(0);
  }
});

it('keeps tense cats out of friendly encounters and respects occupied litter access', () => {
  const a = new Brain('juniper', createRng('j'), { x: 0, z: 1 });
  const b = new Brain('pixel', createRng('p'), { x: .85, z: 1 });
  const world = { cats: [a, b], player: null };
  for (const cat of world.cats) cat.interrupt([{ kind: 'clip', clip: 'cat.rest.sit_idle', seconds: 2 }], 'explore');
  for (const cat of world.cats) cat.step(1 / 30, world);
  expect(a.goal).not.toBe('socialize');
  expect(b.goal).not.toBe('socialize');
  a.interrupt([{ kind: 'go', to: behavior.litter[0]!.from, gait: 'walk' }], 'litter');
  b.needs.litter = 1;
  expect(b.score('litter', world)).toBe(0);
  a.interrupt([]);
  expect(b.score('litter', world)).toBeGreaterThan(0);
});

it('walks out after a displaced tray exit without teleporting', () => {
  const cat = new Brain('clementine', createRng('exit'), { x: 3.62, z: -3.58 }, .6);
  const m = cat.mover;
  expect(walkable(m.x, m.z, m.radius)).toBe(false);
  for (let i = 0; i < 120 && !walkable(m.x, m.z); i++) {
    cat.step(1 / 30, { player: null, cats: [cat] });
    separateCats([m]);
    expect(Math.hypot(m.x - m.previousX, m.z - m.previousZ)).toBeLessThan(.02);
  }
  expect(walkable(m.x, m.z)).toBe(true);
});
