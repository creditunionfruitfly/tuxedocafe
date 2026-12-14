import type { Cast } from '../cats/resident.ts';
import { Economy, jobs, newLedger } from '../economy/cafe.ts';
import prices from '../../data/economy.json' with {type:'json'};
import { MavenShift } from './shift.ts';

// This scene owns a fresh cast. Its initial positions and needs lead to
// ordinary utility decisions, with no hand interaction or forced cat plans.
const marks=[
  [1.2,1.3],[-3.8,1.55],[-2.8,2.15],[-1.55,1.55],
  [3.9,2.3],[3.3,1.5],[-4.1,-.3],[3.65,-.65],
] as const;
export function demonstration(mode:string,cast:Cast) {
  const cuddle=mode==='cuddle',crowd=mode==='aisle';
  const brains=cast.residents.map(r=>r.brain);
  for (const [index,brain] of brains.entries()) {
    const m=brain.mover;
    const [x,z]=(crowd && [[-.57,-4.33],[-1.4,-3.4],[-3.85,-2.58],[-2.6,-2.3]][index]) || marks[index]!;
    m.x=m.previousX=x; m.z=m.previousZ=z;
    Object.assign(brain.needs,{social:.04,energy:.68,hunger:.06,thirst:.06,play:.05,grooming:.1,litter:.04});
    if (index===0 && cuddle) Object.assign(brain.needs,{social:.95,energy:.1});
    if (index<3 && crowd) Object.assign(brain.needs,{[index===1?'thirst':'hunger']:.91,energy:.1});
  }
  const ledger=newLedger(),economy=new Economy(ledger),shift=new MavenShift(ledger,brains);
  const deadlines={water:13,food:21,litter:36};
  if (!cuddle) for (const job of jobs) ledger.stations[job].age=prices.chores[job].staffAfterSeconds-deadlines[job];
  else {
    shift.x=shift.previousX=0; shift.z=shift.previousZ=1.25;
    shift.yaw=shift.previousYaw=Math.PI/2;
  }
  let waiting=cuddle,elapsed=0;
  return {
    shift,
    step(dt:number) {
      elapsed+=dt;
      if (waiting && (shift.cuddle || elapsed>8)) waiting=false;
      if (waiting) brains[0]!.staff!.open=true;
      else shift.step(dt,null);
      economy.step(dt,job=>shift.complete(job));
      for (const cat of brains) {
        cat.dirty[0]=ledger.tray===0 && economy.due('litter');
        cat.dirty[1]=ledger.tray===1 && economy.due('litter');
      }
      cast.step(dt,null);
    },
    dispose(){shift.dispose();},
  };
}
