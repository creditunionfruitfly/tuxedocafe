import rules from '../../data/maven-shift.json' with { type:'json' };
import layout from '../../data/cafe-layout.json' with { type:'json' };
import prices from '../../data/economy.json' with { type:'json' };
import interaction from '../../data/interaction.json' with { type:'json' };
import { jobs, type Job, type Ledger } from '../economy/cafe.ts';
import { createRng, type Rng } from '../core/rng.ts';
import { wrap } from '../cats/mover.ts';
import { behavior } from '../cats/locations.ts';
import type { Brain } from '../cats/brain.ts';
import type { Waypoint } from '../scenes/navigation.ts';
import { distance, heading, misses, staffFloor, staffRoute, travelTime } from './aisle.ts';
import { Cuddle } from './cuddle.ts';

const counter=['idle','look','apron','hair','lean','coffee','latte','cup','polish','rinse','supplies','wipe'] as const;
export type MavenAction = typeof counter[number] | Job | 'rake' | 'walk' | 'turn' | 'yield' | 'talk' |
  'crouch' | 'offer' | 'rise' | 'cradle' | 'lower' | 'release';
type Contact=Waypoint & {y:number};
interface Stop extends Waypoint { yaw:number; target:Contact|null; action:MavenAction }
interface Assignment { job:Job; cycle:number; tray:number; stop:Stop; path:Waypoint[]; eta:number }

function station(job:Job,tray:number):Stop {
  if (job==='litter') {
    const p=behavior.litter[tray]!;
    return {...p.from,yaw:p.yaw,target:{x:p.x-.2,y:.11,z:p.z},action:job};
  }
  const p=behavior.spots[job];
  // Work from the back of the mat, keeping the residents’ feeding lane open.
  return {x:p.x,z:-1.24,yaw:0,target:{x:p.x,y:.14,z:-.7},action:job};
}
function worktop(action:typeof counter[number]):Stop {
  const x=action==='coffee'?rules.espressoX:action==='rinse'?layout.tap.x:rules.home.x;
  const target=action==='rinse'?layout.tap:{x,y:layout.counter.height+.01,z:rules.home.z+.45};
  return {x,z:rules.home.z,yaw:0,action,target};
}
const tables=layout.tables.map(({x,z}):Stop=>({
  x,z:z+.98,yaw:Math.PI,action:'wipe',target:{x,y:layout.tableHeight,z:z+.49},
}));

/** Ledger observer. The economy is the only clock and the only owner of completion or rewards. */
export class MavenShift {
  readonly ledger:Ledger;
  readonly cats:readonly Brain[];
  readonly radius=rules.radius;
  x=rules.home.x; z=rules.home.z; yaw=0; speed=0;
  previousX=this.x; previousZ=this.z; previousYaw=this.yaw;
  action:MavenAction='idle';
  actionSeconds=0;
  target:Contact|null=null;
  player:Waypoint|null=null;
  readonly #rng:Rng;
  readonly #hug=new Cuddle(this);
  #trip=0; #pause=0; #probe=0; #stuck=0; #retry=0;
  #path:Waypoint[]=[];
  #stop:Stop|null=null;
  #candidate:Assignment|null=null;
  #job:Assignment|null=null;
  #working=false;
  #walking=false;
  #visiting=false;
  #talking=false;
  #away=false;
  #forecast={x:0,z:0};
  #next={x:0,z:0};
  #lead={x:0,z:0};

  constructor(ledger:Ledger,cats:readonly Brain[],rng=createRng('maven:shift')) {
    this.ledger=ledger; this.cats=cats; this.#rng=rng;
    this.#schedule();
    for (const cat of this.cats) {
      cat.staff=this.#hug;
      cat.mover.staffPassage=this.#catPassage;
    }
  }
  dispose():void {
    for (const cat of this.cats) if (cat.staff===this.#hug) {
      cat.staff=null; cat.mover.staffPassage=undefined;
    }
  }
  get cuddle(){return this.#hug.cat;}
  get landing(){return this.#hug.landing;}
  get lift(){return this.#hug.lift;}
  get assignment(){return this.#job?.job ?? null;}
  get available(){return !this.#talking && !this.#job && !this.#working && !this.cuddle;}
  beginTalk(player:Waypoint):boolean {
    const dx=Math.max(0,Math.abs(this.x-player.x)-.23),dz=Math.max(0,Math.abs(this.z-player.z)-.17);
    if (!this.available || Math.hypot(dx,dz)>interaction.reachMeters) return false;
    this.player=player; this.#talking=true; this.#hug.open=false;
    this.#cancel(); this.#act('talk');
    return true;
  }
  endTalk():void {
    if (!this.#talking) return;
    this.#talking=false; this.#pause=rules.counterMin; this.#act('idle');
  }
  passage=(a:Waypoint,b:Waypoint)=>misses(a.x,a.z,b.x,b.z,this,this.radius+.23) && this.#hug.permits(a,b.x,b.z,.23);
  #catPassage=(a:Waypoint,x:number,z:number,r:number)=>{
    if (!misses(a.x,a.z,x,z,this,this.radius+r) || !this.#hug.permits(a,x,z,r)) return false;
    // Prevent a new crossing in the next stride. Cats already there can retreat.
    if (this.speed>0 && !misses(a.x,a.z,x,z,this.#lead,this.radius+r)) return false;
    // Reserve the prop once en route. A visitor already there can leave freely.
    const prop=this.#job?.stop.target ?? (this.#working?this.target:null);
    return !prop || misses(a.x,a.z,x,z,prop,r+.34);
  };

  #clear=(a:Waypoint,b:Waypoint,anticipate=false):boolean=>{
    if (this.player && !misses(a.x,a.z,b.x,b.z,this.player,this.radius+.23)) return false;
    for (const cat of this.cats) {
      if(cat.walk?.outside)continue;
      const m=cat.mover,gap=this.radius+m.radius;
      if (!misses(a.x,a.z,b.x,b.z,m,gap) || cat.reserves(b,this.radius)) return false;
      if (anticipate && m.speed>0) {
        this.#forecast.x=m.x+Math.sin(m.yaw)*rules.anticipation*m.speed;
        this.#forecast.z=m.z+Math.cos(m.yaw)*rules.anticipation*m.speed;
        if (!misses(a.x,a.z,b.x,b.z,this.#forecast,gap+.04)) return false;
      }
    }
    return true;
  };
  #occupied(job:Job,tray:number):boolean {
    if (job==='water' && this.#away) return true;
    if (job==='litter') {
      const p=behavior.litter[tray]!;
      return this.cats.some(c=>!c.walk?.outside&&(c.tray===tray ||
        (Math.abs(c.mover.x-p.x)<.52 && Math.abs(c.mover.z-p.z)<.35)));
    }
    return this.cats.some(c=>!c.walk?.outside&&distance(c.mover,behavior.spots[job])<c.mover.radius+.1);
  }
  #act(action:MavenAction):void {
    if (this.action!==action) {this.action=action; this.actionSeconds=0;}
  }
  #schedule(){this.#trip=this.#rng.range(rules.tripMin,rules.tripMax);}
  #cancel():void {
    this.#walking=this.#visiting=false;
    this.#job=this.#candidate=this.#stop=this.target=null;
    this.#probe=this.#pause=this.#stuck=this.#retry=this.speed=0;
  }
  #remaining=(job:Job)=>prices.chores[job].staffAfterSeconds-this.ledger.stations[job].age;
  #current(a:Assignment):boolean {
    return this.ledger.stations[a.job].cycle===a.cycle && (a.job!=='litter' || this.ledger.tray===a.tray);
  }

  /** Call once from the existing automatic completion callback, after the ledger advanced. */
  complete(job:Job):boolean {
    const a=this.#job;
    if (!a || a.job!==job) return false;
    const here=!this.#walking && this.ledger.stations[job].cycle===a.cycle+1 &&
      (job!=='litter' || this.ledger.tray===1-a.tray) && !this.#occupied(job,a.tray);
    this.#cancel();
    if (!here) return false;
    this.#schedule(); this.#working=true; this.#pause=rules.service[job];
    this.#act(job); this.target=a.stop.target;
    return true;
  }
  #go(stop:Stop,path=staffRoute(this,stop,this.#clear)):boolean {
    if (!path.length) return false;
    this.#stop=stop; this.#path=path; this.#walking=true;
    this.#stuck=this.#pause=this.#retry=0;
    this.target=null;
    return true;
  }

  #unobstructed(path:readonly Waypoint[]):boolean {
    for (let i=0;i<path.length;i++) {
      if (!this.#clear(path[i-1]??this,path[i]!)) return false;
    }
    return true;
  }
  // Keep a safe route while stationary. Only reprice it if traffic blocks
  // the route or a more urgent deadline becomes achievable.
  #dispatch(dt:number):boolean {
    let a=this.#candidate;
    this.#probe-=dt;
    if (a && !this.#current(a)) { this.#candidate=a=null; this.#probe=0; }
    if (this.#probe<=0 || (a && this.#remaining(a.job)<=a.eta+rules.prepare)) {
      this.#probe=rules.recheck;
      const tray=this.ledger.tray,previous=a;
      this.#candidate=a=null;
      for (const job of [...jobs].sort((a,b)=>this.#remaining(a)-this.#remaining(b))) {
        const left=this.#remaining(job);
        if (left>rules.planAhead || this.#occupied(job,tray)) continue;
        if (previous?.job===job && this.#unobstructed(previous.path)) {
          this.#candidate=a=previous;
          break;
        }
        const stop=station(job,tray);
        if (distance(this,stop)>left*rules.speed) continue;
        const path=staffRoute(this,stop,this.#clear);
        if (!path.length) continue;
        const eta=travelTime(this,this.yaw,path,stop.yaw);
        if (eta>left+1e-8) continue;
        this.#candidate=a={job,stop,path,eta,tray,cycle:this.ledger.stations[job].cycle};
        break;
      }
    }
    if (!a) return false;
    if (this.#remaining(a.job)>a.eta+rules.prepare) {
      this.#act(this.z<rules.aisle.maxZ?'lean':'look');
      return true;
    }
    this.#candidate=null; this.#job=a;
    this.#go(a.stop,a.path); this.#schedule();
    return true;
  }

  turn(angle:number,dt:number):boolean {
    const delta=wrap(angle-this.yaw);
    if (Math.abs(delta)<1e-7) return true;
    this.yaw=wrap(this.yaw+Math.sign(delta)*Math.min(rules.turnRate*dt,Math.abs(delta)));
    if (!this.#talking) this.#act('turn');
    return false;
  }
  #advance(dt:number):void {
    const stop=this.#stop!,p=this.#path[0];
    if (!p) {
      if (!this.turn(stop.yaw,dt)) return;
      this.#walking=false;
      if (this.#job) { this.#act('idle'); return; }
      this.target=stop.target;
      this.#act(stop.action);
      this.#pause=this.#visiting?rules.visit:this.#rng.range(rules.counterMin,rules.counterMax);
      return;
    }
    const d=distance(this,p);
    if (d<1e-7) { this.#path.shift(); return; }
    if (!this.turn(heading(this,p),dt)) return;
    const dx=(p.x-this.x)/d,dz=(p.z-this.z)/d,lead=Math.min(d,rules.speed*rules.anticipation);
    this.#lead.x=this.x+dx*lead; this.#lead.z=this.z+dz*lead;
    const slow=!this.#clear(this,this.#lead,true);
    const length=Math.min(d,rules.speed*dt*(slow?rules.slowFraction:1));
    this.#next.x=this.x+dx*length; this.#next.z=this.z+dz*length;
    if (!staffFloor(this.#next.x,this.#next.z) || !this.#clear(this,this.#next,slow)) {
      this.#act('yield'); this.#stuck+=dt;
      if (this.#stuck>=rules.giveUp) { this.#cancel(); this.#pause=rules.yieldSeconds; return; }
      if (this.#stuck>=this.#retry+rules.yieldSeconds) {
        this.#retry=this.#stuck;
        const path=staffRoute(this,stop,this.#clear);
        if (path.length) this.#path=path;
      }
      return;
    }
    this.#stuck=this.#retry=0;
    this.#act('walk'); this.speed=length/dt;
    this.x=this.#next.x; this.z=this.#next.z;
    if (length>=d-1e-7) { this.x=p.x; this.z=p.z; this.#path.shift(); }
  }

  step(dt:number,player:Waypoint|null,waterAway=false):void {
    this.#away=waterAway;
    if (waterAway && (this.#job?.job==='water' || this.#candidate?.job==='water')) this.#cancel();
    this.player=player; this.previousX=this.x; this.previousZ=this.z; this.previousYaw=this.yaw;
    this.actionSeconds+=dt; this.#trip-=dt; this.#pause-=dt; this.speed=0;
    this.#hug.step(dt);
    if (this.cuddle) {
      this.#act(this.#hug.phase); this.actionSeconds=this.#hug.seconds; this.target=this.#hug.target;
      this.#visiting=false; this.#pause=0; this.#candidate=null;
      return;
    }
    if (this.#talking) {
      if (player) this.turn(heading(this,player),dt);
      this.#act('talk'); return;
    }
    if (this.#working) {
      if (this.#pause>0) return;
      if (this.action==='litter') { this.#act('rake'); this.#pause=rules.service.rake; return; }
      this.#working=false; this.target=null;
    }
    if (this.#job && !this.#current(this.#job)) this.#cancel();
    if (this.#walking) { this.#advance(dt); return; }
    if (this.#job) return;
    const urgent=jobs.some(job=>this.#remaining(job)<=rules.planAhead);
    if (urgent && this.#dispatch(dt)) return;
    if (this.#visiting) this.#hug.open=!urgent;
    if (this.#pause>0) return;
    this.#visiting=this.#hug.open=false;
    if (!urgent && this.#trip<=0) {
      this.#schedule();
      const near=[...tables].sort((a,b)=>distance(this,a)-distance(this,b));
      if (this.#rng.next()<.3) near.reverse();
      for (const table of near) if (this.#go(table)) { this.#visiting=true; return; }
    }
    const stop=worktop(urgent || this.z>rules.home.z+.2?'idle':this.#rng.pick(counter));
    if (distance(this,stop)>.01 || Math.abs(this.yaw)>.01) {
      if (this.#go(stop)) return;
      this.#act('yield'); this.#pause=rules.yieldSeconds; return;
    }
    this.#act(stop.action); this.target=stop.target;
    this.#pause=this.#rng.range(rules.counterMin,rules.counterMax);
  }
}
