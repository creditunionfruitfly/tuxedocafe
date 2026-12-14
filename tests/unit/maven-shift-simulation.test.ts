import { expect, it } from 'vitest';
import roster from '../../data/cats.json' with {type:'json'};
import { Brain } from '../../src/cats/brain.ts';
import { Encounters } from '../../src/cats/encounter.ts';
import { separateCats } from '../../src/cats/mover.ts';
import { residentScale, startSpot, reserveTrayExits } from '../../src/cats/resident.ts';
import { createRng } from '../../src/core/rng.ts';
import { FIXED_STEP as dt } from '../../src/core/loop.ts';
import { Economy, jobs, newLedger } from '../../src/economy/cafe.ts';
import { MavenShift } from '../../src/maven/shift.ts';
import { distance, staffFloor } from '../../src/maven/aisle.ts';
import type { Waypoint } from '../../src/scenes/navigation.ts';


function simulate(seed:string,minutes:number,patron:boolean) {
  const rng=createRng(seed), placed:Waypoint[]=[];
  const cats=roster.cats.map(({id})=>{
    const random=rng.fork('cat:'+id);
    const p=id==='mochi'?{x:.6,z:-1.5}:startSpot(random,placed);
    placed.push(p);
    const cat=new Brain(id,random,p,residentScale(id));
    random.next(); // cast idle phase
    return cat;
  });
  const encounters=new Encounters(),movers=cats.map(cat=>cat.mover);
  const ledger=newLedger(),economy=new Economy(ledger),staff=new MavenShift(ledger,cats,rng.fork('shift'));
  const world={cats,social:true,player:{x:0,z:2.2}};
  let serves=0,covered=0,invites=0,lifts=0,landings=0,away=0,maxAway=0;
  let previous:Brain|null=null,carried=false;
  const steps=Math.floor(minutes*60/dt);
  for (let i=0;i<steps;i++) {
    if (patron) for (const job of jobs) if (economy.due(job)) economy.finish(job);
    staff.step(dt,world.player);
    economy.step(dt,job=>{
      if (staff.complete(job)) serves++; else covered++;
    });
    encounters.step(dt,world);
    reserveTrayExits(cats);
    for (const cat of cats) {
      cat.dirty[0]=!ledger.tray && economy.due('litter');
      cat.dirty[1]=!!ledger.tray && economy.due('litter');
      cat.step(dt,world);
    }
    separateCats(movers);
    if (!staffFloor(staff.x,staff.z)) throw Error('Furniture contact at '+i+' '+JSON.stringify([seed,staff.x,staff.z,staff.previousX,staff.previousZ,staff.assignment]));
    away=staff.z>-5?away+dt:0; maxAway=Math.max(maxAway,away);
    for (const cat of cats) {
      const m=cat.mover;
      if (cat!==staff.cuddle && distance(m,staff)+1e-6<m.radius+staff.radius)
        throw Error(`${seed} tick ${i}: ${cat.id} ${cat.goal} at ${m.x},${m.z} / ${staff.action} ${staff.x},${staff.z}`);
    }
    if (staff.cuddle && !previous) invites++;
    if (staff.lift>0) {
      if (!carried) { carriesCheck(staff); lifts++; carried=true; }
      if (staff.speed || staff.cuddle?.mover.y===0) throw Error('Lost support');
    }
    if (previous && !staff.cuddle && carried) {
      expect(previous.mover.y).toBe(0); landings++; carried=false;
    }
    previous=staff.cuddle;
  }
  return {seed,minutes,patron,serves,covered,invites,lifts,landings,maxAway:Math.round(maxAway),carried};
}
function carriesCheck(staff:MavenShift) {
  expect(staff.landing).toBeTruthy();
  expect(staff.cuddle?.goal).toBe('cuddle');
  expect(staff.cuddle?.action).toBe('cat.rest.loaf');
}

it('keeps eight independent residents clear of the staff route and brings lifted cats back down',()=>{
  const minutes=Number(process.env.MAVEN_MINUTES??6);
  const result=[simulate('cafe',minutes,true),simulate('afternoon',minutes,false)];
  if (process.env.MAVEN_MINUTES) console.log(result);
  for (const run of result) {
    expect(run.lifts-run.landings).toBe(Number(run.carried));
    expect(run.maxAway).toBeLessThan(90);
  }
  expect(result[1]!.serves+result[1]!.covered).toBeGreaterThan(0);
},process.env.MAVEN_MINUTES?300_000:20_000);
it('clears transient tray exits independently of the social reservation lifetime',()=>{
  const a=new Brain('mochi',createRng(1),{x:3.5,z:-4.3});
  const b=new Brain('pepper',createRng(2),{x:0,z:0});
  const meeting=[{x:1,z:1}]; b.mover.reserved=meeting;
  a.tray=1;
  for (let tick=0;tick<600;tick++) reserveTrayExits([a,b]);
  expect(a.mover.exits).toHaveLength(0); expect(b.mover.exits).toHaveLength(1);
  a.tray=-1; reserveTrayExits([a,b]);
  expect(b.mover.exits).toHaveLength(0); expect(b.mover.reserved).toBe(meeting);
});
