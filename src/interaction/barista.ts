import { Matrix4, Quaternion, Vector3 } from 'three';
import type { EventBus } from '../core/events.ts';
import type { Tier } from '../core/tiers.ts';
import type { Cafe } from '../scenes/cafe.ts';
import { reachable } from '../scenes/navigation.ts';
import type { Player } from '../scenes/player.ts';
import type { Visit } from '../save/visit.ts';
import type { Cast } from '../cats/resident.ts';
import type { AudioMixer } from '../audio/mixer.ts';
import type { activities } from './activities.ts';
import { makeProxy } from './proxies.ts';
import { mavenVoice } from '../audio/maven.ts';
import { mavenChat } from '../ui/maven-chat.ts';
import { MavenShift } from '../maven/shift.ts';
import { barista } from '../render/barista.ts';
import { MavenMotion, type MavenPose } from '../anim/maven-motion.ts';

interface Host {
  tier:Tier; player:Player; cafe:Cafe; cast:Cast|null; bus:EventBus; visit:Visit;
  life:ReturnType<typeof activities>; mixer:AudioMixer; sync():void; staffMenu():boolean;
}

export async function onShift({tier,player,cafe,cast,bus,visit,life,mixer,sync,staffMenu}:Host) {
  const model=await barista(tier);
  const {root}=model;
  cafe.lightHand(model.scene);
  const motion=new MavenMotion(root,tier),voice=mavenVoice(bus,mixer,visit.settings);
  const shift=new MavenShift(visit.ledger,cast?.residents.map(r=>r.brain)??[]);
  const proxy=makeProxy('maven',[shift.x,.86,shift.z],[.46,1.72,.34],['Small talk','Buy a perk']);
  const pose:MavenPose={action:'idle',actionSeconds:0,speed:0,lift:0,target:null,gaze:null,mood:'neutral',scale:1};
  const contact=new Vector3(),gaze=new Vector3();
  let expression='neutral',gesture='idle',age=0;
  const chat=mavenChat({
    sync,walks:life.walks,order:life.order,cash:()=>visit.ledger.cash,
    end(){shift.endTalk();if(gesture!=='smile'){gesture='goodbye';expression='cheerful';age=0;}},
    react(mood,action){expression=mood;gesture=action;age=0;void voice.react(mood);},
    context(){
      let near=Infinity,id:string|undefined;
      for(const cat of shift.cats){
        const d=Math.hypot(cat.mover.x-player.x,cat.mover.z-player.z);
        if(d<near){id=cat.id;near=d;}
      }
      return [cafe.daylight.localHour,id];
    },
  });
  Object.assign(life.staff,{complete:(job:Parameters<MavenShift['complete']>[0])=>shift.complete(job),
    remember:chat.remember,purchased:chat.purchased});
  const stats=document.body.dataset;
  stats.mavenLod=String(model.lod);
  stats.maven='idle';
  cafe.scene.add(root);
  root.position.set(shift.x,0,shift.z);
  function local(v:Vector3,p:{x:number;z:number},y:number) {
    const dx=p.x-shift.x,dz=p.z-shift.z,s=Math.sin(shift.yaw),c=Math.cos(shift.yaw);
    return v.set(dx*c-dz*s,y,dx*s+dz*c);
  }
  let finding=false;
  const find=document.createElement('button');
  find.className='icon-button';find.id='find-maven';find.textContent='Maven';
  find.title='Walk over to Maven · Press E nearby to talk';
  document.querySelector('.play-buttons')!.prepend(find);
  document.querySelector('#controls p')!.insertAdjacentHTML('beforeend','<br><kbd>E</kbd> Talk to Maven nearby · <kbd>1</kbd>–<kbd>3</kbd> choose');
  find.onclick=()=>{
    if(life.busy||chat.open||!player.passage||stats.carry||stats.closeup)return;
    player.park();bus.emit('radial',null);
    if(staffMenu()){
      player.yaw=Math.atan2(player.x-shift.x,player.z-shift.z);player.lean=0;player.pitch=-.018;return;
    }
    const angle=shift.z< -5?0:Math.atan2(player.x-shift.x,player.z-shift.z);
    for(const distance of [1.63,1.18,.85])for(const step of [0,1,-1,2,-2,3,-3,4,-4,5,-5,6]){
      const a=angle+step*Math.PI/6;
      const x=shift.x+Math.sin(a)*distance,z=shift.z+Math.cos(a)*distance;
      if(reachable(x,z)&&player.walkTo(x,z)){finding=true;return;}
    }
    bus.emit('notice',{text:'The aisle is busy. Try again in a moment.'});
  };
  let greeting=false;
  const dismiss=bus.on('radial',menu=>{
    if(menu?.anchor?.target==='maven'){
      if(!greeting&&shift.beginTalk(player)){
        greeting=true;age=0;gesture='greet';expression='welcoming';player.park();
      }
    }else if(greeting){
      greeting=false;shift.endTalk();
    }
  });
  const face=new Vector3(),matrix=new Matrix4(),look=new Quaternion(),{camera}=cafe;
  let framing=0;
  const hidden=()=>{motion.reset();voice.stop();};
  document.addEventListener('visibilitychange',hidden);
  const off=bus.on('session',s=>{if(!s.playing)hidden();});
  return {
    proxy,shift,chat,
    interact(action:string){
      if(life.busy||chat.open)return;
      if(!shift.beginTalk(player)){
        bus.emit('notice',{text:'Maven has her hands full. Try again in a moment.'});return;
      }
      player.park();chat.begin(action);
    },
    step(dt:number,outside:boolean,carrying:boolean){
      shift.step(dt,outside?null:player,carrying);
      age+=dt;
      const {x,z,action,target,cuddle}=shift;
      const height=cuddle?1.16+.55*shift.lift:action==='water'||action==='food'||action==='litter'||action==='rake'?1.14:1.72;
      proxy.box.min.set(x-.23,0,z-.17);proxy.box.max.set(x+.23,height,z+.17);
      if(stats.maven!==action)stats.maven=action;
      if(outside||life.busy||stats.closeup)finding=false;
      if(outside)return;
      if(finding&&!player.target){
        finding=false;
        if(!player.vx&&!player.vz)return;
        player.park();
        player.yaw=Math.atan2(player.x-x,player.z-z);player.lean=0;player.pitch=-.018;
        if(!staffMenu())bus.emit('notice',{text:'Maven has moved on. Select her again to catch up.'});
      }
      const talking=action==='talk';
      const speaking=talking||(action==='idle'&&age<1.25&&(gesture==='goodbye'||gesture==='smile'));
      pose.action=speaking?(age<2.15?gesture:'listen'):action;
      pose.actionSeconds=speaking?(age<2.15?age:age-2.15):shift.actionSeconds;
      pose.mood=speaking?expression:cuddle?'affectionate':shift.speed?'neutral':action==='idle'?'welcoming':'focused';
      pose.speed=shift.speed;pose.lift=shift.lift;pose.scale=cuddle?.scale??1;
      pose.target=target?local(contact,target,target.y):null;
      pose.gaze=speaking||action==='idle'&&Math.hypot(player.x-x,player.z-z)<2.4
        ?local(gaze,player,1.6):target&&action!=='idle'?local(gaze,target,target.y+.1):null;
      motion.step(dt,pose,visit.settings.reducedMotion);
    },
    render(alpha:number){
      const {x,z,yaw,previousX,previousZ,previousYaw}=shift;
      root.position.set(previousX+(x-previousX)*alpha,0,previousZ+(z-previousZ)*alpha);
      root.rotation.y=previousYaw+alpha*Math.atan2(Math.sin(yaw-previousYaw),Math.cos(yaw-previousYaw));
    },
    frame(dt:number,allowed:boolean){
      const open=chat.open&&allowed;
      framing=!allowed?0:visit.settings.reducedMotion?Number(open):
        Math.max(0,Math.min(1,framing+(open?1:-1)*dt*3));
      const f=framing*framing*(3-2*framing);
      if(f>0){
        face.set(root.position.x,1.375,root.position.z);
        matrix.lookAt(camera.position,face,camera.up);
        camera.quaternion.slerp(look.setFromRotationMatrix(matrix),f);
        camera.zoom=1+f*Math.max(0,Math.min(1.5,camera.position.distanceTo(face)*1.44-1));
        camera.updateProjectionMatrix();camera.updateMatrixWorld();
      }else if(camera.zoom!==1){camera.zoom=1;camera.updateProjectionMatrix();}
    },
    reset:hidden,
    dispose(){
      document.removeEventListener('visibilitychange',hidden);off();
      find.remove();dismiss();shift.dispose();voice.dispose();chat.dispose();motion.dispose();model.dispose();
    }
  };
}
