import { Vector3, type Object3D, type Ray, type Scene } from 'three';
import { behavior } from '../cats/locations.ts';
import type { Cast } from '../cats/resident.ts';
import type { Invitation, Toy } from '../cats/perk.ts';
import { reachable, type Waypoint } from '../scenes/navigation.ts';
import { PlayProps } from './play-props.ts';

type Memory = {bonds:Record<string,number>; immune:string[]; activeNip?:string[]};
type Lap = Waypoint & {y:number};
const tuning=behavior.perk;

/** Real-time input only moves props. The invitation is evaluated by each cat's utility scorer. */
export class Play {
  readonly #cast:Cast;
  readonly #memory:Memory;
  readonly #props:PlayProps;
  readonly #point=new Vector3();
  readonly #bell=new Vector3();
  readonly #velocity=new Vector3();
  readonly #delta=new Vector3();
  #offer:Invitation|null=null;
  #seconds=0;
  #jingle=0;
  #tasted=0;
  #caught=false;
  #landing=false;
  onCue?:(cue:'nip'|'bell'|'catch')=>void;
  constructor(scene:Scene, cast:Cast, memory:Memory={bonds:{},immune:[]}, hand?:Object3D) {
    this.#cast=cast;
    this.#props=new PlayProps(scene,hand);
    this.#memory=memory;
    for (const {brain} of cast.residents) {
      const bond=memory.bonds[brain.id];
      if (bond!==undefined && Number.isFinite(bond)) brain.affinity=Math.max(0,Math.min(bond,brain.cap));
      memory.bonds[brain.id]=brain.affinity;
    }
  }
  get activeTool():boolean {
    return !this.finishing && (this.#offer?.kind==='laser' || this.#offer?.kind==='feather');
  }
  get finishing():boolean {return !!this.#offer?.ending;}
  eligible(kind:Toy):boolean {
    return !this.#offer && this.#cast.residents.some(({brain})=>
      brain.willing(kind) && (kind!=='catnip' || !this.#memory.immune.includes(brain.id)));
  }
  refill(station:'food'|'water'):void {
    for (const {brain} of this.#cast.residents) {
      brain.watchRefill(station);
      this.#memory.bonds[brain.id]=brain.affinity;
    }
  }
  litter(index:0|1,dirty:boolean):void {
    for (const {brain} of this.#cast.residents) if(!brain.walk?.outside)brain.dirty[index]=dirty;
  }
  occupied(index:0|1):boolean {
    const box=behavior.litter[index]!;
    return this.#cast.residents.some(({brain})=>brain.tray===index ||
      (Math.abs(brain.mover.x-box.x)<.52 && Math.abs(brain.mover.z-box.z)<.35));
  }
  place(ray:Ray):Waypoint|null {
    if (ray.direction.y>=0) return null;
    const p=ray.at(-ray.origin.y/ray.direction.y,this.#point);
    if (!reachable(p.x,p.z)) return null;
    for (const {brain:{mover:m}} of this.#cast.residents) if (Math.hypot(m.x-p.x,m.z-p.z)<m.radius+.12) return null;
    return {x:p.x,z:p.z};
  }
  #invite(kind:Invitation['kind'],point:Waypoint,ending=false):Invitation {
    return {kind,x:point.x,y:0,z:point.z,ending,immune:this.#memory.immune,tasted:this.#memory.activeNip??[]};
  }
  start(kind:Toy,remainingSeconds:number,placement?:Waypoint):void {
    if (this.#offer) return;
    const p=placement && reachable(placement.x,placement.z)?placement:{x:0,z:0};
    this.#offer=this.#invite(kind,p);
    this.#seconds=remainingSeconds; this.#caught=false; this.#jingle=0;
    this.#tasted=this.#offer.tasted.length;
    this.#velocity.set(0,0,0);
    this.#landing=true;
    if (kind==='catnip') {
      const bag=this.#props.bag;
      bag.position.set(p.x,.001,p.z); bag.visible=true;
    }
  }
  stop():void {
    const offer=this.#offer;
    if (!offer || offer.ending) return;
    this.#props.hide();
    if (offer.kind==='laser' || offer.kind==='feather') {
      // Cancellation, too, leaves physical prey at the last playable floor position.
      this.#offer=this.#invite(offer.kind,offer,true);
      this.#seconds=tuning.catchSeconds;
      const toy=offer.kind==='laser'?this.#props.mouse:this.#props.tuft;
      toy.position.set(offer.x,offer.kind==='laser'?.034:.165,offer.z); toy.visible=true;
      if (offer.kind==='laser') {
        this.#props.dot.position.set(offer.x,.067,offer.z);
        this.#props.dot.visible=true;
      }
      return;
    }
    if (offer.kind==='catnip') {
      for (const id of offer.tasted) if (!this.#memory.immune.includes(id)) this.#memory.immune.push(id);
      offer.tasted.length=0;
    }
    this.#offer=null;
  }
  /** Check the whole segment to the floor against head height, including raised perches. */
  #safe(origin:Vector3,x:number,z:number):boolean {
    for (const {brain:{mover:m,scale}} of this.#cast.residents) {
      const headY=m.y+.27*scale;
      if (headY>origin.y+.14) continue;
      const fraction=Math.max(0,1-headY/Math.max(.05,origin.y));
      const dx=origin.x+(x-origin.x)*fraction-m.x-Math.sin(m.yaw)*.23*scale;
      const dz=origin.z+(z-origin.z)*fraction-m.z-Math.cos(m.yaw)*.23*scale;
      if (dx*dx+dz*dz<.04*scale*scale || (x-m.x)**2+(z-m.z)**2<.05*scale*scale) return false;
    }
    return true;
  }
  #aim(offer:Invitation,ray:Ray,dt:number):void {
    const feather=offer.kind==='feather',d=ray.direction,o=ray.origin;
    const h=Math.max(.001,Math.hypot(d.x,d.z));
    const length=Math.min(feather?2.2:6.5,d.y<-.01?-o.y*h/d.y:3.5);
    const point=this.#point;
    let found=false;
    for (let i=0;i<=16;i++) {
      const r=Math.max(.12,length-i*.24);
      point.set(o.x+d.x*r/h,.01,o.z+d.z*r/h);
      if ((feather || this.#safe(o,point.x,point.z)) && reachable(point.x,point.z)) {found=true;break;}
      if (r<=.12) break;
    }
    const props=this.#props;
    if (!found) {
      props.dot.visible=false;
      if (!feather || this.#landing) return;
      point.set(offer.x,.01,offer.z);
    }
    if (feather) {
      point.y=.19+.46*Math.max(0,Math.min(1,1+d.y*1.5));
      if (this.#landing) this.#bell.copy(point);
      const bell=this.#bell;
      this.#velocity.addScaledVector(this.#delta.subVectors(point,bell),75*dt).multiplyScalar(Math.exp(-9*dt));
      bell.addScaledVector(this.#velocity,dt);
      if (!reachable(bell.x,bell.z)) {bell.copy(point);this.#velocity.set(0,0,0);}
      bell.y=Math.max(.17,bell.y);
      if ((this.#jingle-=dt)<=0 && this.#velocity.lengthSq()>.7) {this.#jingle=tuning.bellSeconds;this.onCue?.('bell');}
      props.tuft.position.copy(bell); props.tuft.visible=true;
      props.tuft.rotation.z=Math.max(-.85,Math.min(.85,-this.#velocity.x*.32));
      props.tuft.rotation.x=Math.max(-.65,Math.min(.65,this.#velocity.z*.25));
      props.aim(bell,true);
      props.cord(dt);
      point.copy(bell);
    } else {
      props.aim(point,false);
      props.dot.visible=true; props.dot.position.copy(point);
    }
    offer.x=point.x;offer.y=point.y;offer.z=point.z;this.#landing=false;
  }
  step(dt:number,ray:Ray,lap:Lap|null):void {
    const offer=this.#offer;
    if (offer?.ending) {
      this.#seconds-=dt;
      if (this.#seconds<tuning.catchSeconds-tuning.wiggleSeconds) this.#props.dot.visible=false;
      for (const {brain} of this.#cast.residents) {
        if (!this.#caught && (brain.action==='cat.perk.toy_catch' || brain.action==='cat.perk.feather_catch')) {
          this.onCue?.('catch');this.#caught=true;this.#seconds=1.2;
        }
      }
      if (this.#seconds<=0) {this.#props.hide();this.#offer=null;}
    } else if (offer && offer.kind!=='lap') {
      if (offer.kind==='catnip') {
        if (offer.tasted.length>this.#tasted) {this.#tasted=offer.tasted.length;this.onCue?.('nip');}
      } else this.#aim(offer,ray,dt);
      if ((this.#seconds-=dt)<=0) this.stop();
    } else if (lap) {
      if (!offer || offer.x!==lap.x || offer.z!==lap.z) this.#offer=this.#invite('lap',lap);
      this.#offer!.y=lap.y;
    } else this.#offer=null;
    for (const {brain} of this.#cast.residents) {
      this.#memory.bonds[brain.id]=brain.affinity;
      brain.invitation=this.#offer;
    }
  }
  dispose():void {this.#props.dispose();}
}
