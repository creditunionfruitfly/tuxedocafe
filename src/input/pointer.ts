import layout from '../../data/cafe-layout.json' with {type:'json'};
import { Vector2, Vector3, Raycaster, type PerspectiveCamera, type Ray } from 'three';
import { objectPie } from '../ui/hover-menu.ts';
import { Gestures } from './gestures.ts';
import { DoubleTap } from './double-tap.ts';
import { INTERACTION_REACH, raycastProxies, withinReach, type ProxyHit, type ProxyTarget } from '../interaction/proxies.ts';
import { HoldDrag } from '../interaction/hold-drag.ts';
import { TapFill } from '../interaction/tap-fill.ts';
import { moveStick, radialRate } from './radial.ts';
import type { EventBus } from '../core/events.ts';
import type { Player } from '../scenes/player.ts';
import type { Settings } from './settings.ts';
import controls from '../../data/interaction.json' with { type: 'json' };
export function installPointer(canvas: HTMLCanvasElement,camera: PerspectiveCamera,player: Player,targets: readonly ProxyTarget[],bus: EventBus,holding: HoldDrag,water: TapFill,settings: Settings,onTap?: (ray: Ray) => boolean,onRightClick?: (ray: Ray) => void,modal:()=>boolean=()=>false): { step(dt:number):void; readonly stick:{side:number;forward:number}; hit():ProxyHit|null; staffMenu():boolean; interact(target:string,action:string):boolean; active(value:boolean):void; dispose():void } {
  const gestures=new Gestures(),doubleTap=new DoubleTap(),raycaster=new Raycaster(),ndc=new Vector2(),carryPoint=new Vector3(),tapPoint=new Vector3(),rate={yaw:0,pitch:0},stick={side:0,forward:0},middle={x:0,y:0};
  const tapTarget=targets.find(item=>item.id==='tap');
  const pointers=new Map<number,{x:number;y:number;startX:number;startY:number}>(),progressEvent={progress:0};
  let hit:ProxyHit|null=null,enabled=false,x=innerWidth/2,y=innerHeight/2,lastTarget='',catMenu=false,pinch=0,latched=false,filling=false,lastProgress=-1,pendingFloorTap=false,tapReachable=false,touchMode=false,radialX=0,radialY=0;
  // Proxy raycasts reuse one hit. The pie must keep the original point while
  // the pointer travels across the room image to reach its buttons.
  type Selection = Pick<ProxyHit, 'target' | 'point'>;
  let menu: (Selection & { hover: boolean }) | null = null, floorTap: Selection | null = null;
  let overCanvas=false;
  const leave=():void=>{overCanvas=false;};
  const reachable=(pick:Selection|null=hit):boolean=>!!pick&&(pick.target.kind==='floor'?Math.hypot(pick.point.x-player.x,pick.point.z-player.z)<=INTERACTION_REACH:withinReach(player,pick.target));
  const hideMenu=():void=>{if(menu)bus.emit('radial',null);};
  const offMenu=bus.on('radial',value=>{
    catMenu=!!value&&!value.anchor;
    if(!value?.anchor&&menu){
      menu=null;
      if(!gestures.down)gestures.reset();
    }
  });
  const escape=(e:KeyboardEvent):void=>{
    if(e.key==='Escape')hideMenu();
    if(!e.repeat&&e.key.toLowerCase()==='e')staffMenu();
  };
  const staffMenu=():boolean=>{
    if(!enabled||modal()||catMenu||holding.id||document.querySelector('dialog[open]'))return false;
    const person=targets.find(p=>p.id==='maven');
    if(!person||!withinReach(player,person))return false;
    cancel();showMenu({target:person,point:person.box.getCenter(tapPoint)},innerWidth/2,innerHeight/2);
    return !!menu;
  };
  const updateHit=():void=>{ndc.set(x/canvas.clientWidth*2-1,-y/canvas.clientHeight*2+1);raycaster.setFromCamera(ndc,camera);hit=raycastProxies(raycaster.ray,targets,holding.id??'',undefined,player.map.bounds);};
  const isSurface=(target:ProxyTarget):boolean=>target.kind==='floor'||target.id.startsWith('table-');
  const showMenu=(pick:Selection|null=hit,px=x,py=y,hover=false):void=>{
    if(!pick||catMenu||modal())return;
    // A fresh mouse dwell can switch between objects. Explicit taps, including
    // Place, stay pinned while the player crosses other objects to a button.
    if(menu&&(!hover||!menu.hover||menu.target===pick.target))return;
    if(!reachable(pick)){bus.emit('notice',{text:'Move closer to reach this. Tap the floor to walk there, or double-tap a clear spot to jump.'});return;}
    const {target,point}=pick;
    if(target.id==='water-bowl'&&!water.available){
      if(!hover)bus.emit('notice',{text:'The water is fresh. Look for the marker when it needs a refill.'});
      return;
    }
    let actions=target.actions;
    if(isSurface(target)&&holding.id){
      actions=['Place'];
    }else if(holding.id&&(target.id!=='tap'||holding.id!=='water-bowl'))return;
    if(!actions.length)return;
    menu={target,point:point.clone(),hover};
    bus.emit('radial',objectPie(target.id,actions,px,py));
  };
  const release=(pick:Selection|null=hit):boolean=>{
    if(!holding.id)return false;
    const id=holding.id,surface=pick&&reachable(pick)&&isSurface(pick.target)?pick:null;
    const dropX=surface?.point.x??holding.origin.x,dropZ=surface?.point.z??holding.origin.z,nearHome=Math.hypot(dropX-1.4,dropZ+.7)<.65;
    const valid=holding.release(surface?.target.id??'invalid',nearHome?1.4:dropX,nearHome?-.7:dropZ,(surface?.point.y??0)+.08);
    filling=false;latched=false;hideMenu();if(valid&&id==='water-bowl'&&water.returnToStation(holding.position.x,holding.position.z))bus.emit('chore:done',{id:'water'});return valid;
  };
  const midpoint=():{x:number;y:number}=>{const values=[...pointers.values()];return {x:(values[0]!.x+values[1]!.x)/2,y:(values[0]!.y+values[1]!.y)/2};};
  const cancel=():void=>{if(holding.id&&!latched)holding.release('invalid');pointers.clear();stick.side=stick.forward=0;pinch=0;gestures.reset();doubleTap.reset();pendingFloorTap=false;radialX=radialY=0;lastTarget='';hideMenu();};
  const interact=(target:string,action:string):boolean=>{
    const pick=menu;
    if(!enabled||!pick||pick.target.id!==target)return false;
    if(modal()||(target==='water-bowl'&&!water.available)){hideMenu();return false;}
    hideMenu();
    if(!reachable(pick)){bus.emit('notice',{text:'Move closer to reach this.'});return false;}
    if(action==='Pick up'){if(!holding.start(target))return false;latched=true;filling=false;}
    if(action==='Place')return release(pick);
    if(action==='Fill'&&target==='tap'&&holding.id==='water-bowl')filling=true;
    gestures.reset();return true;
  };
  const down=(e:PointerEvent):void=>{
    if(!enabled)return;e.preventDefault();touchMode=e.pointerType==='touch';canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY});x=e.clientX;y=e.clientY;updateHit();lastTarget=hit?.target.id??'';pendingFloorTap=false;hideMenu();
    if(pointers.size===2){const values=[...pointers.values()];pinch=Math.hypot(values[0]!.x-values[1]!.x,values[0]!.y-values[1]!.y);Object.assign(middle,midpoint());}
    const kind=hit?.target.kind??'none';
    gestures.press(kind==='object'&&(!reachable()||modal()||!water.available||!holding.placements.has(hit?.target.id??''))?'none':kind,e.button===2,pointers.size);
    if(gestures.state==='look'||gestures.state==='move')doubleTap.reset();
  };
  const move=(e:PointerEvent):void=>{
    overCanvas=e.pointerType==='mouse';
    const previous=pointers.get(e.pointerId);const dx=e.clientX-(previous?.x??e.clientX),dy=e.clientY-(previous?.y??e.clientY);x=e.clientX;y=e.clientY;if(!enabled)return;updateHit();
    if(previous){previous.x=x;previous.y=y;const state=gestures.move(Math.hypot(x-previous.startX,y-previous.startY),pointers.size);
      if(state==='look'){player.look(dx,dy,touchMode);doubleTap.reset();hideMenu();}
      else if(state==='move'&&pointers.size===2){const centre=midpoint();moveStick(centre.x-middle.x,centre.y-middle.y,stick);doubleTap.reset();hideMenu();}
      else if(state==='radial'){radialX=x-previous.startX;radialY=y-previous.startY;doubleTap.reset();hideMenu();}
      else if(state==='hold'&&!holding.id&&water.available&&!modal()&&reachable()){hideMenu();holding.start(lastTarget);latched=settings.holdToggle;}
      if(pointers.size>1){const values=[...pointers.values()],a=values[0]!,b=values[1]!,next=Math.hypot(a.x-b.x,a.y-b.y);if(pinch)player.lean=Math.max(-.2,Math.min(.3,player.lean+(next-pinch)*.001));pinch=next;}
    }
  };
  const up=(e:PointerEvent):void=>{
    const start=pointers.get(e.pointerId);
    const rightClick=e.button===2&&e.pointerType==='mouse'&&pointers.size===1&&!!start&&Math.hypot(e.clientX-start.startX,e.clientY-start.startY)<=controls.dragThresholdPx;
    if(!enabled)return;const wasDown=gestures.down,state=gestures.state,moved=gestures.moved;pointers.delete(e.pointerId);pinch=0;radialX=radialY=0;stick.side=stick.forward=0;gestures.release();
    if(pointers.size===0&&wasDown&&state!=='look'&&state!=='move'){
      if(state==='hold'&&holding.id&&!latched)release();
      else if(moved>controls.dragThresholdPx)doubleTap.reset();
      else if(onTap?.(raycaster.ray)){doubleTap.reset();hideMenu();}
      else if(hit?.target.kind==='floor'){
        if(doubleTap.tap(x,y,e.timeStamp/1000)){
          // On a slow frame the first tap may already have started a walk.
          hideMenu();
          if(player.companion)player.walkTo(tapPoint.x,tapPoint.z);
          else if(!player.jumpTo(tapPoint.x,tapPoint.z))bus.emit('notice',{text:`Choose a clear floor spot within ${controls.jumpMaxMeters} metres.`});
        }else{
          pendingFloorTap=true;tapReachable=reachable();tapPoint.copy(hit.point);
          floorTap={target:hit.target,point:tapPoint};
        }
      }else if(hit)showMenu();
    }
    if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
    if(rightClick&&wasDown&&state==='look'&&moved<=controls.dragThresholdPx&&onRightClick){x=e.clientX;y=e.clientY;updateHit();onRightClick(raycaster.ray);}
  };
  const wheel=(e:WheelEvent):void=>{if(enabled){e.preventDefault();player.lean=Math.max(-.2,Math.min(.3,player.lean-e.deltaY*.0005));}};
  const context=(e:Event):void=>e.preventDefault();
  canvas.addEventListener('pointerleave',leave);
  canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',cancel);window.addEventListener('blur',cancel);window.addEventListener('keydown',escape);canvas.addEventListener('wheel',wheel,{passive:false});canvas.addEventListener('contextmenu',context);
  return {hit:()=>hit,stick,interact,staffMenu,active(value){enabled=value;cancel();},step(dt){
    if(!enabled)return;gestures.holdMs=settings.holdMs;doubleTap.step(dt);updateHit();
    // A single floor tap walks there; while carrying, a reachable floor tap offers Place instead.
    if(pendingFloorTap&&doubleTap.elapsed>controls.doubleTapSeconds){
      pendingFloorTap=false;
      if(holding.id&&tapReachable)showMenu(floorTap,doubleTap.x,doubleTap.y);
      else if(!player.walkTo(tapPoint.x,tapPoint.z))bus.emit('notice',{text:'There is no clear path to that spot.'});
    }
    const target=overCanvas&&reachable()?hit?.target.id??'':'';
    if(menu&&!reachable(menu))hideMenu();
    if(!gestures.down&&target!==lastTarget){gestures.reset();gestures.target=target?(hit?.target.kind??'none'):'none';lastTarget=target;}
    if((overCanvas||gestures.down)&&!pendingFloorTap&&!catMenu&&gestures.state==='hover'&&gestures.tick(dt)==='menu'){
      showMenu(hit,x,y,!gestures.down);
    }
    // Holding a radial drag keeps turning, so one drag can turn a full circle or sweep the view up and down.
    if(gestures.down&&gestures.state==='radial'&&pointers.size===1){radialRate(radialX,radialY,touchMode,settings.reducedMotion,rate);player.turn(rate.yaw*dt,rate.pitch*dt);}
    if(holding.id){
      const under=filling&&!!tapTarget&&withinReach(player,tapTarget)&&holding.id==='water-bowl';
      if(under)holding.move(layout.tap.x,layout.tap.base+.126,layout.tap.z);else{filling=false;const side=settings.leftHanded?-controls.carrySideMeters:controls.carrySideMeters;carryPoint.set(side,controls.carryHeightMeters-1.6,-controls.carryForwardMeters).applyEuler(camera.rotation);holding.move(player.x+carryPoint.x,1.6+carryPoint.y,player.z+carryPoint.z);}
      const progress=water.step(dt,under);if(under&&progress!==lastProgress){progressEvent.progress=progress;lastProgress=progress;bus.emit('chore:progress',progressEvent);}
    }
  },dispose(){cancel();offMenu();window.removeEventListener('keydown',escape);canvas.removeEventListener('pointerleave',leave);canvas.removeEventListener('pointerdown',down);canvas.removeEventListener('pointermove',move);canvas.removeEventListener('pointerup',up);canvas.removeEventListener('pointercancel',cancel);window.removeEventListener('blur',cancel);canvas.removeEventListener('wheel',wheel);canvas.removeEventListener('contextmenu',context);}};
}
