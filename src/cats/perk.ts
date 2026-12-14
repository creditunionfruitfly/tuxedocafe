import behavior from '../../data/behavior.json' with { type:'json' };
import { reachable, type Waypoint } from '../scenes/navigation.ts';
import type { Brain, Step, World } from './brain.ts';

export type Toy = 'catnip' | 'laser' | 'feather';
export type Invitation = {
  kind: Toy | 'lap';
  x: number; y: number; z: number;
  ending: boolean;
  immune: readonly string[];
  tasted: string[];
};

const ears = ['cat.layer.ears_forward','cat.layer.tail_flick'];
const pose = (name: string, seconds?: number): Step =>
  ({kind:'clip',clip:'cat.perk.'+name,seconds,layers:ears,satisfy:{play:.07}});
const dist = (a: Waypoint,b: Waypoint) => Math.hypot(a.x-b.x,a.z-b.z);

/** Each resident independently evaluates the opportunity. Limit crowding at the prop. */
export function perkUtility(cat: Brain, offer: Invitation, world: World): number {
  if (!cat.willing(offer.kind) || (offer.kind==='catnip' && offer.immune.includes(cat.id))) return 0;
  const current = cat.goal==='perk' && !cat.planDone;
  let places = offer.kind==='laser' && !offer.ending ? 2 : 1;
  for (const other of world.cats) {
    if (other===cat || other.goal!=='perk' || other.planDone) continue;
    if (--places<=0) return 0;
  }
  if (offer.kind==='lap') return 1.2 + cat.traits.sociability * .5;
  const excitement = cat.traits.playfulness + cat.needs.play;
  const near = Math.max(0,1-dist(cat.mover,offer)/6);
  return 1.15 + .26 * excitement + .36 * near + (current ? .15 : 0) - cat.stress * .3;
}

function approach(cat: Brain, offer: Invitation, range: number, world: World): Waypoint | undefined {
  const heading = Math.atan2(cat.mover.x-offer.x,cat.mover.z-offer.z);
  for (let i=0; i<16; i++) {
    const theta = heading + Math.ceil(i/2) * Math.PI/8 * (i%2 ? -1:1);
    const p = {x:offer.x+Math.sin(theta)*range,z:offer.z+Math.cos(theta)*range};
    if (reachable(p.x,p.z) && world.cats.every(c=>c===cat || dist(c.mover,p)>cat.mover.gap(c.mover))) return p;
  }
}

/** A response uses the normal route planner. A blocked route can never count as contact. */
export function perkPlan(cat: Brain, offer: Invitation, world: World, run: Waypoint): Step[] {
  const lap = offer.kind==='lap', nip = offer.kind==='catnip';
  const p = approach(cat,offer,lap ? .78 : (nip||offer.ending ? .255 : .38)*cat.scale,world);
  if (!p) return [];
  const yaw = Math.atan2(offer.x-p.x,offer.z-p.z);
  const plan: Step[] = [];
  if (offer.kind==='laser' && !offer.ending && dist(cat.mover,p)>1) plan.push(pose('laser_stalk',behavior.perk.wiggleSeconds));
  plan.push({kind:'go',to:p,gait:lap||nip?'walk':'trot',layers:ears},{kind:'face',yaw});
  if (lap) {
    const to = {x:offer.x,y:offer.y,z:offer.z};
    return [...plan,{kind:'jump',clip:'cat.move.jump_up_low',to},
      {kind:'face',yaw:p.z>offer.z?Math.PI:0},
      {kind:'clip',clip:'cat.rest.loaf',seconds:cat.rng.range(behavior.perk.lapCooldown*.5,behavior.perk.lapCooldown),
        layers:['cat.layer.purr_breath'],satisfy:{social:.04,energy:.008}},
      {kind:'face',yaw:yaw+Math.PI},{kind:'jump',clip:'cat.move.jump_down_low',to:{...p,y:0}},
      {kind:'clip',clip:'cat.move.land'}];
  }
  if (offer.ending) return [...plan, pose(offer.kind==='laser'?'toy_catch':'feather_catch')];
  if (nip) return [...plan,pose('catnip_sniff'),pose('catnip_lick'),pose('catnip_roll'),
    {kind:'clip',clip:'cat.social.head_rub',layers:['cat.layer.purr_breath']},
    {kind:'go',gait:'gallop',clip:'cat.perk.catnip_zoom',to:run,satisfy:{play:.08}}];
  return offer.kind==='laser' ? [...plan,pose('laser_butt_wiggle'),pose('laser_pounce')]
    : [...plan,pose('feather_bat'),pose('feather_leap')];
}
