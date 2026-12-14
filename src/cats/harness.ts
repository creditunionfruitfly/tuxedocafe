import roster from '../../data/cats.json' with { type: 'json' };
import tuning from '../../data/harness.json' with { type: 'json' };
import row from '../../data/downtown.json' with { type: 'json' };
import { streetRoute, streetWalkable } from '../scenes/street-map.ts';
import type { Waypoint } from '../scenes/navigation.ts';
import type { Brain, Step, World } from './brain.ts';

export type WalkPhase = 'invitation'|'fitting'|'departure'|'ready'|'exploring'|'returning'|'complete'|'declined';
export type Discovery = 'planter'|'door'|'bench'|'window'|'leaf'|'lamp';
type Spot = Waypoint & { kind: Discovery; yaw: number };
const notes: Record<Discovery,string> = {
  planter:'Sniffed the flowers and listened to the leaves rustle.',
  door:'Recognized the café door by its familiar scent.',
  bench:'Found a quiet spot beside the courtyard bench.',
  window:'Met a curious reflection in a shop window.',
  leaf:'Followed a tumbling leaf through the tree shadows.',
  lamp:'Watched a tiny moth circle a warm streetlamp.',
};
const spots: Spot[] = [{ kind:'door', x:0, z:-.53, yaw:0 }];
for (const [x,z] of row.planters) {
  const side = Math.sign(x!);
  const tilt = z! < -row.setback ? 0 : z! < -2 ? -.53 : .53;
  spots.push({kind:'planter',x:x!-side*.91,z:z!+tilt,yaw:Math.atan2(side*.91,-tilt)});
}
for (const [x,z] of row.benches) {
  const side = Math.sign(x!);
  spots.push({kind:'bench',x:x!-side*.7,z:z!,yaw:side*Math.PI/2});
}
for (const x of row.lamps) {
  spots.push({kind:'lamp',x,z:-6.53,yaw:Math.PI},{kind:'leaf',x:x-.9,z:-6.08,yaw:Math.PI/2});
  if (Math.abs(x)>row.courtWidth/2) spots.push({kind:'window',x,z:-row.setback-1.45,yaw:0});
}
const profile = (cat: Brain) => tuning.walkers[cat.id as keyof typeof tuning.walkers];
const outdoor = (cat: Brain) => roster.cats.some(c => c.id===cat.id && c.harness==='onceBonded') &&
  profile(cat) && cat.traits.boldness >= tuning.minBoldness;
const needsBreak = (cat: Brain) => cat.wantsSpace || cat.stress >= tuning.maxStress || cat.meter >= tuning.maxMeter;
const distance = (a:Waypoint,b:Waypoint) => Math.hypot(a.x-b.x,a.z-b.z);
const yaw = (a:Waypoint,b:Waypoint) => Math.atan2(b.x-a.x,b.z-a.z);
const alert = ['cat.layer.ears_forward','cat.layer.tail_flick'];
const warm = ['cat.layer.purr_breath','cat.layer.tail_up'];
const pose = (name:string,seconds?:number,layers=alert):Step => ({kind:'clip',clip:'cat.'+name,seconds,layers});
const face = (yaw:number):Step => ({kind:'face',yaw});

export function harnessAvailability(cat: Brain) {
  if (!outdoor(cat)) return 'indoor';
  if (cat.affinity < tuning.minAffinityRatio * cat.cap) return 'bond';
  if (needsBreak(cat)) return 'needs';
  if (cat.invitation || cat.mover.passing || !cat.willing('harness')) return 'busy';
  return 'ready';
}

/** An invitation competes with care needs. All subsequent actions still run
 * through Brain's step interpreter and the resident's original mixer. The
 * patron can offer company or leave, never set a destination or move a paw. */
export class HarnessWalk {
  readonly brain: Brain;
  readonly player: Waypoint;
  readonly study: boolean;
  readonly discoveries: string[] = [];
  discovery = '';
  discoveryId: Discovery|'' = '';
  phase: WalkPhase = 'invitation';
  dusk=false; rain=false; crouch=false; tension=0;
  #age=0; #time=0; #invited=0; #comfort=0;
  #pending: Spot|null=null;
  #last = new Map<Discovery,number>();
  #gait=false; #started=false; #paid=false;
  #indoor: readonly Brain[] = [];
  #fit = {...tuning.fitting};
  constructor(cat:Brain, player:Waypoint, study=false) {
    this.brain=cat; this.player=player; this.study=study;
    if (cat.walk || !outdoor(cat) || (!study && harnessAvailability(cat)!=='ready')) {
      this.phase='declined'; return;
    }
    if (study) {
      cat.engaged=false; cat.interrupt([]);
      cat.meter=cat.stress=0;
      cat.needs.energy=cat.needs.hunger=cat.needs.litter=cat.needs.thirst=.15;
      this.#place({x:this.#fit.x,z:this.#fit.z-.6},0);
    }
    cat.walk=this;
  }
  get waitingPaid() { return this.#paid && this.phase==='ready'; }
  get outside() { return this.phase==='exploring' || this.phase==='returning'; }
  get progress() {
    return this.phase==='fitting' ? Math.min(1,this.#age/tuning.fitSeconds) :
      this.phase==='invitation'||this.phase==='declined' ? 0 : 1;
  }
  get seconds() { return this.#time; }
  utility() {
    const cat=this.brain;
    return .38+.46*cat.affinity/cat.cap+.34*cat.traits.boldness+.17*profile(cat).curiosity-cat.stress;
  }
  #place(p:Waypoint,angle:number) {
    const m=this.brain.mover;
    m.stop(); m.place(p.x,p.z,0); m.yaw=angle; m.begin();
  }
  #phase(phase:WalkPhase,plan:Step[]) {
    this.#age=0; this.phase=phase;
    this.brain.interrupt(plan,'harness');
  }
  #free(p:Waypoint) {
    const m=this.brain.mover;
    return m.canPass(p,p) && this.#indoor.every(c=>c===this.brain ||
      (distance(c.mover,p)>m.gap(c.mover)+.06 && !c.reserves(p,m.radius)));
  }
  #finish(phase:'complete'|'declined') {
    const cat=this.brain;
    if (cat.walk!==this) return;
    if (this.outside) {
      // The café kept running. Recheck clear landing space at the door.
      const p={...tuning.entrance};
      // The patron resumes 40 cm in front of the door. Leave them room,
      // so a companion arriving alongside never triggers the startle reflex.
      search: for (let row=0;row<3;row++) for (const offset of [.72,-.72,1.32,-1.32,1.92,-1.92,2.52,-2.52]) {
        p.x=tuning.entrance.x+offset; p.z=tuning.entrance.z-.6*row;
        if (this.#free(p)) break search;
      }
      this.#place(p,Math.PI);
    }
    cat.walk=null; cat.interrupt([],'explore'); this.phase=phase;
  }
  cancel() { this.#finish(this.outside?'complete':'declined'); }
  enter() {
    if (this.phase!=='ready' || this.brain.walk!==this) return false;
    this.#place(tuning.outside,Math.PI);
    this.#phase('exploring',[pose('perk.harness_sniff',tuning.sniffSeconds)]);
    return true;
  }
  /** Only used for a validated, paid save. A reload may find a fresh brain
   * below today's invitation threshold. It never incurs another invitation. */
  reservePaid(discoveries:readonly string[]) {
    const cat=this.brain;
    if (!outdoor(cat) || (cat.walk && cat.walk!==this) || this.#paid || this.outside) return false;
    cat.walk=this; cat.engaged=false; this.#paid=true;
    this.#phase('ready',[]);
    for (const note of Object.values(notes)) if (discoveries.includes(note)) this.discoveries.push(note);
    return true;
  }
  restore(discoveries:readonly string[]) {
    return this.reservePaid(discoveries) && this.enter();
  }
  headBack() {
    if (this.phase!=='exploring') return;
    this.#gait=false;
    const path=this.#route(spots[0]!);
    this.#phase('returning',path.length?path:[face(yaw(this.brain.mover,this.player)),pose('rest.sit_idle')]);
  }
  invite() { if (this.phase==='exploring') this.#invited=tuning.attentionSeconds; }
  reassure() { if (this.phase==='exploring') this.#comfort=tuning.attentionSeconds; }

  #approach(world: World) {
    const cat=this.brain, m=cat.mover;
    this.#started=true;
    const care=Math.max(cat.score('rest',world),cat.score('eat',world),cat.score('drink',world),cat.score('litter',world));
    if (!this.study && cat.score('harness',world)+cat.rng.range(-.18,.18)<care) return this.#finish('declined');
    for (const dx of [0,.65,-.65,1.3,-1.3]) {
      this.#fit.x=tuning.fitting.x+dx;
      if (this.#free(this.#fit)) break;
    }
    const plan: Step[]=[];
    if (distance(m,this.#fit)>.04) plan.push({kind:'go',to:this.#fit,gait:'walk',layers:alert});
    plan.push(face(0),pose('perk.harness_sniff',tuning.sniffSeconds));
    if (!this.study && cat.rng.next()>cat.traits.boldness) plan.push(pose('perk.harness_freeze'));
    cat.interrupt(plan,'harness');
  }
  step(dt:number,world:World) {
    const cat=this.brain, m=cat.mover;
    this.#age+=dt; this.#time+=dt;
    this.#indoor=world.cats;
    if ((this.outside ? !this.#gait : !this.study) && needsBreak(cat)) {
      if (!this.outside) return this.#finish('declined');
      if (this.phase==='exploring') this.headBack();
    }
    switch(this.phase) {
      case 'invitation': {
        if (!this.#started) return this.#approach(world);
        if (this.#age>tuning.approachLimit) return this.#finish('declined');
        if (!cat.planDone) return;
        if (distance(m,this.#fit)>.12 || (!this.study && cat.rng.next()>cat.score('harness',world))) return this.#finish('declined');
        this.#phase('fitting',[]);
        return;
      }
      case 'fitting':
        if (this.#age>=tuning.fitSeconds) this.#phase('departure',[
          {kind:'go',to:tuning.entrance,gait:'walk',speed:.405*cat.scale,clip:'cat.perk.harness_low_walk',layers:alert},
          face(0),
        ]);
        return;
      case 'departure':
        if (this.#age>tuning.departureLimit) return this.#finish('declined');
        if (cat.planDone) {
          if (distance(m,tuning.entrance)>.18 && !this.study) return this.#finish('declined');
          this.#phase('ready',[]);
        }
        return;
      case 'exploring':
      case 'returning': {
        if (this.phase==='returning' && this.#age>=tuning.returnSeconds) return this.#finish('complete');
        this.#comfort=Math.max(0,this.#comfort-dt);
        this.#invited=Math.max(0,this.#invited-dt);
        // Stop choosing outward steps as slack runs out. No constraint ever
        // translates the cat or adds an impulse. A resting cat stays put.
        if (cat.action==='cat.social.head_rub' && distance(m,this.player)>.8) {
          cat.interrupt([pose('rest.sit_idle',tuning.pauseSeconds)],'harness');
        }
        const target=m.target;
        if (!this.#gait && target && (this.tension>=.9 || distance(m,this.player)>=tuning.maxLength-.04)
            && distance(target,this.player)>distance(m,this.player)) {
          this.#pending=null;
          cat.interrupt([pose('perk.harness_freeze',tuning.pauseSeconds/2)],'harness');
        }
        if (cat.planDone && this.phase==='exploring') this.#explore(world);
      }
    }
  }

  #route(to:Waypoint): Step[] {
    const cat=this.brain, plan:Step[]=[];
    let start:Waypoint=cat.mover;
    const path=streetRoute(start,to);
    // Leave room for the patron's feet on a direct crossing.
    if (path.length===1 && !this.#gait) {
      const player=this.player, heading=yaw(start,to), dx=Math.sin(heading), dz=Math.cos(heading);
      const along=(player.x-start.x)*dx+(player.z-start.z)*dz;
      const across=(player.x-start.x)*dz-(player.z-start.z)*dx;
      if (along>0 && along<distance(start,to) && Math.abs(across)<.42) {
        const side=across>0?-.57:.57;
        const via={x:player.x+dz*side,z:player.z-dx*side};
        if (streetRoute(start,via).length===1 && streetRoute(via,to).length===1) path.unshift(via);
      }
    }
    for (const point of path) {
      if (distance(start,point)>.02) plan.push(face(yaw(start,point)),{
        kind:'go',to:point,gait:'walk',direct:true,speed:profile(cat).pace,layers:alert,
      });
      start=point;
    }
    return plan;
  }
  #discover(spot:Spot) {
    const plan=this.#route(spot);
    if (!plan.length && distance(this.brain.mover,spot)>.05) return false;
    this.#pending=spot;
    const key=spot.kind;
    plan.push(face(spot.yaw));
    if (key==='bench') plan.push(pose('rest.sit_down'),pose('rest.sit_idle',tuning.discoverySeconds,warm));
    else if (key==='lamp'||key==='window') plan.push(pose('rest.sit_idle',tuning.discoverySeconds));
    else {
      plan.push(pose('perk.harness_sniff',tuning.discoverySeconds));
      if (key==='leaf') plan.push(pose('play.bat_left'));
    }
    this.brain.interrupt(plan,'harness');
    return true;
  }
  #remember(spot:Spot) {
    this.#pending=null;
    if (distance(this.brain.mover,spot)>.08) return;
    this.#last.set(spot.kind,this.#time);
    this.discoveryId=spot.kind; this.discovery=notes[spot.kind];
    if (this.discoveries.includes(this.discovery)) return;
    const cat=this.brain, left=tuning.maxBond-this.discoveries.length*tuning.bondPerDiscovery;
    cat.affinity=Math.min(cat.cap,cat.affinity+Math.max(0,Math.min(left,tuning.bondPerDiscovery)));
    this.discoveries.push(this.discovery);
  }
  #explore(world:World) {
    const cat=this.brain, m=cat.mover, player=this.player, r=cat.rng, traits=profile(cat);
    if (this.#gait) return cat.interrupt(this.#route({x:m.x>0?-6:6,z:-5.92}),'harness');
    if (this.#pending) this.#remember(this.#pending);
    const d=distance(m,player), tension=Math.max(this.tension,d/tuning.softLength-1);
    const curiosity=cat.score('harness',world)*traits.curiosity;
    const company=cat.score('seekPlayer',world)+.5*Number(this.#invited>0)+.45*Number(this.#comfort>0)+.22*Number(this.crouch)+tension;
    const rest=cat.score('rest',world)+.18*Number(this.rain)+(1-traits.curiosity)*.45;
    let top=Math.max(rest,company,curiosity*r.range(.42,1)), chosen:Spot|undefined;
    for (const spot of spots) {
      if (spot.kind==='lamp' && !this.dusk || distance(player,spot)>tuning.softLength ||
          this.#time-(this.#last.get(spot.kind)??-Infinity)<tuning.revisitSeconds) continue;
      const score=curiosity*(traits.likes.includes(spot.kind)?1.6:1)*r.range(.6,1.4)-.11*distance(m,spot);
      if (score>top) { chosen=spot; top=score; }
    }
    if (chosen && this.#discover(chosen)) return;
    if (company>=top || d>tuning.softLength || tension>.72) {
      const angle=yaw(player,m);
      const close={x:player.x+.58*Math.sin(angle),z:player.z+.58*Math.cos(angle)};
      const plan=d>.69?this.#route(close):[];
      if (plan.length || d<=.69) {
        plan.push(face(yaw(plan.length?close:m,player)));
        if (this.#comfort>0 || this.#invited>0 || this.crouch) plan.push({
          kind:'clip',clip:'cat.social.head_rub',layers:warm,pulse:['cat.social.slow_blink'],satisfy:{social:.1},
        });
        plan.push(pose('rest.sit_idle',tuning.pauseSeconds,warm));
        this.#invited=this.#comfort=0;
        return cat.interrupt(plan,'harness');
      }
    }
    if (rest>=top && r.next()>.32) {
      const flop=r.next()>cat.traits.boldness;
      return cat.interrupt([pose(flop?'perk.harness_flop':'rest.sit_down'),
        {kind:'clip',clip:flop?'cat.rest.lie_side':'cat.rest.sit_idle',seconds:tuning.pauseSeconds,satisfy:{energy:.01},layers:warm},
        pose('rest.wake_stretch')],'harness');
    }
    for (let i=0;i<8;i++) {
      const angle=m.yaw+r.range(-1,1)*(i<3?1.1:Math.PI), reach=r.range(.75,tuning.softLength);
      const to={x:player.x+Math.sin(angle)*reach,z:player.z+Math.cos(angle)*reach};
      if (!streetWalkable(to.x,to.z,.28) || distance(m,to)<.45) continue;
      const plan=this.#route(to);
      if (!plan.length) continue;
      plan.push(pose('perk.harness_sniff',tuning.sniffSeconds));
      return cat.interrupt(plan,'harness');
    }
    cat.interrupt([pose('perk.harness_freeze')],'harness');
  }
  studyGait(active=true) {
    if (!this.study || this.phase!=='exploring') return;
    this.#pending=null; this.#gait=active;
    if (active) this.#place({x:-6,z:-5.92},Math.PI/2);
    this.brain.interrupt([],'harness');
  }
  studyEncounter(kind:Discovery) {
    if (!this.study || this.phase!=='exploring') return;
    const spot=spots.find(p=>p.kind===kind && streetWalkable(p.x,p.z,.25) &&
      streetWalkable(p.x-1.2*Math.sin(p.yaw),p.z-1.2*Math.cos(p.yaw)));
    if (!spot) return;
    this.#gait=false;
    this.#place(spot,spot.yaw);
    this.#discover(spot);
    return {x:spot.x-1.2*Math.sin(spot.yaw),z:spot.z-1.2*Math.cos(spot.yaw)};
  }
}
