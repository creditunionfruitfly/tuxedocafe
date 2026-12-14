import { outings, type Outings } from './interaction/outings.ts';
import { createWalkAudio } from './audio/unleashed.ts';
import { activitySounds } from './audio/activity.ts';
import { stationTargets } from './scenes/stations.ts';
import { activities } from './interaction/activities.ts';
import roster from '../data/cats.json' with { type:'json' };
import buildInfo from 'virtual:build-info';
import './ui/styles.css';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Quaternion, Vector3 } from 'three';
import { formatStamp } from './core/build-info.ts';
import { assetUrl } from './core/assets.ts';
import { FixedLoop,FIXED_STEP } from './core/loop.ts';
import { EventBus } from './core/events.ts';
import { cafeDefaults, parseFlags } from './core/flags.ts';
import { watchUpdates } from './core/update-check.ts';
import { SaveStore,browserStorage } from './core/storage.ts';
import { TIER_CONFIG,TierBenchmark,chooseTier,parseTier,probeDevice,residentLod } from './core/tiers.ts';
import { createRenderer } from './render/renderer.ts';
import { waitForGpu } from './render/warmup.ts';
import { mountLookdev } from './scenes/lookdev.ts';
import { createCafe } from './scenes/cafe.ts';
import { Player } from './scenes/player.ts';
import { CatView } from './scenes/cat-view.ts';
import { ROOM } from './scenes/collision.ts';
import { installOrientation } from './input/orientation.ts';
import { installKeys } from './input/keys.ts';
import { installPointer } from './input/pointer.ts';
import { makeProxy } from './interaction/proxies.ts';
import { HoldDrag } from './interaction/hold-drag.ts';
import { TapFill } from './interaction/tap-fill.ts';
import { GuidedTouch } from './interaction/guided.ts';
import { createHand } from './interaction/hand.ts';
import { mountAbout } from './ui/about.ts';
import { mountShell } from './ui/shell.ts';
import { freshVisit,cleanVisit,visitMigrations } from './save/visit.ts';
import { createRng } from './core/rng.ts';
import { loadCast,type Cast,type Resident } from './cats/resident.ts';
import { CloseUp } from './interaction/closeup.ts';
import { mountRadialMenu } from './ui/radial-menu.ts';
import { Jukebox } from './audio/music.ts';
import { AudioMixer } from './audio/mixer.ts';
import { CatPlayer } from './audio/cat-player.ts';
import { CatFoley } from './cats/foley.ts';
import { mountCatCaptions } from './ui/cat-captions.ts';
import { mountMusicPill } from './ui/music-pill.ts';
import { mountTransfer } from './ui/transfer.ts';
import { mountCatView } from './ui/cat-view.ts';
async function boot():Promise<void>{
const body=document.body,bus=new EventBus();
const stage = (label:string):void => {
  if (buildInfo.channel !== 'native') return;
  body.dataset.startup = label;
  const start = document.querySelector<HTMLButtonElement>('#start')!;
  start.textContent = label || (visit.profile ? 'Continue your visit' : 'Step inside');
};
stage('Opening your visit…');
const stamp=document.querySelector<HTMLElement>('#build-stamp');if(stamp)stamp.textContent=formatStamp(buildInfo);
const flags=parseFlags(buildInfo.flags,location.search,console.warn,cafeDefaults);body.dataset.flags=[...flags].join(',');
const study=lookdev==='harness',unleashed=study||flags.has('unleashed');
let trip:Outings|undefined,walkAudio:ReturnType<typeof createWalkAudio>|undefined;
const lifebreather=flags.has('lifebreather'),tranquility=flags.has('tranquility');
let life:ReturnType<typeof activities>|undefined;
let maven:Awaited<ReturnType<typeof import('./interaction/barista.ts').onShift>>|undefined;
let recoveryNotice = '';
const store=new SaveStore(buildInfo.channel,browserStorage(),freshVisit,visitMigrations,text=>{recoveryNotice=text;});
if(!study)await store.open();
const visit=study?freshVisit():cleanVisit(await store.load('visit'));
const save=():Promise<void>=>study?Promise.resolve():store.save('visit',visit);
if(study){
  visit.profile={name:'Fern',pronouns:'',skin:'#bc8165',sleeve:'#46887b'};
  Object.assign(visit.ledger,{cash:100,credited:true,dismissed:true});
  visit.settings.leftHanded=query.get('left')==='1';
  visit.settings.reducedMotion=query.get('reduced')==='1';
  if(query.get('clean')==='1')body.dataset.clean='true';
}
store.onConflict=()=>{
  bus.emit('session',{playing:false});
  const conflict=document.createElement('dialog');conflict.className='glass shop';
  conflict.innerHTML='<h2>A newer visit is open</h2><p>Another tab saved your café. Reload to continue with the latest balance and progress.</p><button class="primary">Reload visit</button>';
  document.body.append(conflict);conflict.oncancel=e=>e.preventDefault();
  conflict.querySelector('button')!.onclick=()=>location.reload();conflict.showModal();
};
if(!study)window.addEventListener('storage',e=>{if(e.key?.endsWith(':visit'))store.current('visit');});
if(!study)watchUpdates(buildInfo,save,reload=>{const button=document.querySelector<HTMLButtonElement>('#update');if(button){button.hidden=false;button.onclick=reload;}});
let rendererReady=false;
const failBoot=(error:unknown):void=>{
  const panel = document.querySelector<HTMLElement>('#unsupported')!;
  if (rendererReady) {
    panel.querySelector('h2')!.textContent = 'The café couldn’t finish loading.';
    panel.querySelector('p')!.textContent = 'Please check your connection and try again. Your saved visit is still here.';
    window.dispatchEvent(new Event('cafe:asset-error'));
  }
  if (buildInfo.channel === 'native') {
    panel.querySelector('p')!.textContent = body.dataset.startup+' '+String(error).slice(0,180);
  }
  panel.querySelector('button')!.onclick = () => location.reload();
  panel.hidden = false;
  body.dataset.ready = 'unsupported';
  console.warn('Café loading failed',error);
};
try {
  stage('Preparing graphics…');
  let redraw=true;
  const canvas=document.querySelector<HTMLCanvasElement>('#view')!,display=createRenderer(canvas),cafe=createCafe(display.renderer,{lifebreather,invalidate:()=>{redraw=true;},timeMinutes:()=>visit.settings.timeMinutes}),{scene,camera}=cafe;
  rendererReady=true;const player=new Player(),holding=new HoldDrag(),water=new TapFill();water.completed=visit.waterDone;
  const targets=stationTargets();
  // The bag and scoop are used in the station close-ups.
  holding.placements.delete('food-bowl');holding.placements.delete('scoop');
  if(lifebreather)targets.push(makeProxy('door',[0,1.11,2.98],[1.2,2.22,.1],['Go outside']));
  const indoor=targets.slice();
  let street:Awaited<ReturnType<typeof import('./scenes/downtown.ts').downtown>>|undefined;
  let loadingStreet=false,previewing=false;
  let soundscape:ReturnType<typeof import('./audio/street.ts').createStreetSound>|undefined;
  const targetMap=new Map(targets.map(target=>[target.id,target]));
  const catView=new CatView(camera),updateLids=mountCatView(bus);
  const radial=mountRadialMenu(bus,()=>visit.settings.holdToggle),keyboard=installKeys(radial.select,()=>!!catView.target||previewing||!!life?.locked()||!!maven?.chat.open);
  const hand=createHand(camera),guided=lifebreather?new GuidedTouch(hand,visit.settings,()=>!!holding.id):undefined;
  const closeup=new CloseUp(bus,()=>visit.settings.reducedMotion,()=>visit.settings.leftHanded,()=>visit.settings.catMode,guided);let cast:Cast|null=null;
  // Any tap on a cat opens its close-up; a tap elsewhere during one steps back out.
  const tapCat=(ray:Parameters<CloseUp['pick']>[0]):boolean=>{if(life?.placing){life.place(ray);return true;}if(street||loadingStreet||holding.id||life?.busy)return false;if(closeup.target){closeup.exit();return true;}const hit=pointer.hit();
    const cat=cast&&closeup.pick(ray,cast.residents,undefined,hit?.target.kind==='object'?ray.origin.distanceTo(hit.point):Infinity);
    if(!cat)return false;if(cat.brain===maven?.shift.cuddle)return true;closeup.enter(cat,{x:player.x,z:player.z});return true;};
  const pointer=installPointer(canvas,camera,player,targets,bus,holding,water,visit.settings,tapCat,ray=>{
    if(street||loadingStreet||life?.busy)return;
    const cat=cast&&closeup.pick(ray,cast.residents,Infinity);if(cat&&cat.brain!==maven?.shift.cuddle)enterCatView(cat);
  },()=>!!life?.busy&&!trip?.active);
  const gl=display.renderer.getContext() as WebGL2RenderingContext,probe=probeDevice(gl),benchmark=new TierBenchmark();
  const override=parseTier(new URLSearchParams(location.search).get('tier')),requestedTier=override??parseTier(visit.settings.tier);
  let tier=requestedTier??(probe.mobile?'phone':'desktop');
  if(requestedTier)display.configure(tier);
  let playing=false,paused=false,benchmarkDone=!!requestedTier,tierReloadPending=false,waitForFinalFrame=false,tierPreference=visit.settings.tier;
  const mixer=new AudioMixer(visit.settings.master);
  const foley=new CatFoley(bus),clearCaptions=mountCatCaptions(bus,visit.settings.captions);
  const head=new Vector3(),orientation=new Quaternion();
  let effects:CatPlayer|undefined;
  const sounds=activitySounds(bus,mixer,visit.settings);
  const stopSounds=():void=>{walkAudio?.stop();sounds.stop();effects?.stopAll();foley.reset();clearCaptions();};
  document.querySelector('#start')!.addEventListener('click',()=>{
    if(!cast||typeof AudioContext==='undefined')return;
    try{
      effects??=new CatPlayer(mixer,TIER_CONFIG[tier].desktop,visit.settings.effects);
      void mixer.context.resume().catch(()=>{});
    }catch{ /* Captions stay available without an audio device. */ }
  });
  bus.on('cat:sound',cue=>{void effects?.play(cue);});
  bus.on('session',value=>{if(!value.playing)stopSounds();soundscape?.mute(!value.playing||paused||document.hidden);});
  window.addEventListener('pagehide',stopSounds);
  let frameTime=0,frameDelta=0,previousDraw=0,drawFrames=0,frameSum=0,continuous=false,contextLost=false;
  let submittedView=false,presentedView=false;
  const syncInput=():void=>{pointer.active(playing&&!paused&&!catView.target&&!previewing&&!loadingStreet&&!life?.locked()&&!maven?.chat.open);keyboard.keys.clear();redraw=true;};
  const enterCatView=(cat:Resident):void=>{
    if(!playing||paused||catView.target||!visit.settings.catMode)return;
    closeup.exit(true);player.park();catView.enter(cat);syncInput();
    bus.emit('cat-view',cat);updateLids(1,cat.brain.blink.sleeping);
  };
  const leaveCatView=():void=>{
    if(!catView.target)return;
    catView.exit();submittedView=presentedView=false;delete body.dataset.catViewReady;bus.emit('cat-view',null);syncInput();
    if(playing)canvas.focus({preventScroll:true});
  };
  bus.on('radial:select',({id})=>{if(id==='cat-view'&&closeup.target)enterCatView(closeup.target);});
  bus.on('cat-view:exit',leaveCatView);
  let previewBuild:string|undefined;
  const preview=(kind:string)=>{
    previewing=true;player.park();syncInput();stopSounds();
    void import('./scenes/perks.ts').then(({previewPerks})=>
      previewPerks(kind.charAt(0).toUpperCase()+kind.slice(1),{...visit.settings,...visit.profile,build:previewBuild}))
      .catch(()=>bus.emit('notice',{text:'Couldn’t load the preview. Try again from Perks.'}))
      .finally(()=>{previewing=false;syncInput();canvas.focus({preventScroll:true});});
  };
  bus.on('radial:select',({id})=>{
    if(!lifebreather||!id.startsWith('perk:')||!closeup.target||previewing)return;
    const resident=closeup.target.id;
    previewBuild=roster.cats.find(c=>c.id===resident)?.model.build;
    closeup.exit();player.park();
    if(life)life.select(id.slice(5),resident);else preview(id.slice(5));
  });
  let pendingFrame:WebGLSync|null=null;
  const releaseFrame=():void=>{
    if(pendingFrame&&!contextLost)gl.deleteSync(pendingFrame);
    pendingFrame=null;
  };
  let ended=false;
  const markReady=():void=>{
    if(life&&flags.has('maven')){
      const host={tier,player,cafe,cast,bus,visit,life,mixer,sync:syncInput,staffMenu:pointer.staffMenu};
      void import('./interaction/barista.ts').then(mod=>mod.onShift(host)).then(loaded=>{
        if(ended){loaded.dispose();return;}
        maven=loaded;indoor.push(loaded.proxy);
        if(!street){targets.push(loaded.proxy);player.passage=loaded.shift.passage;}
        redraw=true;
      }).catch(()=>{body.dataset.maven='unavailable';});
    }
    const start=document.querySelector<HTMLButtonElement>('#start')!;
    stage('');
    start.disabled=false;start.setAttribute('aria-busy','false');body.dataset.ready='true';
    if(study)start.click();
  };
  const forwardVector=new Vector3(),focusPoint=new Vector3(),patron={x:0,z:0};
  const loop=new FixedLoop(dt=>{
    if(document.hidden||contextLost||trip?.paused||(!playing&&trip?.active))return;
    guided?.restore();hand.step(dt);
    if(playing&&!previewing&&!loadingStreet){
      if(maven){
        const bowl=holding.placements.get('water-bowl')!;
        maven.step(dt,!!street,holding.id==='water-bowl'||bowl.x!==1.4||bowl.z!==-.7);
      }
      life?.step(dt);
    }
    patron.x=player.x;patron.z=player.z;
    cast?.step(dt,playing&&!street&&!life?.seated.active?patron:null);closeup.step(dt,patron);body.dataset.closeup=closeup.target?.id??'';
    if(playing)trip?.step(dt);
    if(guided)body.dataset.touchZone=guided.contact??'';
    if(cast?.encounters)body.dataset.encounter=cast.encounters.summary;
    if(playing&&cast&&!previewing&&(!street||trip?.active))foley.step(dt,street?trip!.voices:cast.residents);
    if(!playing||catView.target||loadingStreet||previewing||life?.locked()||maven?.chat.open)return;
    const k=keyboard.keys;const stick=pointer.stick;if(!closeup.target)player.step(dt,Math.max(-1,Math.min(1,Number(k.has('d'))-Number(k.has('a'))+stick.side)),Math.max(-1,Math.min(1,Number(k.has('w'))-Number(k.has('s'))+stick.forward)));player.steer(dt,Number(k.has('arrowleft'))-Number(k.has('arrowright')),Number(k.has('arrowup'))-Number(k.has('arrowdown')));
    pointer.step(dt);patron.x=player.x;patron.z=player.z;bus.emit('player',patron);body.dataset.player=`${player.x.toFixed(2)},${player.z.toFixed(2)}`;
    body.dataset.carry=holding.id??'';body.dataset.look=`${player.yaw.toFixed(3)},${player.pitch.toFixed(3)},${player.lean.toFixed(3)}`;
    if(street)return;
    for(const [id,placed] of holding.placements){
      const p=holding.id===id?holding.position:placed,model=cafe.object(id),proxy=targetMap.get(id);
      if(proxy){proxy.box.min.set(p.x-.25,p.y-.08,p.z-.25);proxy.box.max.set(p.x+.25,p.y+.18,p.z+.25);}
      if(model){const follow=holding.id===id?1:.35;model.position.x+=(p.x-model.position.x)*follow;model.position.y+=(p.y-.08-model.position.y)*follow;model.position.z+=(p.z-model.position.z)*follow;}
    }
  },alpha=>{
    if(previewing)return;
    if(street)trip?.resident?.render(alpha);
    else if(cast)for(const cat of cast.residents)cat.render(alpha);
    if(!street)maven?.render(alpha);
    const watched=catView.target,aspect=canvas.clientWidth/Math.max(canvas.clientHeight,1);
    const blink=watched?.brain.blink,closed=blink?.closed(alpha*FIXED_STEP)??0;
    if(watched){
      catView.render(frameDelta,aspect,visit.settings.reducedMotion);
      const eyes=catView.camera.position;cafe.updateLighting(eyes.x,eyes.y,eyes.z);
      updateLids(presentedView?closed:1,watched.brain.blink.sleeping);
    }else{
      camera.position.set(player.previousX+(player.x-player.previousX)*alpha,1.6,player.previousZ+(player.z-player.previousZ)*alpha);player.orientation(camera.quaternion);
      // Leaning never pushes the near plane through a wall when the patron faces it.
      forwardVector.set(0,0,-player.lean).applyQuaternion(camera.quaternion);camera.position.add(forwardVector);if(street)street.clamp(camera,player.x,player.z);else{camera.position.x=Math.max(ROOM.minX+.1,Math.min(ROOM.maxX-.1,camera.position.x));camera.position.z=Math.max(ROOM.minZ+.1,Math.min(ROOM.maxZ-.1,camera.position.z));}closeup.apply(camera);camera.aspect=aspect;camera.updateProjectionMatrix();camera.updateMatrixWorld();
    }
    maven?.frame(frameDelta,!watched&&!street&&!life?.seated.active&&!closeup.target&&!life?.aiming&&!life?.placing);
    if(life?.seated.active){life.seated.render(camera,aspect,alpha);updateLids(life.seated.blink,false);cafe.updateLighting(camera.position.x,camera.position.y,camera.position.z);}
    life?.project(playing&&!street&&!watched&&!closeup.target);
    if(!trip?.render(playing?frameDelta:0))hand.update(playing&&!watched&&!life?.seated.active,!!holding.id||!!life?.aiming,visit.settings.leftHanded);
    if(effects&&cast)for(const cat of cast.residents){
      if(!effects.tracking(cat.id))continue;
      // Keep the resident's own voice centered when watching through its eyes.
      if(cat===watched)head.set(0,0,-.1);
      else{cat.eyes(head,orientation);head.applyMatrix4((watched?catView.camera:camera).matrixWorldInverse);}
      effects.position(cat.id,head.x,head.y,head.z);
    }
    const subject=trip?.resident?.root??closeup.target?.root;
    if(subject){focusPoint.copy(subject.position);focusPoint.y+=.24*subject.scale.x;focusPoint.applyMatrix4(camera.matrixWorldInverse);}
    if(contextLost)return;
    // Keep input and the fixed step running while the GPU finishes a paced frame.
    if(pendingFrame&&gl.clientWaitSync(pendingFrame,0,0)===gl.TIMEOUT_EXPIRED){redraw=true;return;}
    releaseFrame();
    if(watched&&blink?.sleeping&&closed===1){
      // A fully closed eye doesn't need a world draw; simulation keeps running behind it.
      submittedView=presentedView=false;delete body.dataset.catViewReady;previousDraw=0;return;
    }
    if(watched&&submittedView&&!presentedView){
      // Do not reveal the patron's last framebuffer during a paced camera handoff.
      presentedView=true;body.dataset.catViewReady='true';updateLids(closed,watched.brain.blink.sleeping);
    }
    if(!benchmarkDone){
      // Sample completed frames, so queued submissions cannot inflate the benchmark.
      const result=benchmark.update(frameTime);
      if(result!==null){
        const selected=chooseTier(probe,result);
        body.dataset.benchmarkMs=result.toFixed(1);
        // The streamed cast already has the low meshes bound to its skeletons.
        if(!lifebreather&&cast&&residentLod(tier)!==residentLod(selected)){
          tierReloadPending=true;const url=new URL(location.href);url.searchParams.set('tier',selected);location.replace(url.href);return;
        }
        benchmarkDone=true;continuous=playing||!!cast?.residents.length;
        if(selected!==tier){tier=selected;display.configure(tier);waitForFinalFrame=true;previousDraw=0;}
      }
    }
    const elapsed=previousDraw&&continuous?frameTime-previousDraw:0;
    if(elapsed>0)display.adapt(elapsed);
    previousDraw=frameTime;
    if(street){
      if(trip?.resident)cast?.view?.(camera,cafe.lightHand,playing,tier,trip.resident);
      street.frame(frameDelta,cafe.daylight,visit.settings.reducedMotion);
      soundscape?.update(camera,street.cars,visit.settings.effects);
      body.dataset.traffic=street.cars[0]!.node.position.x.toFixed(2);
    }else{
      cast?.view?.(watched?catView.camera:camera,cafe.lightHand,playing,tier,trip?.resident??closeup.target);
      cafe.updateShadows(tier);
    }
    display.render(street?.world??scene,watched?catView.camera:camera,watched?1.8:life?.seated.active?life.seated.focus:subject?-focusPoint.z:undefined);
    if(watched)submittedView=true;
    // Keep the cast (including its title-screen idle) from queuing draws ahead of input.
    if(!benchmarkDone||cast?.residents.length||(tier==='low'&&playing)){
      pendingFrame=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
      if(pendingFrame)gl.flush();
    }
    body.dataset.drawCalls=String(display.renderer.info.render.calls);body.dataset.triangles=String(display.renderer.info.render.triangles);body.dataset.shaderPrograms=String(display.renderer.info.programs?.length??0);
    if(elapsed>0){
      frameSum+=elapsed;
      if(++drawFrames%60===0){body.dataset.frameMs=(frameSum/60).toFixed(1);frameSum=0;}
    }
    if(benchmarkDone&&!body.dataset.ready){
      if(waitForFinalFrame){
        // The selected tier can submit a different shader and framebuffer on its first draw.
        body.dataset.ready='warming';void waitForGpu(gl).then(markReady,failBoot);
      }else markReady();
    }
  });
  bus.on('session',value=>{playing=value.playing;if(!playing)leaveCatView();syncInput();});
  bus.on('settings',value=>{if(!value.catMode)leaveCatView();if(value.tier!==tierPreference){tierPreference=value.tier;const url=new URL(location.href);if(value.tier==='auto')url.searchParams.delete('tier');else url.searchParams.set('tier',value.tier);void save().then(()=>location.assign(url.href));}player.reducedMotion=value.reducedMotion;redraw=true;});
  bus.on('clock:change',()=>cafe.refreshClock());
  bus.on('profile',profile=>hand.customize(profile.skin,profile.sleeve));
  bus.on('player',({x,z})=>{if(!street)cafe.updateLighting(x,1.3,z);});
  async function loadStreet(){
    const [exterior,audio]=await Promise.all([import('./scenes/downtown.ts'),import('./audio/street.ts').catch(()=>undefined)]);
    const block=await exterior.downtown(tier,display.renderer);
    if(audio&&typeof AudioContext!=='undefined'){
      try{soundscape??=audio.createStreetSound(mixer);}catch{ /* A silent visit still works. */ }
    }
    return block;
  }
  function switchScene(block?:NonNullable<typeof street>){
    stopSounds();
    if(!block){
      soundscape?.leave(visit.settings.effects);scene.add(camera);street?.dispose();
      targets.splice(0,targets.length,...indoor);delete body.dataset.traffic;
    }else{
      block.world.add(camera);
      soundscape?.mute(document.hidden);soundscape?.enter(visit.settings.effects);
      targets.splice(0,targets.length,makeProxy('door',[0,1.11,0],[1.2,2.22,.20],['Go inside']));
    }
    street=block;cafe.indoors(!street);player.relocate(street?.map);
    player.passage=street?undefined:maven?.shift.passage;maven?.reset();
    if(!street)maven?.chat.remember('street');
    body.dataset.location=street?'downtown':'cafe';
  }
  async function crossDoor(){
    if(loadingStreet||holding.id||!playing||closeup.target||life?.busy||maven?.chat.open)return;
    loadingStreet=true;pointer.active(false);player.park();
    try{
      if(street)switchScene();
      else{
        bus.emit('notice',{text:'Opening the courtyard…'});
        const block=await loadStreet();
        if(!playing||paused){block.dispose();return;}
        switchScene(block);
      }
      bus.emit('notice',{text:street?'Linden Row · Turn around to return to the café.':'Welcome back to the café.'});
    }catch(error){
      console.warn('Courtyard unavailable',error);
      bus.emit('notice',{text:'The courtyard couldn’t load. Try the door again in a moment.'});
    }finally{loadingStreet=false;syncInput();}
  }
  bus.on('action',({target,action})=>{
    if(!pointer.interact(target,action))return;
    if(target==='maven'){maven?.interact(action);return;}
    if(target==='door'){if(trip?.active)trip.stop();else void crossDoor();return;}
    body.dataset.lastAction=`${target}:${action}`;
    if(life&&target!=='water-bowl'&&target!=='tap'&&action!=='Place'){life.action(target);return;}
    if(action==='Place'){if(!water.filled&&!visit.waterDone)bus.emit('notice',{text:'Bring the blue bowl to the tap to fill it.'});return;}
    if(action==='Pick up'){bus.emit('notice',{text:'Carrying. Walk to the tap, choose Fill, then return to the mat and choose Place.'});}
    else if(action==='Fill')bus.emit('notice',{text:target==='tap'&&holding.id==='water-bowl'?'Filling. Stay close to the tap until the bowl is full.':target==='water-bowl'?'Pick up the blue bowl and carry it to the tap.':'The water tap is ready. Bring the blue bowl here.'});
    else if(action==='Clean')bus.emit('notice',{text:'This station is tidy. Staff keep every cat comfortable.'});else bus.emit('notice',{text:'A lovely spot for a quiet cup.'});
  });
  const jukebox=new Jukebox(visit.settings.music,mixer,undefined,visit.settings.soundfont);
  let obscured = false, blurred = false;
  const syncPause = ():void => {
    const wasPaused = paused;
    paused = obscured || blurred || contextLost;
    soundscape?.mute(paused || !playing);
    if (paused !== wasPaused) {
      if (paused) {
        stopSounds();
        maven?.reset();
        void save();
      }
      if ((effects || jukebox.playing) && typeof AudioContext !== 'undefined') {
        void (paused ? mixer.context.suspend() : mixer.context.resume()).catch(()=>{});
      }
    }
    loop.paused = paused;
    loop.reset();
    frameTime = previousDraw = 0;
    syncInput();
  };
  installOrientation(value => { obscured = value; syncPause(); });
  if (buildInfo.channel === 'native') {
    window.addEventListener('blur', () => { blurred = true; syncPause(); });
    window.addEventListener('focus', () => { blurred = false; syncPause(); });
  }
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();contextLost=true;syncPause();releaseFrame();
    submittedView=presentedView=false;delete body.dataset.catViewReady;
    bus.emit('notice',{text:'Graphics paused. Waiting for your device to restore the café…'});
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    contextLost=false;syncPause();bus.emit('notice',{text:'The café is ready again.'});
  });
  mountShell(bus,visit,save,tranquility);mountAbout(buildInfo);
  if (!study) mountTransfer(store,visit);
  if (recoveryNotice) bus.emit('notice',{text:recoveryNotice});
  mountMusicPill(jukebox);
  bus.on('settings',value=>{
    mixer.setVolume(value.master);effects?.setVolume(value.effects);void jukebox.setVolume(value.music);
    const selected = value.soundfont;
    void jukebox.setSoundfont(selected).catch(error=>{
      console.warn('SoundFont could not load',error);
      if(visit.settings.soundfont !== selected)return;
      visit.settings.soundfont=jukebox.soundfont;
      document.querySelector<HTMLSelectElement>('[name="soundfont"]')!.value=jukebox.soundfont;
      void save();bus.emit('notice',{text:'That SoundFont could not load. Please try again.'});
    });
  });
  stage('Opening the café…');
  const roomReady=cafe.load(tier),handLoader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const loadResidents=async():Promise<Cast|undefined>=>{
    if(!lifebreather&&!flags.has('cats'))return;
    stage('Waking the regulars…');
    try{return await loadCast(tier,createRng('cafe'),display.renderer,lifebreather);}
    catch(error){console.warn('The cats could not load',error);if(lifebreather)throw error;return;}
  };
  // Ultra can decode the cast while its independent room-lighting worker traces.
  const [,gltf,loadedCast]=await Promise.all([roomReady,handLoader.loadAsync(assetUrl('art/hand.glb')),tier==='ultra'?loadResidents():roomReady.then(loadResidents)]);
  if(body.dataset.lighting==='baked-fallback')bus.emit('notice',{text:'Ultra lighting could not start. The café is using baked lighting.'});
  cafe.lightHand(gltf.scene);hand.setModel(gltf.scene,gltf.animations);if(visit.profile)hand.customize(visit.profile.skin,visit.profile.sleeve);
  cast=loadedCast??null;
  if(cast){
    for(const cat of cast.residents){scene.add(cat.root);cat.render(0);}
    cafe.setResidents(cast.residents);cafe.updateShadows();body.dataset.cats=cast.residents.map(cat=>cat.id).join(',');
  }
  if(unleashed&&tranquility){
    walkAudio=createWalkAudio(bus,mixer,visit.settings,jukebox);
    trip=outings({cast,study,cafe,bus,player,visit,hand,audio:walkAudio,save,sync:syncInput,
      load:loadStreet,switchScene,canEnter:()=>playing&&!contextLost&&!paused&&!document.hidden&&(study||store.current('visit'))});
  }
  if(tranquility)life=activities({outings:trip,cafe,bus,player,cast,visit,save,hand:hand.group,handModel:gltf.scene,clips:gltf.animations,
    canvas,water,holding,sync:syncInput,preview,outside:()=>!!street||loadingStreet});
  if(study&&trip){
    const studio=(await import('./scenes/walk-studio.ts')).walkStudio(query,player);
    trip.inspect(studio);
    document.getElementById('start')!.addEventListener('click',()=>{
      if(studio.selected)void trip?.begin(studio.selected);else life?.select('harness');
    },{once:true});
  }
  // The first render skips the hidden hand. Compile every scene material before
  // input starts so the first reach cannot stall hover dwell or a floor tap.
  stage('Preparing lighting…');
  await display.compileAsync(scene,camera);
  // render() submits work; a fence also waits for the first GPU pipeline/draw.
  // Otherwise a fast click can enter play while that first frame is still cold.
  camera.aspect=canvas.clientWidth/Math.max(canvas.clientHeight,1);camera.updateProjectionMatrix();
  camera.updateMatrixWorld();cast?.view?.(camera,cafe.lightHand,false,tier);
  stage('Drawing the café…');
  display.render(scene,camera);await waitForGpu(gl);body.dataset.gpuReady='true';
  stage('Checking frame rate…');
  display.renderer.setAnimationLoop(time=>{
    if(tierReloadPending || contextLost)return;
    if (body.dataset.phase === 'welcome') {
      if (frameTime) { frameTime = previousDraw = 0; loop.reset(); }
      return;
    }
    continuous=!benchmarkDone||playing||!!cast?.residents.length;
    if(!continuous&&!redraw){if(previousDraw){previousDraw=0;loop.reset();}return;}
    redraw=false;frameDelta=frameTime&&!paused?Math.min(.1,Math.max(0,(time-frameTime)/1000)):0;frameTime=time;loop.frame(time);
  });
  window.addEventListener('pagehide',event=>{releaseFrame();void save();if(!event.persisted){ended=true;trip?.dispose();maven?.dispose();sounds.dispose();soundscape?.dispose();street?.dispose();life?.dispose();cast?.dispose();hand.dispose();cafe.dispose();}});
} catch(error) {
  failBoot(error);
}

}
const query=new URLSearchParams(location.search),lookdev=query.get('lookdev');
if(query.get('listen')==='cat')await (await import('./audio/listen-cat.ts')).mountCatListen();
else if(lookdev==='maven')await (await import('./scenes/maven-studio.ts')).studio(query);
else if(lookdev==='perks'){
  document.querySelector<HTMLElement>('#title-screen')!.hidden=true;
  document.body.dataset.phase='lookdev';
  await (await import('./scenes/perks.ts')).previewPerks(query.get('perk')??'coffee',{
    standalone:true,reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,leftHanded:false,
  });
}
else if(lookdev&&lookdev!=='harness')await mountLookdev(lookdev);else await boot();
