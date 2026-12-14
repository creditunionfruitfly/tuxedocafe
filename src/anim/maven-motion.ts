import { Euler, Mesh, Object3D, Quaternion, Vector3 } from 'three';
import motion from '../../data/maven-motion.json' with { type:'json' };
import shift from '../../data/maven-shift.json' with { type:'json' };
import { createRng } from '../core/rng.ts';
import { TIER_CONFIG, type Tier } from '../core/tiers.ts';
import { MavenTools } from './maven-tools.ts';

interface Point {x:number;y:number;z:number}
export interface MavenPose {
  action:string;actionSeconds:number;speed:number;lift:number;target:Point|null;
  mood:string;gaze:Point|null;scale:number;
}
export const motionNames:readonly string[]=[...Object.keys(motion.tracks),...Object.keys(motion.cycles)];
const TAU=Math.PI*2, rad=Math.PI/180;
const clamp=(v:number,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=(x:number)=>{const t=clamp(x);return t*t*(3-2*t);};
const support=new Set(['rise','lower','cradle']);
const embrace=new Set([...support,'crouch','offer','release']);
const service=new Set(['water','food','litter','rake']);
const worktop=new Set(['wipe','coffee','rinse','latte','supplies','cup','polish','lean']);
const walk=new Set(['walk','start','stop','turn','pivot','sidestep']);
const expressions: Record<string,number[]> = motion.expressions;
const moods: Record<string,string>={laugh:'laughing',think:'thoughtful',smile:'cheerful',greet:'welcoming',listen:'listening',goodbye:'wink'};
const tracks: Record<string,number[][]> = motion.tracks;
const periods: Record<string,number> = motion.cycles;
const serviceSeconds: Record<string,number> = shift.service;
const origin=new Vector3(), identity=new Quaternion(), down=new Vector3(0,-1,0);
const waveAngles=new Euler(0,0,0,'XZY');
const temp=new Vector3(),u=new Vector3(),pole=new Vector3(),elbow=new Vector3(),q=new Quaternion();

/** The authored rig has identity bind rotations. Keep FK and IK in model space,
 * independent of world yaw, preview scale and the render interpolation. */
class Joint {
  readonly node:Object3D;
  readonly parent:Joint|undefined;
  readonly p=new Vector3(); readonly q=new Quaternion();
  readonly previous=new Quaternion();
  readonly rest:Vector3;
  constructor(node:Object3D,parent:Joint|undefined){
    this.node=node; this.parent=parent; this.rest=node.position.clone();
  }
  place(){
    this.p.copy(this.node.position).applyQuaternion(this.parent?.q??identity).add(this.parent?.p??origin);
  }
  turn(x:number,y=0,z=0){
    this.place(); this.node.rotation.set(x,y,z,'YXZ');
    this.q.multiplyQuaternions(this.parent?.q??identity,this.node.quaternion);
  }
  orient(rotation:Quaternion) {
    this.q.copy(rotation);
    this.node.quaternion.copy(this.parent?.q??identity).invert().multiply(rotation);
  }
  point(child:Joint,goal:Vector3){
    const aim=temp.subVectors(goal,this.p).normalize();
    this.orient(q.setFromUnitVectors(u.copy(child.rest).normalize(),aim));
  }
}

/** Two-link analytic reach, clamped just inside full extension to retain a
 * stable bend plane. The specified pole points towards the elbow or knee. */
function solve(a:Joint,b:Joint,c:Joint,goal:Vector3,x:number,y:number,z:number) {
  a.place();
  const l1=b.rest.length(),l2=c.rest.length();
  const d=clamp(u.subVectors(goal,a.p).length(),Math.abs(l1-l2)+.001,l1+l2-.00005);
  u.normalize();
  const length=(l1*l1-l2*l2+d*d)/(2*d);
  pole.set(x,y,z);pole.addScaledVector(u,-pole.dot(u)).normalize();
  elbow.copy(a.p).addScaledVector(u,length).addScaledVector(pole,Math.sqrt(Math.max(0,l1*l1-length*length)));
  a.point(b,elbow);
  b.place();b.point(c,goal);c.place();
}

class Limb {
  readonly sign:number;
  readonly shoulder:Joint;readonly upper:Joint;readonly arm:Joint;readonly hand:Joint;
  readonly thigh:Joint;readonly shin:Joint;readonly foot:Joint;readonly toe:Joint;readonly eye:Joint;
  readonly palm=new Vector3();readonly fingers:Joint[]=[];
  constructor(j:Record<string,Joint>,side:'L'|'R') {
    this.sign=side==='L'?1:-1;
    this.shoulder=j['Shoulder'+side]!;this.upper=j['UpperArm'+side]!;this.arm=j['Forearm'+side]!;this.hand=j['Hand'+side]!;
    this.thigh=j['Thigh'+side]!;this.shin=j['Shin'+side]!;this.foot=j['Foot'+side]!;this.toe=j['Toe'+side]!;this.eye=j['Eye'+side]!;
    for(const digit of ['Thumb','Index','Middle','Ring','Pinky'])for(let i=1;i<=3;i++)this.fingers.push(j[digit+side+i]!);
  }
}

class Spring {
  readonly bone:Joint;readonly kind:string;readonly side:number;readonly link:number;
  angle=0;rate=0;
  constructor(bone:Joint,kind:string,side:number,link:number){this.bone=bone;this.kind=kind;this.side=side;this.link=link;}
}

export class MavenMotion {
  readonly #joints:Record<string,Joint>={};
  readonly #all:Joint[]=[];
  readonly #limbs:Limb[]=[];
  readonly #springs:Spring[]=[];
  readonly #tools:MavenTools;
  readonly #face:Mesh[]=[];
  readonly #rng=createRng('maven:face');
  readonly #key=new Float64Array(9);
  readonly #from=new Vector3();readonly #wrist=new Vector3();readonly #direction=new Vector3();
  readonly #mobile:boolean;readonly #low:boolean;
  #clock=0; #stride=0; #walk=0; #action=''; #blend=0; #gaze=0; #yaw=0; #pitch=0; #glance=0;
  #blink=2; #lastTilt=0; #lastYaw=0; #lastSpeed=0; #armSwing=0;
  constructor(root:Object3D,tier:Tier){
    this.#mobile=!TIER_CONFIG[tier].desktop;this.#low=tier==='low';
    root.traverse(node=>{
      if(node instanceof Mesh&&node.morphTargetDictionary)this.#face.push(node);
      if(node.name==='Hips'||(node.parent && this.#joints[node.parent.name])){
        const bone=new Joint(node,this.#joints[node.parent!.name]);
        this.#joints[node.name]=bone; this.#all.push(bone);
        const spring=/^(Curl|Braid|Hem|Towel|Tie)(L|R)?(\d)$/.exec(node.name);
        if(spring)this.#springs.push(new Spring(bone,spring[1]!,spring[2]==='R'?-1:1,Number(spring[3])));
      }
    });
    if(!this.#joints.Hips||!this.#joints.HandL||!this.#joints.FootR)throw Error('Missing Maven armature');
    this.#limbs.push(new Limb(this.#joints,'L'),new Limb(this.#joints,'R'));
    this.#tools=new MavenTools(root);
  }
  reset(){
    this.#clock=0; this.#action=''; this.#armSwing=this.#walk=this.#stride=this.#lastTilt=this.#lastYaw=this.#lastSpeed=0;
    this.#glance=this.#yaw=this.#pitch=this.#gaze=0;this.#blink=2;
    for(const spring of this.#springs)spring.angle=spring.rate=0;
    for(const j of this.#all){j.node.position.copy(j.rest);j.node.quaternion.identity();}
    for(const mesh of this.#face)mesh.morphTargetInfluences?.fill(0);
    this.#tools.reset();
  }
  dispose(){this.reset();this.#tools.dispose();}

  #sample(action:string,seconds:number){
    const track=tracks[action]??motion.tracks.idle;
    const duration=periods[action]??track[track.length-1]![0]!;
    const phase=(seconds%duration)/duration, t=phase*duration;
    // Locomotion follows distance. Sampling the idle torso on the clip clock
    // would snap the shoulders back to its first key on every loop.
    if(walk.has(action)){this.#key.fill(0);return phase;}
    let i=1;
    while(i<track.length-1&&t>track[i]![0]!)i++;
    const a=track[i-1]!,b=track[i]!,mix=smooth((t-a[0]!)/(b[0]!-a[0]!));
    for(let n=1;n<9;n++)this.#key[n]=a[n]!+(b[n]!-a[n]!)*mix;
    return phase;
  }
  #faceStep(dt:number,pose:MavenPose,t:number,lean:number,small:number){
    const a=pose.action, talking=a==='talk'||a==='explain'||a==='greet';
    const key=pose.mood==='neutral'?(moods[a]??(service.has(a)?'focused':'neutral')):pose.mood;
    const expression=expressions[key]??motion.expressions.neutral;
    const gaze=pose.gaze??(embrace.has(a)||service.has(a)||worktop.has(a)?pose.target:null);
    this.#glance-=dt;
    if(this.#glance<=0){
      this.#glance=this.#rng.range(motion.gazeInterval[0]!,motion.gazeInterval[1]!);
      this.#gaze=this.#rng.range(-1,1)*small;
    }
    const j=this.#joints, neck=j.Neck!,head=j.Head!;
    neck.place();
    const yaw=gaze?Math.atan2(gaze.x-neck.p.x,gaze.z-neck.p.z):a==='look'?.67*Math.sin(t*1.25):.15*this.#gaze;
    const pitch=gaze?Math.atan2(neck.p.y+.14-gaze.y,Math.hypot(gaze.x-neck.p.x,gaze.z-neck.p.z)):key==='thoughtful'?-.18:key==='apologetic'?.24:.05;
    const speed=1-Math.exp(-dt*6);
    this.#yaw+=(clamp(yaw,-.79,.79)-this.#yaw)*speed;
    this.#pitch+=(clamp(pitch,-.36,1.22)-this.#pitch)*speed;
    const nod=a==='nod'?.23*Math.sin(TAU*t):key==='laughing'?-.12+.05*Math.sin(t*14):talking?.042*Math.sin(5*t):0;
    const roll=key==='listening'?.16:key==='thoughtful'?-.14:.027*this.#gaze;
    const x=this.#pitch*.72-lean*.68+nod*small,y=this.#yaw*.72;
    neck.turn(x*.36,y*.39,roll*.3);head.turn(x*.64,y*.61,roll*.7);
    for(const limb of this.#limbs){
      const eye=limb.eye;
      eye.place();
      const focus=gaze?temp.set(gaze.x,gaze.y,gaze.z).sub(eye.p).applyQuaternion(q.copy(head.q).invert()):temp.set(.06*this.#gaze,-.02,1);
      const targetYaw=clamp(Math.atan2(focus.x,focus.z)+.018*this.#gaze,-.34,.34);
      const targetPitch=clamp(Math.atan2(-focus.y,Math.hypot(focus.x,focus.z)),-.28,.34);
      const s=1-Math.exp(-dt/motion.saccade);
      eye.turn(eye.node.rotation.x+(targetPitch-eye.node.rotation.x)*s,eye.node.rotation.y+(targetYaw-eye.node.rotation.y)*s);
    }
    this.#blink-=dt;
    if(this.#blink<0)this.#blink=this.#rng.range(motion.blinkInterval[0]!,motion.blinkInterval[1]!);
    const blink=this.#blink<motion.blink?Math.sin(Math.PI*this.#blink/motion.blink):0;
    const response=1-Math.exp(-dt/motion.expressionTau);
    for(const mesh of this.#face){
      const indices=mesh.morphTargetDictionary!,weights=mesh.morphTargetInfluences!;
      for(let i=0;i<motion.morphs.length;i++){
        const index=indices[motion.morphs[i]!];
        if(index===undefined)continue;
        let value=expression[i]!;
        if(i===9&&talking)value+=.12*(1+Math.sin(t*16))*Math.max(0,Math.sin(t*1.8));
        weights[index]=clamp(weights[index]!+(value-weights[index]!)*response);
        if(i<2&&blink>0)weights[index]=Math.max(weights[index]!,blink);
      }
    }
  }

  #legs(l:Limb,phase:number,squat:number,side:boolean,pivot:boolean){
    const sign=l.sign, cycle=(phase+(sign<0?.5:0))%1;
    const swing=cycle>=.5?(cycle-.5)*2:0;
    const travel=(cycle<.5?.25-cycle:-.25+.5*smooth(swing))*motion.stride*this.#walk;
    const clearance=Math.sin(swing*Math.PI)*this.#walk;
    const goal=this.#wrist.set(sign*(.116+.037*squat)+(side?travel*.57:0),.117+.072*clearance,
      side?0:pivot?travel*.24:travel);
    solve(l.thigh,l.shin,l.foot,goal,sign*(.04+.77*squat),0,1);
    q.setFromAxisAngle(u.set(0,1,0),sign*(.055+.23*squat)+(pivot?travel:0));
    q.multiply(this.#footTilt.setFromAxisAngle(u.set(1,0,0),.28*clearance*Math.cos(swing*Math.PI)));
    l.foot.orient(q);
    l.toe.turn(-.24*clearance);
  }
  readonly #footTilt=new Quaternion();

  // Free arms swing from the shoulder, opposite the foot on the same side.
  // Offsetting each link's peak lets the hand coast through the reversal.
  #walkArm(l:Limb){
    const a=motion.walkArms,s=l.sign,cycle=TAU*this.#stride+(s>0?Math.PI:0);
    const swing=this.#armSwing*Math.cos(cycle);
    const lead=this.#armSwing*Math.cos(cycle+a.shoulderLead*rad);
    const bend=this.#armSwing*Math.cos(cycle-a.elbowLag*rad);
    const trail=this.#armSwing*Math.cos(cycle-a.wristLag*rad);
    // Trace a shallow oval around the apron, drifting in at either end.
    const pass=swing*swing;
    l.shoulder.turn(0,-s*rad*a.shoulder*lead);
    l.upper.turn(rad*(4.5-a.swing*swing),0,s*rad*(1-1.25*pass));
    // The forearm already bends forward 15 degrees in the authored bind pose.
    l.arm.turn(-rad*(4+a.flex*bend),0,s*rad*(1.5-1.5*pass-swing));
    l.hand.turn(-rad*(12+a.wrist*trail),-s*(.09+.08*bend),-s*.04);
    l.palm.copy(down).applyQuaternion(l.hand.q).multiplyScalar(.084).add(l.hand.p);
    this.#fingers(l,.20+.035*trail);
  }

  #arm(l:Limb,pose:MavenPose,phase:number,squat:number,hold:number,grip:number) {
    const {action:a,target,actionSeconds:t}=pose;
    const s=l.sign,k=s===1?3:6,p=l.palm, key=this.#key;
    p.set(key[k]!*.01,key[k+1]!*.01,key[k+2]!*.01);
    const atBar=worktop.has(a),low=service.has(a),carrying=embrace.has(a);
    const wave=(s===1&&a==='goodbye')||(s===-1&&a==='greet');
    if(a==='rinse'){
      // The nozzle is farther back than the counter edge. Reach the near
      // side of the basin as the torso bends over the worktop.
      const nozzle=target?.z??.89;
      p.z+=(nozzle-.57)*(.32+.68*grip);
    }else if(atBar&&target){
      p.x+=target.x; p.y+=target.y-1.05;p.z+=target.z-.45;
    }
    if(low&&target){
      p.x+=target.x; p.y+=target.y-(a==='litter'||a==='rake'?.11:.14);p.z+=target.z-.51;
    }
    if(low)p.lerp(this.#wrist.set(.22*s,.84,.19),1-squat/.85);
    if(carrying){
      const reach=a==='crouch'?squat:a==='release'?squat:1;
      const x=target?.x??0, y=target?.y??(.04*pose.scale+shift.cuddle.height*pose.lift);
      const z=target?.z??(.46-.14*pose.lift);
      const spread=.126*pose.scale+(1-hold)*.082;
      p.lerp(this.#wrist.set(x+s*spread,y+(1-hold)*.07,z),reach);
    }
    if(a==='yield')p.set(s*.188,1.024,.206);
    if(wave)p.x+=Math.sin(13*t)*.039*grip;
    if(a==='latte'&&s<0)p.x+=.011*Math.sin(12*t)*grip;
    if(a==='polish'&&s<0){p.x+=.03*Math.sin(8*t);p.y+=.024*Math.cos(8*t);}
    if(a==='wipe'&&s<0)p.z+=.035*Math.sin(phase*TAU);
    if(a==='idle'||a==='look'){
      p.x-=s*.018; p.y+=s===1?.006:.015; p.z+=s===1?.026:.008;
      if(a==='idle'&&s>0)p.lerp(this.#wrist.set(.172,.987,.084),.77+.18*Math.sin(TAU*phase));
    }
    const raise=clamp((p.y-1.22)/.18);
    l.shoulder.turn(0,-s*.115*clamp(p.z*2),s*raise*.12);
    const under=carrying?hold:0;
    this.#direction.set(-s*(.14+.67*under),clamp((p.y-.79)*2.65-1,-1,.95),.32+clamp((p.z-.13)*3));
    if(carrying)this.#direction.lerp(this.#wrist.set(-s*.72,-.32+.32*pose.lift,.25+.62*pose.lift),clamp(squat+pose.lift));
    if(a==='wipe'||a==='lean'||a==='rinse')this.#direction.set(-s*.23,-.16,1);
    if(a==='idle'&&s>0)this.#direction.set(-.61,-.48,.35);
    const lift=wave?smooth((p.y-.96)/.44):0;
    if(wave)this.#direction.set(-s*.15+lift*.31*Math.sin(t*13),lift*1.32-.24,.62);
    if(a==='hair'&&s===1)this.#direction.set(-.18,.94,-.47);
    this.#direction.normalize();
    this.#wrist.copy(p).addScaledVector(this.#direction,-.084);
    solve(l.upper,l.arm,l.hand,this.#wrist,s*(.38+.32*under-(carrying?.79*squat:0)-.37*lift),-.8,-.85+(carrying?1.15*squat:0));
    if(wave){
      // A shortest arc from hanging to raised flips the palm as the hand
      // crosses vertical. Use a common pitch/roll frame along both links.
      const roll=-s*(.25+lift*1.01);
      const axis=temp.subVectors(l.hand.p,l.arm.p).normalize();
      q.setFromEuler(waveAngles.set(-Math.atan2(axis.z,-axis.y),roll,Math.asin(axis.x)));
      l.arm.orient(q.multiply(this.#footTilt.setFromUnitVectors(u.copy(l.hand.rest).normalize(),down)));
      const d=this.#direction;
      q.setFromEuler(waveAngles.set(-Math.atan2(d.z,-d.y),roll,Math.asin(d.x)));
    }else{
      q.setFromUnitVectors(down,this.#direction);
      const twist=(a==='wipe'||a==='lean')?s*1.17:carrying?-s*(.15+.77*pose.lift):0;
      q.multiply(this.#footTilt.setFromAxisAngle(down,twist));
    }
    l.hand.orient(q);
    p.copy(l.hand.p).addScaledVector(this.#direction,.084);
    const bend=(carrying?.19:atBar||low?.46:wave?.04:.21)+.045*Math.sin(this.#clock*1.7+s);
    this.#fingers(l,bend);
  }
  #fingers(l:Limb,bend:number){
    const s=l.sign;
    for(let i=0;i<l.fingers.length;i++){
      const node=l.fingers[i]!.node, thumb=i<3;
      node.rotation.set(thumb?.05:0,thumb?-s*.31:0,-s*bend*(thumb?.67:1+i*.021));
    }
  }

  #secondary(dt:number,tilt:number,velocity:number,squat:number,small:number) {
    const j=this.#joints;
    const pitch=clamp((tilt-this.#lastTilt)/dt,-4,4);
    const yaw=clamp((this.#yaw-this.#lastYaw)/dt,-4,4);
    const acceleration=clamp((velocity-this.#lastSpeed)/dt,-8,8);
    this.#lastTilt=tilt;this.#lastYaw=this.#yaw;this.#lastSpeed=velocity;
    for(const spring of this.#springs){
      const {kind,bone,side,link}=spring;
      const hair=kind==='Braid'||kind==='Curl';
      const tune=hair?motion.hair:motion.cloth;
      const dynamic=!this.#low&&(!this.#mobile||link===1);
      const drag=(hair?yaw*.084+pitch*.031:acceleration*.025);
      const follow=velocity*.12*Math.cos(this.#stride*TAU-link*.56+side);
      const driver=dynamic?small*clamp(drag+follow,-tune.limit,tune.limit)/link:0;
      spring.rate+=((driver-spring.angle)*tune.stiffness-spring.rate*tune.damping)*dt;
      spring.angle=clamp(spring.angle+spring.rate*dt,-tune.limit,tune.limit);
      // Carry the hem around the thigh pivot. Rotating only at the cloth
      // attachment would push it into denim as the knee comes forward.
      const thigh=this.#limbs[side>0?0:1]!.thigh;
      if(kind==='Hem'&&link===1){
        bone.node.position.subVectors(bone.rest,thigh.rest).applyQuaternion(thigh.node.quaternion).add(thigh.rest);
        bone.turn(-.036+Math.min(0,spring.angle)*.2);
        bone.node.quaternion.premultiply(thigh.node.quaternion);
        bone.q.multiplyQuaternions(j.Hips!.q,bone.node.quaternion);
        continue;
      }
      const tuck=kind==='Hem'?0:kind==='Towel'?1.39:.65;
      const knee=clamp(Math.cos(this.#stride*TAU)*side)*this.#walk;
      const fold=link>1?-.65:1;
      const lift=hair?0:kind==='Hem'?.12*squat:-(tuck*squat+.56*knee)*fold;
      bone.turn(lift+spring.angle*.43,0,spring.angle);
      if(!hair)continue;
      // Project each skinned chain segment away from the head, neck and
      // shoulder envelopes. Its length is fixed by the rest vector.
      const direction=this.#direction.set(0,-.07,0).applyQuaternion(bone.q);
      this.#wrist.copy(bone.p).add(direction);
      this.#avoid(j.Head!,.10,.069);this.#avoid(j.Neck!,.067,0);
      this.#avoid(j.UpperArmL!,.092,0);this.#avoid(j.UpperArmR!,.092,0);
      const bent=temp.subVectors(this.#wrist,bone.p).normalize();
      q.setFromUnitVectors(direction.normalize(),bent);
      if(q.w<.98)q.slerp(identity,1-.39/(2*Math.acos(q.w)));
      bone.orient(q.multiply(bone.q));
    }
  }
  #avoid(joint:Joint,r:number,offset:number){
    u.set(0,offset,0).applyQuaternion(joint.q).add(joint.p);
    const v=temp.subVectors(this.#wrist,u);
    if(v.lengthSq()<r*r)this.#wrist.copy(u).add(v.setLength(r));
  }
  /** Called on the simulation clock. A resumed tab cannot inject an oversized
   * integration step or wind up spring velocities. */
  step(seconds:number,pose:MavenPose,reducedMotion=false) {
    const dt=Math.min(1/30,seconds);
    if(!(dt>0))return;
    const a=pose.action,t=pose.actionSeconds,small=reducedMotion?.18:1,j=this.#joints;
    const hips=j.Hips!;
    if(this.#action!==a){
      this.#blend=this.#action&&!(embrace.has(a)&&embrace.has(this.#action))?0:1;
      this.#from.copy(hips.node.position);
      for(const joint of this.#all)joint.previous.copy(joint.node.quaternion);
      this.#action=a;
    }
    this.#clock+=dt;
    const phase=this.#sample(a,t);
    const walking=walk.has(a),side=a==='sidestep',pivot=a==='turn'||a==='pivot';
    const velocity=walking?(pose.speed||shift.speed)*(a==='start'?smooth(phase):a==='stop'?1-smooth(phase):1):0;
    this.#stride=(this.#stride+dt*velocity/motion.stride)%1;
    this.#walk+=(Number(velocity>0)-this.#walk)*(1-Math.exp(-dt*16));
    const arms=motion.walkArms,amplitude=clamp(velocity/shift.speed)*(pivot?arms.turnScale:side?arms.sideScale:1);
    this.#armSwing+=(amplitude-this.#armSwing)*(1-Math.exp(-dt/arms.response));
    const breath=small*Math.sin(this.#clock*TAU/motion.breath);
    const duration=serviceSeconds[a]??1,elapsed=t%duration;
    const reaching=a==='rake'?1:smooth(elapsed/motion.serviceReach);
    const retreat=a==='litter'?1:smooth((duration-elapsed)/motion.serviceReach);
    const squat=a==='crouch'?smooth(t/shift.cuddle.crouch):a==='release'?1-smooth(t/shift.cuddle.release):
      embrace.has(a)?1-pose.lift:service.has(a)?.85*reaching*retreat:a==='wipe'&&pose.target?clamp((1.05-pose.target.y)*.73,0,.24):0;
    const glide=small*.014*Math.sin(this.#clock*1.38)+(a==='idle'?.021:0);
    const rock=Math.sin(this.#stride*TAU)*this.#walk;
    const stride=Math.cos(this.#stride*TAU)*this.#walk;
    const yaw=this.#key[2]!*rad-.11*stride;
    const overSink=a==='rinse'?.39+.56*Math.sin(phase*Math.PI):0;
    const lean=this.#key[1]!*rad+squat*1.39+.016*breath+.062*this.#walk+overSink;
    hips.node.position.set(glide+.022*rock,.913-.622*squat-.055*stride*stride+.002*breath,-.072*squat-(a==='yield'?.039:0));
    hips.turn(.14*lean,.084*stride,.027*rock+glide);
    j.Spine!.turn(.47*lean,yaw*.42,-.014*rock);
    j.Chest!.turn(.39*lean,yaw*.58,-.02*rock-glide);
    this.#faceStep(dt,pose,t,lean,small);
    const hold=support.has(a)?1:a==='offer'?smooth(t/shift.cuddle.offer):a==='release'?1-smooth(t/.28):0;
    for(const limb of this.#limbs){
      this.#legs(limb,this.#stride,squat,side,pivot);
      if(walking)this.#walkArm(limb);
      else this.#arm(limb,pose,phase,squat,hold,Math.sin(phase*Math.PI));
    }
    this.#secondary(dt,lean,velocity,squat,small);
    this.#blend=Math.min(1,this.#blend+dt/motion.transition);
    const blend=smooth(this.#blend);
    if(blend<1){
      hips.node.position.lerp(this.#from,1-blend);
      for(const joint of this.#all)joint.node.quaternion.slerp(joint.previous,1-blend);
    }
    this.#tools.step(blend>.75&&(!service.has(a)||squat>.16)?a:'',t,this.#limbs[0]!.palm,this.#limbs[1]!.palm,phase,pose.target);
  }
}
