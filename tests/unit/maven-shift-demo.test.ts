import { Group } from 'three';
import { expect,it } from 'vitest';
import roster from '../../data/cats.json' with {type:'json'};
import { Brain } from '../../src/cats/brain.ts';
import { Encounters } from '../../src/cats/encounter.ts';
import { separateCats } from '../../src/cats/mover.ts';
import { residentScale, startSpot, reserveTrayExits, type Cast } from '../../src/cats/resident.ts';
import { createRng } from '../../src/core/rng.ts';
import { FIXED_STEP as dt } from '../../src/core/loop.ts';
import { demonstration } from '../../src/maven/demo.ts';
import { distance, staffFloor } from '../../src/maven/aisle.ts';
import type { Waypoint } from '../../src/scenes/navigation.ts';

function demoCast():Cast {
  const world=createRng('cafe'),placed:Waypoint[]=[];
  const cats=roster.cats.map(({id})=>{
    const rng=world.fork('cat:'+id),p=id==='mochi'?{x:.6,z:-1.5}:startSpot(rng,placed);
    placed.push(p);
    const brain=new Brain(id,rng,p,residentScale(id));
    rng.next(); // cast idle phase
    return brain;
  });
  const encounters=new Encounters(),movers=cats.map(c=>c.mover);
  return {
    residents:cats.map(brain=>({brain,id:brain.id,name:brain.id,root:new Group(),step(){},render(){},eyes(){}})),
    step(dt,player) {
      const state={player,cats,social:true};
      encounters.step(dt,state); reserveTrayExits(cats);
      for (const cat of cats) cat.step(dt,state);
      separateCats(movers);
    },
    dispose(){},
  };
}

it.each(['cuddle','chores','aisle','stress'])('plays the isolated %s choreography via the ordinary ledger and utility scorer',mode=>{
  const cast=demoCast(),demo=demonstration(mode==='stress'?'cuddle':mode,cast),m=demo.shift;
  const seen=new Map<string,number>();
  for (let i=0;i<30*74;i++) {
    demo.step(dt);
    if (!seen.has(m.action)) seen.set(m.action,i/30);
    if (m.cuddle && m.lift>0) {
      if (!m.landing || m.speed || m.available || m.passage({x:3,z:1},m.landing)) throw Error('Unprotected lift');
      if (Math.abs(m.cuddle.mover.y-1.01*m.lift)>.001) throw Error('Lost contact');
      if (mode==='stress' && m.lift>.5) m.cuddle.stress=.35;
    }
    if (!staffFloor(m.x,m.z)) throw Error('Maven outside walkable floor');
    for (const {brain:cat} of cast.residents) {
      if (m.cuddle!==cat && distance(m,cat.mover)<m.radius+cat.mover.radius-1e-6) throw Error('Blocked path through '+cat.id);
    }
  }
  if (process.env.MAVEN_TRACE) console.log(mode,seen);
  if (mode==='cuddle' || mode==='stress') {
    expect(seen.has('rise')).toBe(true);
    expect(seen.has('cradle')).toBe(mode==='cuddle');
    expect(seen.has('lower')).toBe(true);
    expect(seen.has('release')).toBe(true);
    expect(m.cuddle).toBeNull();
    expect(cast.residents[0]!.brain.goal).not.toBe('cuddle');
  } else if (mode==='chores') {
    expect(seen.get('water')).toBeCloseTo(13-dt);
    expect(seen.get('food')).toBeCloseTo(21-dt);
    expect(seen.get('litter')).toBeCloseTo(36-dt);
    expect(seen.has('rake')).toBe(true);
    expect(m.z).toBeLessThan(-5);
  } else expect(seen.has('walk')).toBe(true);
  demo.dispose();
});
