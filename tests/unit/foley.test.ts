import { expect, it } from 'vitest';
import manifest from '../../audio/sfx/cat/manifest.json' with { type: 'json' };
import cats from '../../data/cats.json' with { type: 'json' };
import { Brain } from '../../src/cats/brain.ts';
import { separateCats } from '../../src/cats/mover.ts';
import { residentScale, startSpot } from '../../src/cats/resident.ts';
import { CatFoley, type CatSound } from '../../src/cats/foley.ts';
import { EventBus } from '../../src/core/events.ts';
import { createRng } from '../../src/core/rng.ts';

const dt = 1 / 30;
const patron = { x: .6, z: 0 };

function setup(id = 'mochi', seed = 'cafe') {
  const bus = new EventBus(), foley = new CatFoley(bus), log: CatSound[] = [];
  bus.on('cat:sound', cue => log.push(cue));
  const brain = new Brain(id, createRng(seed), { x: .6, z: -1.5 });
  const cast = [{ brain }], world = { cats: [brain], player: null };
  function ticks(n: number, input?: () => void) {
    for (let i = 0; i < n; ++i) {
      brain.step(dt, world);
      input?.();
      foley.step(dt, cast);
    }
  }
  function clip(name: string, n = 30) {
    brain.interrupt([{ kind: 'clip', clip: 'cat.' + name, seconds: 10 }], 'perch');
    ticks(n);
  }
  return { brain, foley, log, ticks, clip };
}

it('synchronizes to authored contacts, including interrupted actions and the duplicate landing marker', () => {
  const { clip, ticks, log } = setup();
  clip('play.pounce', 17);
  expect(log).toEqual([]);
  ticks(1);
  expect(log[0]?.event).toBe('cat.pounce');
  clip('play.pounce', 15);
  clip('move.jump_down_low', 24);
  clip('move.land', 15);
  expect(log.map(c => c.event)).toEqual(['cat.pounce', 'cat.land']);
});

it('restores active loops on resume, never replays a past strike, and releases a loop when interrupted', () => {
  const { clip, ticks, log, foley } = setup();
  clip('care.groom_face', 8);
  expect(log).toEqual([]);
  ticks(100);
  clip('care.groom_flank', 50);
  expect(log).toHaveLength(1);
  foley.reset();
  ticks(1);
  clip('play.pounce');
  foley.reset();
  ticks(1);
  expect(log.map(c => [c.event, c.stop])).toEqual([
    ['cat.groom', false], ['cat.groom', false], ['cat.groom', true], ['cat.pounce', false],
  ]);
});

it('follows contented stroke quality and stops purring on the warning tick', () => {
  const { brain, ticks, log } = setup();
  brain.engaged = true;
  ticks(2, () => brain.pet('back', dt, patron));
  ticks(65, () => brain.pet('chin', dt, patron));
  const soft = log.filter(c => c.event === 'cat.purr.soft' && !c.stop);
  expect(soft[0]!.gain).toBeLessThan(soft[1]!.gain);
  expect(log.at(-1)?.event).toBe('cat.purr.deep');
  brain.meter = .5999;
  ticks(3, () => brain.pet('chin', dt, patron));
  expect(log.filter(c => c.event === 'cat.warn.growl')).toHaveLength(1);
  expect(log.at(-1)).toMatchObject({ event: 'cat.purr.deep', stop: true });
  ticks(15);
  expect(log.at(-1)?.stop).toBe(true);
});

it('does not assign Juniper’s water sounds to other cats or use adult purrs for the kitten', () => {
  const { clip, log } = setup('clementine');
  clip('care.paw_water');
  clip('care.knead');
  expect(log.map(c => c.event)).toEqual(['cat.clementine.purr']);
});

it('releases station sounds on interruption and never emits a contact before arrival', () => {
  const { clip, log } = setup();
  clip('care.scratch_post', 4);
  clip('move.land', 1);
  clip('care.scratch_post', 15);
  clip('react.flinch_startle', 15);
  expect(log.map(c => [c.event, c.stop])).toEqual([
    ['cat.land', false], ['cat.scratch', false], ['cat.scratch', true],
  ]);
});

it('never repeats the greeting when resuming close-up view', () => {
  const { brain, ticks, log, foley } = setup('mochi', 'bond');
  brain.affinity = brain.cap;
  ticks(1);
  expect(brain.engage(patron)).toBe(true);
  ticks(50);
  foley.reset();
  ticks(40);
  expect(log.filter(cue => cue.event === 'cat.reply')).toHaveLength(1);
});

function visit(seed: string, events: Set<string>) {
  const bus = new EventBus(), foley = new CatFoley(bus), rng = createRng(seed);
  const placed: { x: number; z: number }[] = [];
  bus.on('cat:sound', cue => { if (!cue.stop) events.add(cue.event); });
  const cast = cats.cats.map(({ id }) => {
    const cat = rng.fork('cat:' + id);
    const spot = id === 'mochi' ? { x: .6, z: -1.5 } : startSpot(cat, placed);
    placed.push(spot);
    const brain = new Brain(id, cat, spot, residentScale(id));
    cat.next(); // Resident randomizes its initial idle phase.
    return { brain };
  });
  const world = { player: { x: 0, z: 1.5 }, cats: cast.map(c => c.brain) };
  const movers = world.cats.map(b => b.mover);
  for (let i = 0; i < 20 * 60 * 30; i++) {
    for (const brain of world.cats) brain.step(dt, world);
    separateCats(movers);
    foley.step(dt, cast);
  }
}

it('covers the inventory across seeded visits, accepted interaction and an authored perk clip', () => {
  // Small platform differences in paths change which residents get a turn at the
  // stations. Hear the same inventory across independent 20-minute schedules.
  const events = new Set<string>();
  for (const seed of ['cafe', 'morning', 'dusk']) visit(seed, events);
  expect(events.size).toBe(27);
  expect(events.has('cat.catnip.roll')).toBe(false);

  const { brain, ticks, log } = setup('mochi', 'bond');
  brain.affinity = brain.cap;
  ticks(1);
  expect(brain.engage(patron)).toBe(true);
  ticks(760, () => brain.pet('chin', dt, patron));
  brain.disengage();
  for (const cue of log) if (!cue.stop) events.add(cue.event);
  expect(events.size).toBe(30);
  const perk = setup();
  perk.clip('perk.catnip_roll', 14);
  expect(perk.log).toEqual([]);
  perk.ticks(1);
  for (const cue of perk.log) if (!cue.stop) events.add(cue.event);
  expect([...events].sort()).toEqual(manifest.sounds.flatMap(sound => sound.events).sort());
}, 20_000);
