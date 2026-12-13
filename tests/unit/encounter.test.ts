import { expect, it } from 'vitest';
import { Brain, pairOf, type World } from '../../src/cats/brain.ts';
import { Encounters, type EncounterKind } from '../../src/cats/encounter.ts';
import { separateCats } from '../../src/cats/mover.ts';
import { residentScale, startSpot } from '../../src/cats/resident.ts';
import { CatFoley, type CatSound } from '../../src/cats/foley.ts';
import { EventBus } from '../../src/core/events.ts';
import { FixedLoop, FIXED_STEP } from '../../src/core/loop.ts';
import { createRng } from '../../src/core/rng.ts';
import cast from '../../data/cats.json' with { type: 'json' };
import catalog from '../../data/animation-catalog.json' with { type: 'json' };

function pair(seed: number, left = 'mochi', right = 'waffles', center = -.8) {
  const rng = createRng(seed);
  return [left,right].map((id,i) => {
    const cat = new Brain(id,rng.fork(id),{x:center + (i-.5)*.93,z:1.3},residentScale(id));
    Object.assign(cat.needs,{social:.87,grooming:.55,energy:.39,play:.87});
    return cat;
  });
}
function setup(cats: Brain[]) {
  const life = new Encounters(), movers = cats.map(c => c.mover);
  const world: World = {cats,player:null,social:true};
  const step = (dt = FIXED_STEP, state = world) => {
    life.step(dt,state);
    for (const cat of cats) cat.step(dt,state);
    separateCats(movers);
  };
  return {cats,life,world,step};
}
function replay(seed: number, fps: number, left: string, right: string) {
  const {life,cats,step} = setup(pair(seed,left,right));
  const trace: string[] = [];
  const loop = new FixedLoop(dt => {
    step(dt);
    trace.push([life.meetings[0]?.kind,life.meetings[0]?.phase,...cats.flatMap(c => [c.action,c.mover.x,c.mover.z,c.needs.social])].join(':'));
  }, () => {});
  for (let f=0;f<=10*fps;f++) loop.frame(f * 1000/fps);
  expect(trace).toHaveLength(300);
  return trace;
}

it('replays all 28 symmetric relationships identically at 30, 60 and 144 Hz', () => {
  let n = 0;
  for (const {id:a} of cast.cats) for (const {id:b} of cast.cats) {
    if (a >= b) continue;
    const trace = replay(++n,30,a,b);
    expect(trace[0]!.startsWith(':')).toBe(false);
    expect(trace[0]!.startsWith('tense:')).toBe(pairOf(a,b)==='tense');
    expect(replay(n,60,a,b)).toEqual(trace);
    expect(replay(n,144,a,b)).toEqual(trace);
  }
  expect(n).toBe(28);
});

function example(kind: EncounterKind) {
  for (let seed=0;seed<200;seed++) {
    const scene = setup(pair(seed));
    scene.step();
    if (scene.life.meetings[0]?.kind === kind) return scene;
  }
  throw new Error('No ' + kind + ' occurred');
}

it('reaches every paired clip through seeded decisions, exits and yields without teleports', () => {
  const clips = new Set<string>();
  for (let i=0;i<65;i++) {
    const {life,cats,step} = setup(pair(i));
    for (let tick=0;tick<900;tick++) {
      step();
      for (const {action,mover} of cats) {
        if (action) clips.add(action);
        if (life.meetings.length && Math.hypot(mover.x-mover.previousX,mover.z-mover.previousZ) > .041) throw new Error('Unexpected displacement at ' + action);
      }
      if (!life.meetings.length) break;
    }
    expect(cats.every(c => !c.partner && !c.mover.reserved.length)).toBe(true);
  }
  expect(catalog.socialClips.filter(c => !clips.has(c.name)).map(c=>c.name)).toEqual([]);
});

it('never disturbs sleeping cats, refuses crowded approaches and reserves independent exits for disjoint pairs', () => {
  const sleeping = setup(pair(1));
  sleeping.cats[0]!.interrupt([{kind:'clip',clip:'cat.rest.sleep_curl',seconds:40}],'rest');
  sleeping.step();
  expect(sleeping.life.meetings).toHaveLength(0);
  const group = setup([...pair(2,'pepper','biscuit',-2), ...pair(2,'mochi','waffles',1.65)]);
  group.step();
  expect(group.life.meetings).toHaveLength(2);
  const [a,b] = group.life.meetings;
  expect(a!.a.mover.reserved).toEqual(b!.spots);
  const blocked = a!.spots.at(-1)!;
  b!.a.mover.place(blocked.x,blocked.z,0);
  group.step();
  expect(a!.a.partner).toBeNull();
  expect(a!.b.partner).toBeNull();
});

it.each(['player','urgent','partner','warning'] as const)('cancels grooming on %s and releases reservations', reason => {
  const {life,cats,step,world} = example('groom');
  for (let i = 0;i<240 && !cats.some(c=>c.action === 'cat.social.groom_lick');i++) step();
  expect(life.meetings[0]?.phase).toBe('contact');
  const cat = cats[0]!;
  if (reason === 'urgent') cat.needs.thirst = 1;
  if (reason === 'warning') cat.meter = .6;
  if (reason === 'partner') cat.interrupt([], 'rest');
  step(FIXED_STEP,{...world,player:reason === 'player' ? cat.mover : null});
  expect(cats.every(c => !c.partner && !c.action?.includes('groom_lick'))).toBe(true);
  expect(life.meetings).toHaveLength(0);
});

it('gates rubs on contact, plays the second marker and stops both on separation', () => {
  const {cats,step} = example('rub');
  const bus = new EventBus(), log: CatSound[] = [], foley = new CatFoley(bus);
  bus.on('cat:sound',sound=>{if(sound.id===cats[0]!.id) log.push(sound);});
  const residents = cats.map(brain=>({brain}));
  for (let i=0;i<350;i++) {
    step();
    cats[0]!.contact = true;
    foley.step(FIXED_STEP,residents);
    if (!cats[0]!.partner) break;
  }
  expect(log.filter(c=>c.event==='cat.rub' || c.event==='cat.purr.soft').map(c=>[c.event,c.stop])).toEqual([
    ['cat.rub',false],['cat.purr.soft',false],['cat.purr.soft',true],['cat.rub',true],
  ]);
});

it('lets all eight autonomous residents participate while continuing to meet their own needs', () => {
  const rng = createRng('cafe'), placed: {x:number;z:number}[] = [];
  const cats = cast.cats.map(({id}) => {
    const stream = rng.fork('cat:' + id);
    const start = id === 'mochi' ? {x:.6,z:-1.5} : startSpot(stream,placed);
    placed.push(start);
    const cat = new Brain(id,stream,start,residentScale(id));
    stream.next();
    return cat;
  });
  const {life,step} = setup(cats);
  const world = {cats,player:{x:0,z:2.2},social:true};
  const participants = new Set(), outcomes = new Set(), care = new Set();
  for (let i=0;i<15*60*30;i++) {
    step(FIXED_STEP,world);
    for (const {a,b,kind,phase} of life.meetings) {
      participants.add(a.id); participants.add(b.id);
      if (phase === 'release') outcomes.add(kind);
    }
    for (const cat of cats) if (cat.action?.startsWith('cat.care.')) care.add(cat.action);
  }
  expect(participants.size).toBe(8);
  expect(outcomes.size).toBeGreaterThanOrEqual(4);
  expect(care.has('cat.care.drink_lap')).toBe(true);
  expect(care.has('cat.care.eat_crouch')).toBe(true);
},20000);
