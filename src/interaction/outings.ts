import {Vector3} from 'three';
import prices from '../../data/economy.json' with {type:'json'};
import tuning from '../../data/harness.json' with {type:'json'};
import {HarnessWalk,harnessAvailability,type WalkPhase} from '../cats/harness.ts';
import type {Cast,Resident} from '../cats/resident.ts';
import type {EventBus} from '../core/events.ts';
import type {Visit} from '../save/visit.ts';
import type {Player} from '../scenes/player.ts';
import type {Cafe} from '../scenes/cafe.ts';
import type {Hand} from './hand.ts';
import {Economy,type Outing} from '../economy/cafe.ts';
import {walkingControls} from '../ui/walk.ts';
import type {createWalkAudio} from '../audio/unleashed.ts';
import type {createHarness} from '../../art/perks/harness.ts';
import type {downtown} from '../scenes/downtown.ts';
import type {walkStudio} from '../scenes/walk-studio.ts';

type Street=Awaited<ReturnType<typeof downtown>>;
type Gear=Awaited<ReturnType<typeof createHarness>>;
type Studio=ReturnType<typeof walkStudio>;
interface Host {
  player:Player;cast:Cast|null;cafe:Cafe;visit:Visit;bus:EventBus;hand:Hand;study:boolean;
  audio:ReturnType<typeof createWalkAudio>;
  save():Promise<void>;sync():void;canEnter():boolean;
  load():Promise<Street>;switchScene(street?:Street):void;
}
const cost=prices.perks.harness.cost;
export type Outings=ReturnType<typeof outings>;

/** Only a successful transfer creates a ledger entry. During loading each
 * resource belongs to one invitation, even if another is already in flight. */
export function outings({player,cast,cafe,visit,bus,hand,study,audio,save,sync,canEnter,load,switchScene}:Host){
  const d=visit.ledger,economy=new Economy(d),settings=visit.settings,body=document.body;
  const controls=walkingControls(stop,()=>{
    if(!walk)return false;
    walk.crouch=!walk.crouch;focus();return walk.crouch;
  },()=>{walk?.reassure();controls.message('You speak softly and give them room.');},
  ()=>{walk?.invite();controls.message('You offer a friendly hello. Let them choose.');});
  const voices:Resident[]=[],camera=cafe.camera,target=new Vector3();
  let resident:Resident|undefined,walk:HarnessWalk|undefined,rig:Gear|undefined,studio:Studio|undefined;
  let queued:Street|undefined,restoring:Outing|undefined,transferred=false;
  let ticket=0,phase:WalkPhase|undefined,gear:'offer'|'vest'|'clip'|'walk'='offer';
  let look=0,manual=0,height=1.6,lastNote='',delay=0;
  if(d.session?.kind==='harness'){
    const paid=d.session,cat=cast?.residents.find(c=>c.id===paid.resident);
    if(cat){
      walk=new HarnessWalk(cat.brain,player);
      if(!walk.reservePaid(paid.discoveries))walk=undefined;
    }
  }
  function finish(text:string,refund=false){
    ++ticket;
    walk?.cancel();rig?.dispose();rig=undefined;
    queued?.dispose();queued=undefined;
    if(transferred&&resident){
      cafe.scene.add(resident.root);
      player.companion=undefined;player.tension=0;
      switchScene();audio.leave();transferred=false;
    }
    if(d.session?.kind==='harness'){
      if(refund)d.cash+=cost;
      d.session=null;
    }
    voices.length=0;phase=walk=resident=restoring=undefined;
    controls.hide();body.classList.remove('in-activity');
    delete body.dataset.walk;delete body.dataset.walker;delete body.dataset.activity;
    delete body.dataset.gear;
    player.park();sync();void save();
    bus.emit('notice',{text});
  }
  function stop(){
    studio?.resume();
    if(!resident&&!restoring)return;
    if(walk?.phase==='exploring'){walk.headBack();return;}
    if(transferred){finish('Welcome back. Your companion is settling in.');return;}
    finish(restoring?'Back at the café. Your rental was refunded.':'The harness is put away. No charge.',!!restoring);
  }
  function failed(){
    finish(restoring?'The outing couldn’t reopen. Your rental was refunded.':'The walk couldn’t load. You haven’t been charged.',true);
  }
  async function begin(id:string,paid?:Outing){
    if(resident||d.session&&d.session!==paid||!paid&&d.cash<cost)return;
    const cat=cast?.residents.find(c=>c.id===id);
    restoring=paid;
    if(!cat){failed();return;}
    if(!study&&!paid&&harnessAvailability(cat.brain)!=='ready'){
      bus.emit('notice',{text:'Maven · Let’s give '+cat.name+' a little space. No charge.'});return;
    }
    resident=cat;player.park();body.classList.add('in-activity');
    body.dataset.activity='harness';body.dataset.walker=cat.id;body.dataset.walk='loading';
    document.getElementById('controls')!.hidden=true;
    controls.show(cat.name,false);controls.message(paid?'Returning to the courtyard…':'Maven is bringing the harness.');
    const request=++ticket;
    gear='offer';lastNote='';delay=0;sync();
    try{
      const {createHarness}=await import('../../art/perks/harness.ts');
      if(ticket!==request)return;
      const fitted=await createHarness(cat,camera,hand.group);
      if(ticket!==request){fitted.dispose();return;}
      rig=fitted;
      // Resume at the entrance only when both halves of the handoff are ready.
      if(!paid)walk=new HarnessWalk(cat.brain,player,study);
      if(walk?.phase==='declined'){finish('Maven · Let’s give '+cat.name+' a little space. No charge.');return;}
      const block=await load();
      if(ticket!==request){block.dispose();return;}
      queued=block;
    }catch{if(ticket===request)failed();}
  }
  function depart(cat:Resident,block:Street){
    if(!canEnter())return;
    if(!walk?.enter()){failed();return;}
    queued=undefined;transferred=true;
    switchScene(block);block.world.add(cat.root);rig!.outdoors(true);
    if(!restoring&&!economy.buy({kind:'harness',paid:true,resident:cat.id,discoveries:[]},true)){
      finish('The outing couldn’t start. No charge.');return;
    }
    restoring=undefined;
    voices.push(cat);player.companion=cat.brain.mover;
    height=1.6;look=player.lookRevision;manual=0;
    studio?.enter(walk);
    focus();void save();sync();audio.enter();
  }
  function focus(){
    if(!walk?.outside)return;
    const m=walk.brain.mover,dx=player.x-m.x,dz=player.z-m.z;
    player.yaw=Math.atan2(dx,dz)+(settings.leftHanded?.24:-.24);
    player.pitch=-Math.atan2((walk.crouch?.68:1.6)-.23,Math.hypot(dx,dz))+.095;
    manual=0;
  }
  function step(dt:number){
    if(!resident)return;
    if((delay+=dt)>tuning.loadLimit&&(!rig||!queued&&!transferred)){failed();return;}
    if(queued&&(restoring||walk?.phase==='ready')){
      try{depart(resident,queued);}catch{failed();return;}
    }
    if(!walk||restoring)return;
    const cat=resident,brain=cat.brain;
    if(walk.phase==='declined'){finish('Maven · '+cat.name+' would rather stay in today. No charge.');return;}
    if(walk.phase==='complete'){finish('Welcome back. '+cat.name+' is settling in.');return;}
    if(phase!==walk.phase){
      phase=walk.phase;body.dataset.walk=phase;
      controls.show(cat.name,walk.outside,phase==='returning');
      controls.message({
        invitation:'Maven · Let’s wait for a sniff.',
        fitting:'Maven · A soft vest and a little room to breathe.',
        departure:'Getting used to the lead at the door.',
        ready:'Opening the courtyard…',
        exploring:'Take your time. Follow their lead.',
        returning:'Heading home together.'
      }[phase]);
      if(phase==='returning')player.park();
      sync();
    }
    const next=walk.progress===0?'offer':walk.progress<.58?'vest':walk.progress<1?'clip':'walk';
    if(next!==gear){
      if(next==='vest'||next==='clip')audio.cue(next);
      gear=next;
    }
    if(body.dataset.gear!==gear)body.dataset.gear=gear;
    if(studio)studio.update(walk);
    if(!walk.outside)return;
    const state=cafe.daylight,m=brain.mover;
    walk.dusk=state.daylight<.48;walk.rain=state.cloudCover>.72;
    const dx=player.x-m.x,dz=player.z-m.z,r=Math.hypot(dx,dz);
    walk.tension=Math.min(1,Math.max(0,(r-tuning.softLength)/(tuning.maxLength-tuning.softLength)));
    player.tension=Math.max(walk.tension,(rig?.tension??0)*.65);
    if(walk.discovery&&lastNote!==walk.discovery&&d.session?.kind==='harness'){
      lastNote=walk.discovery;controls.message(lastNote);audio.discovery(walk.discoveryId);
      const notes=d.journal[cat.id]??=[];
      if(!notes.includes(lastNote))notes.push(lastNote);
      d.session.discoveries=walk.discoveries.slice();
      d.bonds[cat.id]=brain.affinity;void save();
    }
    studio?.step(walk);
    if(look!==player.lookRevision){manual=tuning.lookDelay;look=player.lookRevision;}
    else manual=Math.max(0,manual-dt);
    const ease=1-Math.exp(-dt*5);
    height+=((walk.crouch?.68:1.6)-height)*(settings.reducedMotion?1:ease);
    if(!manual&&!settings.reducedMotion&&!studio?.directed&&r>.12){
      const yaw=Math.atan2(dx,dz)+(settings.leftHanded?.24:-.24)-player.yaw,pitch=-Math.atan2(height-.23,r)+.04-player.pitch;
      const turn=Math.atan2(Math.sin(yaw),Math.cos(yaw));
      if(Math.abs(turn)>.09)player.yaw+=Math.min(.65,Math.max(-.65,turn))*dt*2.15;
      if(Math.abs(pitch)>.09)player.pitch+=pitch*ease*.6;
    }
  }
  function render(dt:number){
    if(!walk||!rig||!resident||restoring)return false;
    if(studio?.paused)dt=0;
    const p=resident.root.position;
    if(!walk.outside){
      const offer=walk.phase==='invitation',departing=walk.phase==='departure'||walk.phase==='ready';
      const side=settings.leftHanded?-1:1,scale=resident.root.scale.x;
      camera.position.set(p.x+side*(offer?.91:.51)*scale,p.y+(offer?.8:.485)*scale,Math.min(2.88,p.z+(departing?-.62:offer?.74:.41)*scale));
      camera.lookAt(target.set(p.x,p.y+.21*scale,p.z+.04*scale));
      cafe.updateLighting(camera.position.x,camera.position.y,camera.position.z);
    }else{
      camera.position.y=height;
      if(studio?.directed)studio.frame(camera,resident);
    }
    camera.updateMatrixWorld();
    hand.setPose(gear==='vest'?'hand.grab':'hand.leash_grip');
    rig.update(dt,gear,settings.leftHanded,settings.reducedMotion,cafe.daylight.daylight,!!(walk.outside&&studio?.directed));
    if(transferred)audio.frame(camera,player.x,player.z,p.x,p.z);
    return true;
  }
  return {begin,stop,step,render,voices,study,
    inspect(value:Studio){studio=value;},
    get resident(){return resident;},
    get active(){return !!resident;},
    get paused(){return !!resident&&studio?.paused;},
    get locked(){return !!resident&&walk?.phase!=='exploring';},
    dispose(){++ticket;rig?.dispose();queued?.dispose();audio.dispose();}
  };
}
