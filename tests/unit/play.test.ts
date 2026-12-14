import { describe, expect, it } from 'vitest';
import { Group, Ray, Scene, Vector3 } from 'three';
import { behavior } from '../../src/cats/locations.ts';
import { Brain } from '../../src/cats/brain.ts';
import type { Resident } from '../../src/cats/resident.ts';
import { createRng } from '../../src/core/rng.ts';
import { Play } from '../../src/interaction/play.ts';
import { separateCats } from '../../src/cats/mover.ts';
import { reachable } from '../../src/scenes/navigation.ts';

function playtest(id='mochi', x=.2,z=1.25){
  const scene = new Scene(), hand=new Group(), brain = new Brain(id,createRng('toy-'+id),{x,z});
  const resident:Resident={id,name:id,root:new Group(),brain,step(){},render(){},eyes(){}};
  const memory={bonds:{} as Record<string,number>,immune:[] as string[],activeNip:[] as string[]};
  const play = new Play(scene,{residents:[resident],step(){},dispose(){}},memory,hand);
  const ray = new Ray(new Vector3(0,1.6,2.2),new Vector3(0,-1.6,-2.2).normalize());
  const clips=new Set<string>(), cues:string[]=[];
  play.onCue=cue=>cues.push(cue);
  function advance(seconds:number,lap:{x:number;y:number;z:number}|null=null){
    for(let i=0;i<seconds*30;i++){
      play.step(1/30,ray,lap);
      brain.step(1/30,{player:null,cats:[brain],social:true});
      separateCats([brain.mover]);
      if (brain.action) clips.add(brain.action);
    }
  }
  return {brain,advance,play,scene,ray,clips,cues,memory,hand};
}
describe('Tranquility independent responses',()=>{
  it('approves only willing catnip responders, remembers only actual participants',()=>{
    const {brain,play,advance,ray,clips,memory}=playtest();
    expect(playtest('juniper').play.eligible('catnip')).toBe(false);
    expect(playtest('clementine').play.eligible('catnip')).toBe(false);
    expect(play.eligible('catnip')).toBe(true);
    brain.meter=1;
    expect(play.eligible('catnip')).toBe(false);
    brain.meter=0;
    const spot=play.place(ray);
    expect(spot).toMatchObject({x:0});
    play.start('catnip',600,spot!);
    advance(19);
    for(const name of ['catnip_sniff','catnip_lick','catnip_roll','catnip_zoom']) expect(clips.has('cat.perk.'+name),name).toBe(true);
    expect(clips.has('cat.social.head_rub')).toBe(true);
    expect(memory.activeNip).toEqual([brain.id]);
    play.stop();
    expect(memory.immune).toEqual([brain.id]);
    advance(35);
    expect(play.eligible('catnip')).toBe(false);
  });
  it('rejects placement in a table, on a cat or in the sky',()=>{
    const {ray,play}=playtest();
    for (const target of [new Vector3(-2,0,-.6),new Vector3(.2,0,1.25),new Vector3(0,2,0)]) {
      ray.direction.subVectors(target,ray.origin).normalize();
      expect(play.place(ray)).toBeNull();
    }
  });
  it('redirects the laser away from heads, then always leaves reachable physical prey on cancellation',()=>{
    const {play,advance,brain,clips,cues,scene,hand,ray}=playtest('mochi',0,.6);
    brain.mover.yaw=Math.PI;
    play.start('laser',120);
    advance(1/30);
    expect(brain.invitation?.z).toBeGreaterThan(.1);
    ray.direction.set(2,-1.6,-1).normalize();
    advance(15);
    expect(clips.has('cat.perk.laser_stalk')).toBe(true);
    expect(clips.has('cat.perk.laser_butt_wiggle')).toBe(true);
    expect(clips.has('cat.perk.laser_pounce')).toBe(true);
    play.stop();advance(1/30);
    expect(play.finishing).toBe(true);
    expect(reachable(brain.invitation!.x,brain.invitation!.z)).toBe(true);
    advance(22);
    expect(clips.has('cat.perk.toy_catch')).toBe(true);
    expect(cues).toEqual(['catch']);
    expect(play.finishing).toBe(false);
    play.dispose();
    expect(scene.children).toHaveLength(0);
    expect(hand.children).toHaveLength(0);
  });
  it('steers the feather and bell, then lets a cat catch it at timeout',()=>{
    const {play,advance,brain,clips,cues,ray}=playtest();
    play.start('feather',20);
    advance(6);
    const before=brain.invitation!.x;
    ray.direction.x+=.3;ray.direction.normalize();
    advance(.1);
    expect(brain.invitation!.x).toBeGreaterThan(before);
    advance(35);
    expect(clips.has('cat.perk.feather_bat')).toBe(true);
    expect(clips.has('cat.perk.feather_leap')).toBe(true);
    expect(clips.has('cat.perk.feather_catch')).toBe(true);
    expect(cues).toContain('bell');
    expect(cues).toContain('catch');
  });
  it('a trusting cat can approach a lap, and safely descends on Stand',()=>{
    const {brain,advance}=playtest('mochi',-2.9,.7);
    const lap={x:-2.86,y:.575,z:-.6};
    expect(brain.willing('lap')).toBe(false);
    expect(brain.goal).not.toBe('perk');
    brain.affinity=brain.cap;
    advance(9,lap);
    expect(brain.mover.y).toBeCloseTo(lap.y);
    advance(6);
    expect(brain.mover.y).toBe(0);
    expect(reachable(brain.mover.x,brain.mover.z)).toBe(true);
  });
  it('witnessed refills earn capped trust while dirty litter raises stress',()=>{
    const {brain,play,advance,memory}=playtest('mochi',1.4,.65);
    brain.mover.yaw=Math.PI;
    const before=brain.affinity;
    play.refill('water');
    expect(brain.affinity).toBeGreaterThan(before);
    expect(memory.bonds.mochi).toBe(brain.affinity);
    expect(brain.affinity).toBeLessThan(brain.cap);
    play.litter(0,true); play.litter(1,true);
    advance(8);
    expect(brain.stress).toBeGreaterThan(0);
    expect(brain.score('litter',{cats:[brain],player:null})).toBe(0);
    play.litter(0,false); play.litter(1,false);
    advance(6);
    expect(brain.stress).toBe(0);
  });
  it.each([0,1] as const)('walks through the lip of clean tray %i, reserves the exit and returns to the floor',index=>{
    const tray=behavior.litter[index]!,{brain,play,advance,clips}=playtest('mochi',3.37,-3.11);
    play.litter(index===0?1:0,true);
    brain.needs.litter=1;
    advance(6);
    expect(play.occupied(index)).toBe(true);
    expect(brain.mover.x).toBeCloseTo(tray.x);
    expect(brain.mover.y).toBeCloseTo(.063);
    advance(16);
    expect(clips.has('cat.care.litter_dig')).toBe(true);
    expect(clips.has('cat.care.litter_cover')).toBe(true);
    expect(play.occupied(index)).toBe(false);
    expect(brain.mover.y).toBe(0);
  });
});
