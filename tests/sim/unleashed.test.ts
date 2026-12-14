import { expect, it } from 'vitest';
import { Brain } from '../../src/cats/brain.ts';
import { HarnessWalk } from '../../src/cats/harness.ts';
import { createRng } from '../../src/core/rng.ts';
import { streetMap, streetWalkable } from '../../src/scenes/street-map.ts';
import tuning from '../../data/harness.json' with { type:'json' };

/** A patron alternates direction and runs out of slack at narrow passages.
 * Check every fixed step, including blocked returns and repeated outings. */
function replay(id:string, seed:number) {
  const cat=new Brain(id,createRng(seed),{x:0,z:1});
  const m=cat.mover, player={x:0,z:-1.36};
  const world={player:null,cats:[],social:true};
  const trace:string[]=[];
  let distance=0;
  for (let i=0;i<5;i++) {
    cat.needs.energy=cat.needs.hunger=cat.needs.thirst=cat.needs.litter=.08;
    cat.affinity=.8*cat.cap;
    const walk=new HarnessWalk(cat,player);
    player.x=0; player.z=-1.36;
    walk.restore([]);
    walk.rain=i%3===0; walk.dusk=i%2===0;
    for (let frame=0;frame<12000 && walk.outside;frame++) {
      const dir=i%2===0?1:-1;
      const gap=Math.hypot(m.x-player.x,m.z-player.z);
      const speed=gap>=tuning.softLength?0:.038;
      streetMap.slide(player,player.z< -5.83?dir*speed*Math.sign(Math.cos(frame/1100)):0,
        player.z> -5.83?-speed:Math.sin(frame/76)*speed*.15);
      walk.tension=Math.min(1,Math.max(0,(gap-1.65)/.45));
      if (frame%617===0) walk.reassure();
      if (frame%853===0) walk.invite();
      if (frame%1100===0) walk.crouch=!walk.crouch;
      cat.step(1/30,world);
      if (!walk.outside) break;
      if (!streetWalkable(m.x,m.z,m.radius)) throw new Error('Left pedestrian area');
      const stride=Math.hypot(m.x-m.previousX,m.z-m.previousZ);
      if (!(stride<=.931/30)) throw new Error('Nonphysical displacement');
      distance+=stride;
      if (frame%200===0) trace.push([frame,m.x,m.z,m.yaw,cat.action,walk.phase].join());
    }
    expect(walk.phase).toBe('complete');
    expect(cat.walk).toBeNull();
    trace.push(...walk.discoveries);
  }
  expect(distance).toBeGreaterThan(25);
  return trace;
}
it.each(Object.keys(tuning.walkers))('%s keeps seeded outings repeatable and pedestrian-only',id=>{
  expect(replay(id,150)).toEqual(replay(id,150));
});
