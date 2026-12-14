import { expect, it } from 'vitest';
import { createRng } from '../../src/core/rng.ts';
import { Brain } from '../../src/cats/brain.ts';
import { harnessAvailability, HarnessWalk } from '../../src/cats/harness.ts';
import { streetWalkable } from '../../src/scenes/street-map.ts';
import { reachable } from '../../src/scenes/navigation.ts';
import tuning from '../../data/harness.json' with { type:'json' };

function bonded(id:string, seed=43) {
  const cat=new Brain(id,createRng(seed),{x:0,z:.8});
  cat.affinity=cat.cap;
  return cat;
}
const dt=1/30;
const player={x:0,z:-1.36};
function advance(cat:Brain, count:number) {
  const world={cats:[cat],player};
  for (let i=0;i<count;i++) cat.step(dt,world);
}

it.each(['pepper','pixel','clementine','duchess'])('%s stays home even at full trust',id=>{
  const cat=bonded(id);
  expect(harnessAvailability(cat)).toBe('indoor');
  const walk=new HarnessWalk(cat,player,true);
  expect(walk.phase).toBe('declined');
  expect(walk.restore([])).toBe(false);
  expect(cat.walk).toBeNull();
});

it.each(Object.keys(tuning.walkers))('%s investigates, fits, leaves and comes back independently',id=>{
  const cat=bonded(id);
  cat.affinity=cat.cap*tuning.minAffinityRatio-.0001;
  expect(harnessAvailability(cat)).toBe('bond');
  cat.affinity+=.0001;
  expect(harnessAvailability(cat)).toBe('ready');
  cat.affinity=cat.cap;
  const walk=new HarnessWalk(cat,player);
  expect(new HarnessWalk(cat,player).phase).toBe('declined');
  expect(walk.enter()).toBe(false);
  const phases=new Set(),actions=new Set();
  for (let i=0;i<600;i++) {
    advance(cat,1); phases.add(walk.phase); actions.add(cat.action);
    if (walk.phase==='ready') break;
  }
  expect([...phases]).toEqual(['invitation','fitting','departure','ready']);
  expect(actions.has('cat.perk.harness_sniff')).toBe(true);
  expect(actions.has('cat.perk.harness_low_walk')).toBe(true);
  expect(walk.enter()).toBe(true);
  expect(walk.enter()).toBe(false);
  expect(cat.available).toBe(false);
  expect(cat.engage(player)).toBe(false);
  expect(cat.mover.z).toBe(tuning.outside.z);
  cat.needs.thirst=.9;
  advance(cat,1);
  expect(walk.phase).toBe('returning');
  advance(cat,90);
  expect(walk.phase).toBe('complete');
  expect(cat.walk).toBeNull();
  expect(reachable(cat.mover.x,cat.mover.z)).toBe(true);
  expect(cat.affinity).toBe(cat.cap);
});

it('respects needs, overstimulation, fatigue, stress and a change of heart',()=>{
  const cat=bonded('mochi');
  cat.needs.energy=.91;
  expect(harnessAvailability(cat)).toBe('needs');
  cat.needs.energy=.1; cat.stress=.5;
  expect(harnessAvailability(cat)).toBe('needs');
  cat.stress=0; cat.meter=.7;
  expect(harnessAvailability(cat)).toBe('needs');
  cat.meter=0; cat.engaged=true;
  expect(harnessAvailability(cat)).toBe('busy');
  cat.engaged=false;
  const walk=new HarnessWalk(cat,player);
  advance(cat,20); cat.needs.hunger=.98; advance(cat,1);
  expect(walk.phase).toBe('declined');
  expect(cat.walk).toBeNull();
});

it('stops an interrupted invitation and never claims a blocked arrival',()=>{
  const cat=bonded('biscuit');
  const walk=new HarnessWalk(cat,player);
  advance(cat,35); walk.cancel();
  expect(cat.walk).toBeNull();
  cat.mover.staffPassage=()=>false;
  const retry=new HarnessWalk(cat,player);
  advance(cat,610);
  expect(retry.phase).toBe('declined');
  expect(cat.walk).toBeNull();
});

it('studies every encounter on clear pavement, caps bond and preserves the journal across reload',()=>{
  const cat=bonded('juniper'), patron={...player};
  const walk=new HarnessWalk(cat,patron,true);
  const bond=cat.affinity=cat.cap*.7;
  expect(walk.restore([])).toBe(true);
  for (const kind of ['planter','door','bench','window','leaf','lamp','lamp'] as const) {
    Object.assign(patron,walk.studyEncounter(kind));
    expect(streetWalkable(patron.x,patron.z)).toBe(true);
    expect(streetWalkable(cat.mover.x,cat.mover.z,.25)).toBe(true);
    advance(cat,130);
    expect(walk.discoveryId).toBe(kind);
  }
  expect(walk.discoveries).toHaveLength(6);
  expect(cat.affinity-bond).toBeCloseTo(tuning.maxBond);
  walk.cancel();
  const resumed=new HarnessWalk(cat,patron);
  expect(resumed.restore(walk.discoveries)).toBe(true);
  expect(new Set(resumed.discoveries)).toEqual(new Set(walk.discoveries));
  expect(cat.mover.x).toBe(tuning.outside.x);
  expect(resumed.studyEncounter('lamp')).toBeUndefined();
});

it('reserves a paid resident before the first indoor tick even below the invitation threshold',()=>{
  const cat=bonded('waffles');
  cat.affinity=0;
  const walk=new HarnessWalk(cat,player);
  expect(walk.reservePaid([])).toBe(true);
  const {x,z}=cat.mover;
  const thirst=cat.needs.thirst;
  advance(cat,12000);
  expect(cat.needs.thirst).toBe(thirst);
  expect([cat.mover.x,cat.mover.z,walk.phase,cat.available]).toEqual([x,z,'ready',false]);
  expect(walk.enter()).toBe(true);
  expect(walk.reservePaid([])).toBe(false);
  walk.headBack();
  advance(cat,90);
  expect(cat.walk).toBeNull();
});

it('an idle companion can initiate a return without any player input',()=>{
  const cat=bonded('mochi');
  const walk=new HarnessWalk(cat,player,true);
  advance(cat,400);
  expect(walk.enter()).toBe(true);
  for(let i=0;i<12000 && walk.outside;i++) advance(cat,1);
  expect(walk.phase).toBe('complete');
  expect(cat.walk).toBeNull();
});

it('uses a clear threshold on return while other residents remain in the café',()=>{
  const cat=bonded('biscuit'), other=bonded('mochi');
  const walk=new HarnessWalk(cat,player);
  walk.restore([]);
  other.mover.place(tuning.entrance.x+.72,tuning.entrance.z,0);
  cat.step(dt,{cats:[other],player:null});
  walk.cancel();
  const m=cat.mover, neighbor=other.mover;
  expect(Math.hypot(m.x-neighbor.x,m.z-neighbor.z)).toBeGreaterThan(m.gap(neighbor));
  expect(reachable(m.x,m.z)).toBe(true);
  expect(Math.abs(m.x)).toBeGreaterThan(.6);
  expect(m.previousX).toBe(m.x);
  expect(m.previousZ).toBe(m.z);
});
