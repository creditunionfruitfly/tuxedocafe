import { expect, it } from 'vitest';
import settings from '../../data/maven-shift.json' with {type:'json'};
import { MavenShift } from '../../src/maven/shift.ts';
import { staffFloor, staffRoute, travelTime, distance } from '../../src/maven/aisle.ts';
import { Brain } from '../../src/cats/brain.ts';
import { createRng } from '../../src/core/rng.ts';
import { FIXED_STEP as dt } from '../../src/core/loop.ts';
import { Economy, newLedger, restoreLedger, type Job } from '../../src/economy/cafe.ts';
import { behavior } from '../../src/cats/locations.ts';
import { walkable, type Waypoint } from '../../src/scenes/navigation.ts';

const home=settings.home;
const prepare=(job:Job='water',left=16,tray:0|1=0,cats:Brain[]=[])=>{
  const snapshot=newLedger();
  snapshot.stations.water.age=-60; snapshot.stations.water.interval=60;
  snapshot.stations[job].age=120-left;
  snapshot.tray=tray; snapshot.cash=15; snapshot.credited=true;
  const ledger=restoreLedger(snapshot,false),economy=new Economy(ledger),m=new MavenShift(ledger,cats);
  const events:string[]=[];
  const step=(player:Waypoint|null=null)=>{
    m.step(dt,player);
    economy.step(dt,kind=>events.push((m.complete(kind)?'Maven ':'Staff ')+kind));
  };
  return {ledger,economy,m,step,events};
};
it('keeps the service aisle private and route lengths sensitive to turns',()=>{
  expect(walkable(home.x,home.z)).toBe(false);
  expect(staffFloor(home.x,home.z)).toBe(true);
  for (const end of [behavior.spots.water,behavior.spots.food,...behavior.litter.map(p=>p.from)]) {
    const path=staffRoute(home,end);
    expect(path.length).toBeGreaterThan(1);
    expect(path.at(-1)).toMatchObject(end);
    expect(travelTime(home,0,path,Math.PI)).toBeGreaterThan(distance(home,end)/settings.speed);
  }
});

it.each([['water',0],['food',0],['litter',0],['litter',1]] as const)('reconstructs %s tray %d from the ledger and starts service exactly on completion',(kind,tray)=>{
  const {m,ledger,events,step}=prepare(kind,16,tray);
  let arrived=0;
  for (let i=0;i<30*16;i++) {
    step();
    if (m.assignment && m.action==='idle') arrived+=dt;
    if (i<30*16-1 && events.length) throw Error('Changed staff deadline');
    if (Math.hypot(m.x-m.previousX,m.z-m.previousZ)>settings.speed*dt+1e-8) throw Error('Speed limit exceeded');
  }
  expect(arrived).toBeGreaterThan(0); expect(arrived).toBeLessThan(.5);
  expect(events).toEqual(['Maven '+kind]); expect(m.action).toBe(kind);
  expect(m.actionSeconds).toBe(0); expect(m.complete(kind)).toBe(false);
  expect(ledger.cash).toBe(15); expect(ledger.stations[kind].cycle).toBe(1);
  if (kind==='litter') {
    expect(ledger.tray).toBe(1-tray); expect(m.target?.z).toBe(behavior.litter[tray]!.z);
    for (let i=0;i<130;i++) step();
    expect(m.action).toBe('rake');
  }
});
it('leaves the ledger, trash clock, and rewards entirely to the economy',()=>{
  const {m,ledger,events,step,economy}=prepare();
  const control=new Economy(structuredClone(ledger));
  for (let i=0;i<300;i++) {step();control.step(dt,()=>{});}
  expect(m.assignment).toBe('water');
  expect(economy.finish('water')).toBe(true); control.finish('water');
  step(); control.step(dt,()=>{});
  expect(m.assignment).toBeNull();
  for (let i=0;i<240;i++) {step();control.step(dt,()=>{});}
  expect(ledger).toEqual(control.data); expect(events).toEqual([]);
});
it('lets staff cover simultaneous and unreachable deadlines, including an occupied tray',()=>{
  const priority=prepare('food');
  priority.ledger.stations.water.age=104;
  for (let i=0;i<480;i++) priority.step();
  expect(priority.events).toEqual(['Maven water','Staff food']);
  const blocked=prepare('water');
  for (let i=0;i<480;i++) blocked.step({x:-.8,z:-4.43});
  expect(blocked.events).toEqual(['Staff water']);
  const cat=new Brain('pixel',createRng(42),behavior.litter[1]!);
  cat.tray=1;
  const occupied=prepare('litter',16,1,[cat]);
  for (let i=0;i<480;i++) occupied.step();
  expect(occupied.events).toEqual(['Staff litter']); expect(cat.tray).toBe(1);
  const late=prepare('food',1);
  for (let i=0;i<30;i++) late.step();
  expect(late.events).toEqual(['Staff food']); expect(late.m.z).toBe(home.z);
});
it('accepts nearby conversations only while free and turns toward the patron',()=>{
  const {m,step,events}=prepare();
  expect(m.beginTalk({x:0,z:0})).toBe(false);
  const player={x:-2.52,z:-3.78};
  expect(m.beginTalk(player)).toBe(true);
  for (let i=0;i<480;i++) step(player);
  expect(m.yaw).toBeCloseTo(Math.atan2(player.x-m.x,player.z-m.z));
  expect(events).toEqual(['Staff water']); m.endTalk();
  expect(m.available).toBe(true);
  expect(m.passage(player,home)).toBe(false);
});
it('drops a carried bowl assignment and refuses to claim a different litter cycle',()=>{
  const {step,m,economy,ledger}=prepare();
  for (let i=0;i<330;i++) step();
  expect(m.assignment).toBe('water');
  expect(m.beginTalk({x:m.x,z:m.z+.6})).toBe(false);
  const events:boolean[]=[];
  for (let i=330;i<480;i++) {
    m.step(dt,null,true);
    economy.step(dt,kind=>events.push(m.complete(kind)));
  }
  expect(events).toEqual([false]);expect(ledger.stations.water.cycle).toBe(1);
  const swap=prepare('litter');
  for (let i=0;i<450;i++) swap.step();
  expect(swap.m.assignment).toBe('litter');
  swap.ledger.tray=1;
  for (let i=0;i<30;i++) swap.step();
  expect(swap.events).toEqual(['Staff litter']);
});
it('uses the same 1.65 m closest-edge reach for conversation as the moving proxy',()=>{
  const {m}=prepare();
  expect(m.beginTalk({x:m.x,z:m.z+1.821})).toBe(false);
  expect(m.beginTalk({x:m.x,z:m.z+1.819})).toBe(true);
});
