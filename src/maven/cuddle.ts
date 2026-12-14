import rules from '../../data/maven-shift.json' with { type: 'json' };
import type { Brain, Step } from '../cats/brain.ts';
import { clear, reachable, type Waypoint } from '../scenes/navigation.ts';
import { distance, heading, misses } from './aisle.ts';
import { wrap } from '../cats/mover.ts';

const tune=rules.cuddle;
const ease=(t:number)=>t*t*(3-2*t);
type Phase='crouch'|'offer'|'rise'|'cradle'|'lower'|'release';
interface Host extends Waypoint {
  yaw:number;
  readonly cats:readonly Brain[];
  player:Waypoint|null;
  turn(angle:number,dt:number):boolean;
}

/** A resident asks to approach in its own rethink. The floor slot is reserved
 * until its feet are back down, including on an interrupted lift. */
export class Cuddle {
  readonly host:Host;
  open=false;
  cat:Brain|null=null;
  landing:Waypoint|null=null;
  phase:Phase='crouch';
  seconds=0;
  lift=0;
  readonly target={x:0,y:0,z:0};
  #angle=0;
  #elapsed=0;
  #stress=0;
  #start=0;
  #cooldown=0;
  constructor(host:Host){this.host=host;}

  score(cat:Brain):number {
    if (!this.open || this.cat || this.#cooldown>0 || !cat.available || cat.wantsSpace || cat.mover.passing ||
        cat.invitation || cat.stress>tune.maxStress || cat.dirty[0] || cat.dirty[1] || cat.meter>tune.maxMeter) return 0;
    const d=distance(cat.mover,this.host);
    if (d>tune.range) return 0;
    return (tune.curiosity+tune.socialWeight*cat.needs.social)*cat.traits.sociability+
      .2*cat.traits.boldness-.12*d/tune.range-cat.stress;
  }

  #safe(cat:Brain,p:Waypoint):boolean {
    const r=cat.mover.radius+.06;
    const {player,cats}=this.host;
    if (player && distance(p,player)<r+.23) return false;
    for (const other of cats) {
      if (other===cat || other.walk?.outside) continue;
      if (distance(p,other.mover)<r+other.mover.radius || other.reserves(p,r)) return false;
    }
    return true;
  }

  invite(cat:Brain):Step[] {
    if (!this.score(cat) || cat.rng.next()>cat.traits.sociability) return [];
    const host=this.host, angle=heading(host,cat.mover), reach=rules.radius+cat.mover.radius+.045;
    for (const bend of [0,.6,-.6,1.2,-1.2]) {
      const yaw=angle+bend;
      const p={x:host.x+Math.sin(yaw)*reach,z:host.z+Math.cos(yaw)*reach};
      if (!reachable(p.x,p.z) || !clear(host,p) || !this.#safe(cat,p)) continue;
      Object.assign(this.target,p,{y:.04*cat.scale});
      this.cat=cat; this.landing=p; this.#angle=yaw;
      this.phase='crouch'; this.lift=this.seconds=this.#elapsed=0;
      this.#stress=cat.stress;
      return [
        {kind:'go',to:p,gait:'walk',layers:['cat.layer.tail_up']},
        {kind:'face',yaw:yaw+Math.PI/2},
        {kind:'clip',clip:'cat.rest.loaf',seconds:1e9,pulse:['cat.social.slow_blink'],
          layers:['cat.layer.purr_breath'],satisfy:{social:.04}},
      ];
    }
    return [];
  }

  /** Keep everyone else out of both the reserved descent and the support volume. */
  permits(a:Waypoint,x:number,z:number,r:number):boolean {
    const cat=this.cat;
    return !cat || a===cat.mover || (misses(a.x,a.z,x,z,this.landing!,r+cat.mover.radius+.06) &&
      misses(a.x,a.z,x,z,this.target,r+cat.mover.radius));
  }

  #next(phase:Phase) { this.phase=phase; this.seconds=0; }
  step(dt:number):void {
    this.open=false;
    this.#cooldown-=dt;
    const cat=this.cat;
    if (!cat) return;
    this.seconds+=dt; this.#elapsed+=dt;
    const ready=this.host.turn(this.#angle,dt);
    const leave=cat.goal!=='cuddle' || cat.wantsSpace || cat.meter>tune.maxMeter ||
      cat.stress>this.#stress || cat.engaged || !this.#safe(cat,this.landing!);
    if (leave && this.phase!=='lower' && this.phase!=='release') {
      this.#start=this.lift;
      this.#next(this.lift>0?'lower':'release');
    }
    switch (this.phase) {
      case 'crouch':
        if (ready && this.seconds>=tune.crouch) this.#next('offer');
        break;
      case 'offer':
        if (this.#elapsed>tune.approach) this.#next('release');
        else if (this.seconds>=tune.offer && cat.action==='cat.rest.loaf' && cat.actionSeconds>tune.offer/2 &&
                 distance(cat.mover,this.landing!)<.012 && Math.abs(wrap(cat.mover.yaw-this.#angle-Math.PI/2))<.06) {
          const withdrawn=cat.rng.next()>.8+.2*cat.traits.sociability;
          this.#next(withdrawn?'release':'rise');
        }
        break;
      case 'rise':
        this.lift=ease(Math.min(1,this.seconds/tune.rise));
        if (this.lift===1) this.#next('cradle');
        break;
      case 'cradle':
        if (this.seconds>=tune.cradle) { this.#start=1; this.#next('lower'); }
        break;
      case 'lower':
        // A landing can become unsafe if the indoor patron position is restored.
        if (!this.#safe(cat,this.landing!)) { this.seconds-=dt; return; }
        this.lift=this.#start*(1-ease(Math.min(1,this.seconds/tune.lower)));
        if (this.lift===0) this.#next('release');
        break;
      case 'release':
        if (this.seconds>=tune.release) {
          if (cat.goal==='cuddle') { cat.interrupt([],'explore'); cat.socialBreak(); }
          this.cat=null; this.landing=null; this.#cooldown=tune.cooldown;
          return;
        }
    }
    const {x,z}=this.host,reach=distance(this.landing!,this.host)*(1-this.lift)+tune.inset*this.lift;
    this.target.x=x+Math.sin(this.#angle)*reach;
    this.target.z=z+Math.cos(this.#angle)*reach;
    this.target.y=tune.height*this.lift+.04*cat.scale;
  }

  /** Called after mover.begin(), so the resident interpolates the same step as the arms. */
  support(cat:Brain):void {
    if (cat!==this.cat || (!this.lift && cat.mover.y===0)) return;
    cat.mover.place(this.target.x,this.target.z,tune.height*this.lift);
  }
}
