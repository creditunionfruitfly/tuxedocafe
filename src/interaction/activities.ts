import {Raycaster,Vector2,type Ray,type AnimationClip,type Object3D} from 'three';
import layout from '../../data/cafe-layout.json' with {type:'json'};
import prices from '../../data/economy.json' with {type:'json'};
import chores from '../../data/chores.json' with {type:'json'};
import type { EventBus } from '../core/events.ts';
import type { Visit } from '../save/visit.ts';
import type { Player } from '../scenes/player.ts';
import type { Cafe } from '../scenes/cafe.ts';
import type { Cast } from '../cats/resident.ts';
import type { HoldDrag } from './hold-drag.ts';
import type { TapFill } from './tap-fill.ts';
import { clear,reachable } from '../scenes/navigation.ts';
import { Play } from './play.ts';
import { Seated } from '../scenes/seated.ts';
import { stationArt } from '../scenes/stations.ts';
import { Economy,perks,type Job,type Perk,type Rental,type Session,type Seat } from '../economy/cafe.ts';
import { cafeHud,titles } from '../ui/cafe-hud.ts';
import { worktop } from '../ui/worktop.ts';

import { chooseWalker } from '../ui/walk.ts';
import type { Outings } from './outings.ts';

interface Options {
  outings?:Outings;
  cafe:Cafe;bus:EventBus;player:Player;cast:Cast|null;visit:Visit;save:()=>Promise<void>;
  hand:Object3D;handModel:Object3D;clips:AnimationClip[];canvas:HTMLCanvasElement;
  water:TapFill;holding:HoldDrag;sync:()=>void;preview:(kind:string)=>void;outside:()=>boolean;
}
export function activities({outings,cafe,bus,player,cast,visit,save,hand,handModel,clips,canvas,water,holding,sync,preview,outside}:Options){
  const staff:{complete?:(job:Job)=>boolean; remember?:(topic:string)=>void; purchased?:(p:Perk)=>void}={};
  let staffBag=false;
  const d=visit.ledger,economy=new Economy(d),art=stationArt(cafe,economy);
  const seated=new Seated({scene:cafe.scene,camera:cafe.camera,settings:visit.settings,handModel,clips,lightHand:cafe.lightHand});
  const play=cast?new Play(cafe.scene,cast,d,hand):null;
  const raycaster=new Raycaster(),cursor=new Vector2(0,-.35);
  let tutorialTimer=0,saved=0,autofocus:{x:number;y:number;z:number}|null=null,drink=false;
  let working:ReturnType<typeof worktop>|undefined,placing=false,started=false,playing=false;
  let task:Job|undefined;
  const hud=cafeHud(economy,save,go,stop,!!outings);
  const notice=(text:string)=>bus.emit('notice',{text});
  const cue=(id:string)=>bus.emit('cafe:sound',id);
  if(play)play.onCue=cue;
  const frame=()=>{hud.refresh(Date.now());sync();void save();};
  const locked=()=>!!outings?.locked||seated.active||hud.dialog.open||!!working||!!play?.activeTool;
  function faceFloor(){
    // Face the widest clear lane, preferring the current view when it already works.
    let best=0,yaw=player.yaw;
    for(let i=0;i<24;i++){
      const angle=player.yaw+i*Math.PI/12;
      for(const range of [3,2.25,1.5,1,.65]){
        const point={x:player.x-Math.sin(angle)*range,z:player.z-Math.cos(angle)*range};
        if(!reachable(point.x,point.z)||!clear(player,point,.08))continue;
        const score=range+.3*Math.cos(angle-player.yaw);
        if(score>best){yaw=angle;best=score;}
        break;
      }
    }
    player.yaw=Math.atan2(Math.sin(yaw),Math.cos(yaw));
    player.lean=0;player.pitch=-Math.atan2(1.6,Math.max(.72,Math.min(2.5,best-.3)));
    cursor.set(0,-.18);
  }
  function open(session:Session){
    player.park();autofocus=null;
    if(session.kind==='harness'){
      if(outings)void outings.begin(session.resident,session);
      else {d.session=null;notice('Your companion is back in the café.');}
      return;
    }
    if(session.seat)seated.enter(session.seat);
    else if(session.kind!=='reading'&&session.kind!=='coffee'){
      play?.start(session.kind,session.remaining,session.placement);
      if(session.kind!=='catnip')faceFloor();
    }
    document.body.dataset.activity=session.kind;
    hud.activity(titles[session.kind],session.seat?'Stand':'End play');
    cue(session.kind==='reading'?'book':session.kind==='coffee'?'espresso':'purchase');
    frame();
  }
  function stop(){
    if(outings?.active){outings.stop();return;}
    if(placing){placing=staffBag=false;hud.activity();frame();return;}
    if(!d.session)return;
    if(seated.active)seated.exit();else play?.stop();
    staff.remember?.(d.session.kind==='coffee'?'cup':d.session.kind);
    delete document.body.dataset.activity;
    hud.activity();d.session=null;frame();
  }
  function issue(kind:Perk){
    if(d.cash<prices.perks[kind].cost)return 'You need C$'+(prices.perks[kind].cost-d.cash)+' more. Help with a chore to earn it.';
    if(kind!=='coffee'&&!play?.eligible(kind))return play?.finishing?'Wait for the last catch.':'No interested cats right now. Try again later.';
    return '';
  }
  function offer(kind:Perk,seat:Seat='table-1',fromStaff=false){
    if(d.session||outings?.active||holding.id||working||outside())return;
    bus.emit('radial',null);player.park();
    const confirm=()=>{
      if(d.session||placing||!hud.dialog.open)return;
      const problem=issue(kind);
      if(problem){hud.dialog.close();notice(problem);return;}
      if(kind==='catnip'){
        staffBag=fromStaff;placing=true;faceFloor();hud.dialog.close();hud.activity('Choose an open spot on the floor','Cancel');sync();return;
      }
      const session:Session={kind,remaining:prices.perks[kind].durationSeconds};
      if(kind==='coffee')session.seat=seat;
      if(!economy.buy(session,true))return;
      hud.dialog.close();open(session);
      if(fromStaff)staff.purchased?.(kind);
    };
    hud.confirm(kind,issue(kind),confirm,()=>preview(kind),sync);sync();
  }
  function tapPlacement(ray:Ray){
    const placement=play?.place(ray);
    if(!placement){notice('Choose a clear patch of floor away from the cats.');return;}
    const problem=issue('catnip');
    if(problem){stop();notice(problem);return;}
    const session:Session={kind:'catnip',remaining:prices.perks.catnip.durationSeconds,placement};
    if(economy.buy(session,true)){placing=false;open(session);if(staffBag)staff.purchased?.('catnip');staffBag=false;}
  }
  function walks(id?:string){
    if(!outings||outside()||working||d.session||placing||holding.id||outings.active)return;
    player.park();autofocus=null;bus.emit('radial',null);
    chooseWalker(hud,cast,d,id,preview,sync,walker=>{
      if(play?.finishing){notice('Wait for the last catch.');return;}
      void outings.begin(walker);
    },outings.study);
    sync();
  }
  function go(place:string){
    if(outside()||working||d.session||placing||outings?.active)return;
    bus.emit('radial',null);
    if(holding.id&&place!=='water'){notice('Put down the bowl first.');return;}
    if(place==='harness'){walks();return;}
    if(place==='perks'){player.park();hud.shop(offer,sync,outings?()=>walks():undefined);sync();return;}
    if(place==='sofa'){
      const read:Session={kind:'reading',remaining:0,seat:'sofa'};
      if(economy.buy(read,true))open(read);
      return;
    }
    const tray=layout.trays[d.tray]!,tap=layout.tap;
    const bowl=holding.placements.get('water-bowl')!;
    const dest:Record<string,[number,number,number,number,number]>={
      water:holding.id&&!water.filled?[-1.7,-3.05,tap.x,1.16,tap.z]:holding.id?[1.4,.5,1.4,0,-.7]:[1.4,.5,bowl.x,.12,bowl.z],
      food:[1.9,.5,1.9,.12,-.7],litter:[3.51,tray.z,tray.x,.10,tray.z],
      counter:[-2.8,-3,-2.8,1,-4.35],bin:[-3.65,-2.65,layout.bin.x,.6,layout.bin.z]
    };
    const [px,pz,x,y,z]=dest[place]!;
    if(player.walkTo(px,pz))autofocus={x,y,z};else notice('The path is blocked. Try moving to the aisle.');
  }
  function finish(job:Job,paid=true){
    if(paid&&!economy.finish(job))return;
    if(job==='water'){
      if(holding.id==='water-bowl')holding.release('invalid');
      Object.assign(holding.placements.get('water-bowl')!,{x:1.4,y:.08,z:-.7});
      water.available=false;water.completed=false;water.seconds=0;water.filled=false;
      if(paid)visit.waterDone=true;
    }
    if(task===job)closeWork();
    if(paid){
      staff.remember?.(job);
      if(job!=='litter')play?.refill(job);
      cue('reward');notice('Thank you!  +C$'+prices.chores[job].pays);
    }else notice((staff.complete?.(job)?'Maven':'Staff')+' took care of the '+job+'.');
    hud.complete(job);void save();
  }
  function closeWork(){working?.close();working=undefined;task=undefined;sync();}
  function work(job:'food'|'litter',index:number){
    if(!economy.due(job)||(job==='litter'&&index!==d.tray)){notice('All fresh. Look for a glowing station when it needs attention.');return;}
    if(job==='litter'&&play?.occupied(d.tray)){notice('A cat is using this tray. Give them a little time.');return;}
    player.park();task=job;
    working=worktop(job,visit.settings,()=>finish(job),closeWork,cue);sync();
  }
  function action(target:string){
    if(d.session||outings?.active||placing||working)return;
    switch(target){
      case 'counter': go('perks');break;
      case 'table-1':case 'table-2':offer('coffee',target);break;
      case 'sofa':go('sofa');break;
      case 'food-bowl':work('food',0);break;
      case 'litter-1':case 'litter-2':case 'scoop':work('litter',target==='scoop'?d.tray:target==='litter-1'?0:1);break;
      case 'bin':{
        const now=Date.now();
        if(economy.empty(now)){staff.remember?.('bin');art.empty();cue('bin');notice('Trash emptied.  +C$'+prices.trash.pays);frame();}
        else notice('Ready in '+Math.ceil((d.nextTrash-now)/60000)+' min of real time.');
      }
    }
  }
  function pointer(e:PointerEvent){
    cursor.set(2*e.clientX/canvas.clientWidth-1,1-2*e.clientY/canvas.clientHeight);
  }
  canvas.addEventListener('pointermove',pointer,true);canvas.addEventListener('pointerdown',pointer,true);
  document.addEventListener('keydown',e=>{if(playing&&e.key==='Escape'&&!hud.dialog.open&&!working&&!e.repeat)stop();});
  document.querySelector('#residents')!.addEventListener('click',()=>{bus.emit('radial',null);player.park();hud.journal(sync);sync();});
  document.querySelector('#leave')!.addEventListener('click',()=>{stop();d.immune.length=0;void save();});
  bus.on('session',s=>{
    playing=s.playing;
    if(playing&&!started){
      started=true;economy.begin(Date.now());
      if(d.session)open(d.session);
      frame();
    }
  });
  const fillTime=chores.stations.water.holdSeconds;
  art.step(0,false);
  water.available=economy.due('water');water.seconds=d.filled*fillTime;water.filled=d.filled===1;water.completed=false;
  bus.on('chore:progress',({progress})=>{if(!d.filled&&progress)cue('tap');d.filled=progress;hud.water(progress);});
  bus.on('chore:done',()=>finish('water'));
  const cover=(job:Job)=>finish(job,false);
  const render=()=>{
    hud.refresh(Date.now());
    if(!d.dismissed&&d.guide===1){
      const label=holding.id?(water.filled?'Find mat':'Find tap'):'Find bowl';
      const find=document.getElementById('find-task')!;
      if(find.textContent!==label)find.textContent=label;
    }
  };
  function step(dt:number){
    economy.step(dt,cover);water.available=economy.due('water');
    if(working&&task==='litter'&&play?.occupied(d.tray)){closeWork();notice('Let the cat finish first.');}
    working?.step(dt);
    if(autofocus&&!player.target){
      const {x,y,z}=autofocus;autofocus=null;
      player.yaw=Math.atan2(player.x-x,player.z-z);
      player.pitch=Math.atan2(y-1.6,Math.hypot(player.x-x,player.z-z));player.lean=0;
    }
    raycaster.setFromCamera(cursor,cafe.camera);
    play?.litter(0,d.tray===0&&economy.due('litter'));
    play?.litter(1,d.tray===1&&economy.due('litter'));
    play?.step(dt,raycaster.ray,seated.lap);
    if(d.session&&d.session.kind!=='harness'&&!d.session.seat&&(d.session.remaining-=dt)<=0)stop();
    seated.lapOccupied=!!seated.lap&&!!cast?.residents.some(c=>c.brain.goal==='perk'&&c.brain.action==='cat.rest.loaf');
    seated.step(dt);art.step(dt,!!holding.id&&d.filled>0&&d.filled<1&&Math.abs(holding.position.z-layout.tap.z)<.05);
    if(seated.sipping&&!drink)cue('sip');
    drink=seated.sipping;
    if((tutorialTimer-=dt)<=0){tutorialTimer=.25;render();}
    if((saved+=dt)>10){saved=0;void save();}
  }
  return {step,action,locked,seated,staff,
    walks:!!outings,
    order(p:Rental){
      if(p==='harness'){walks();return {panel:hud.dialog,issue:d.cash<prices.perks.harness.cost?'cash':''};}
      offer(p,'table-1',true);return {panel:hud.dialog,issue:issue(p)};},
    place:tapPlacement,get placing(){return placing;},
    get busy(){return !!outings?.active||!!d.session||placing||!!working||hud.dialog.open;},
    get aiming(){return !!play?.activeTool;},
    select(id:string,resident?:string){if(outings&&id.toLowerCase()==='harness'){walks(resident);return;}const p=perks.find(p=>p===id.toLowerCase());if(p)offer(p);else preview(id);},
    project(visible:boolean){art.project(visible&&!outings?.active&&!d.session&&!placing&&!working,!!holding.id,Date.now());},
    dispose(){seated.dispose();play?.dispose();art.dispose();}
  };
}
