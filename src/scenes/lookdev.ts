import { bindExpressions, loadExpressions } from '../cats/expressions.ts';
import { AnimationMixer,Box3,Color,DirectionalLight,HemisphereLight,Mesh,MeshStandardMaterial,PerspectiveCamera,PlaneGeometry,Scene,Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { addSilhouette } from '../cats/duchess-fur.ts';
import { applyResidentBuild, residentLod } from '../cats/resident.ts';
import { applyResidentTextures, loadResidentTextures } from '../cats/surfaces.ts';
import { assetUrl,siteUrl } from '../core/assets.ts';
import { parseTier } from '../core/tiers.ts';
import { createRenderer } from '../render/renderer.ts';
import { createCafe } from './cafe.ts';
import { installOrientation } from '../input/orientation.ts';
import { sampleDaylight } from '../render/daylight.ts';
import { details, inspectionView, reviewHour, selector, streetView, streetViews } from './inspection.ts';
const ASSETS={street:'art/env_sidewalk.glb',cat:'art/cats/cat_placeholder_lod0.glb',hand:'art/hand.glb',cafe:'art/env_cafe.glb'} as const;
const RESIDENTS={mochi:'Mochi',biscuit:'Biscuit',clementine:'Clementine',duchess:'Duchess',juniper:'Juniper',pepper:'Pepper',pixel:'Pixel',waffles:'Waffles'} as const;
function isResident(value:string|null):value is keyof typeof RESIDENTS{
 return value!==null&&Object.hasOwn(RESIDENTS,value);
}
/** Explicit public asset whitelist: diagnostic URLs never become arbitrary fetches. */
export function lookdevAsset(value:string):keyof typeof ASSETS|null{return value==='street'||value==='cat'||value==='hand'||value==='cafe'?value:null;}
export async function mountLookdev(value:string):Promise<void>{
 const asset=lookdevAsset(value);if(!asset)throw new Error('Use ?lookdev=cat, hand, street or cafe.');
 document.querySelector('#title-screen')?.setAttribute('hidden','');document.querySelector('.top-settings')?.setAttribute('hidden','');document.body.dataset.phase='lookdev';
 const params=new URLSearchParams(location.search),tier=parseTier(params.get('tier'))??'desktop';
 const id=params.get('cat');
 const resident=asset==='cat'&&isResident(id)?id:null;
 const tabby=resident==='biscuit'||resident==='pepper';
 const waffles=resident==='waffles';
 const clementine=resident==='clementine';
 const duchess=resident==='duchess';
 const studio=resident!==null;
 const display=createRenderer(document.querySelector<HTMLCanvasElement>('#view')!);display.configure(tier);
 let scene:Scene,camera:PerspectiveCamera,bones=0,orbit:OrbitControls|undefined,framePending=false;
 const controls=document.createElement('div');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 let live=false, tick:((dt:number)=>void)|undefined, previous=0;
 if(asset==='street'){
  const street=await (await import('./downtown.ts')).downtown(tier,display.renderer);
  scene=street.world;camera=new PerspectiveCamera(58,1,.04,140);
  orbit=new OrbitControls(camera,display.renderer.domElement);
  function frame(view:string|null){
   const [x,y,z,a,b,c]=streetView(view);
   camera.position.set(x,y,z);orbit!.target.set(a,b,c);orbit!.update();redraw();
  }
  let state=sampleDaylight(new Date(2026,5,21),.18,reviewHour(params.get('time')));
  controls.append(selector('Street viewpoint',Object.keys(streetViews),params.get('view')??'east',frame),
   selector('Local time',['06:00','12:00','17:00','18:00','18:30','00:00'],params.get('time')??'12:00',time=>{
    state=sampleDaylight(new Date(2026,5,21),.18,reviewHour(time));street.frame(0,state,reduced);redraw();
   }));
  frame(params.get('view'));street.frame(0,state,reduced);
  live=!reduced&&params.get('play')!=='0';
  tick=dt=>street.frame(dt,state,reduced);
  window.addEventListener('pagehide',event=>{if(!event.persisted)street.dispose();});
 }else if(asset==='cafe'){
  const view=params.get('view'),exterior=view==='outdoor';
  const cafe=createCafe(display.renderer,{invalidate:redraw,lifebreather:true});await cafe.load(tier);scene=cafe.scene;camera=cafe.camera;
  if(view==='window'||exterior){
   if(exterior)camera.position.set(1.55,1.18,-5.52);
   else camera.position.set(-.6,1.44,-1.28);
   const target=exterior?new Vector3(1.98,2.48,-8.12):new Vector3(1.6,1.52,-5);
   camera.lookAt(target);orbit=new OrbitControls(camera,display.renderer.domElement);orbit.target.copy(target);orbit.update();
   cafe.updateLighting(camera.position.x,camera.position.y,camera.position.z);
  }
  window.addEventListener('pagehide',event=>{if(!event.persisted)cafe.dispose();});
 }
 else{
  scene=new Scene();scene.background=new Color('#d7e5df');camera=new PerspectiveCamera(45,1,.01,30);
  scene.add(new HemisphereLight(0xffffff,0x8c7d6a,1.8));const key=new DirectionalLight(0xffefda,2.3);key.position.set(2,4,3);scene.add(key);
  const floor=new Mesh(new PlaneGeometry(6,6),new MeshStandardMaterial({color:'#bacdc1',roughness:.9}));floor.rotation.x=-Math.PI/2;floor.position.y=clementine?-.003:-.015;scene.add(floor);
  if(studio){
   const rim=new DirectionalLight(0xe9edff,1.35);
   rim.position.set(-3,2,-3);scene.add(rim);
   key.position.set(1.6,3,2.7);key.color.set('#fff7ef');
   key.castShadow=true;key.shadow.mapSize.set(1024,1024);
   Object.assign(key.shadow.camera,{left:-.6,right:.6,top:.6,bottom:-.6,near:.1,far:6});
   key.shadow.normalBias=.003;
   floor.receiveShadow=true;
   if(tabby||waffles||clementine||duchess){
    key.intensity=1.9;
    key.color.set('#fff9f3');
    rim.intensity=waffles||clementine ? 1.4 : 1.05;
    if(waffles||clementine)rim.color.set('#f3f4ff');
   }
  }
  const loader=new GLTFLoader();loader.setMeshoptDecoder(MeshoptDecoder);
  const pose=params.get('clip')??(params.get('pose')==='walk'?'cat.loco.walk':'rest');
  const inspector=resident && (params.has('clip') || details.some(v=>v===params.get('view')));
  const [gltf,[textures],clips,social,expressions]=await Promise.all([
   loader.loadAsync(assetUrl(resident?`art/cats/cat_master_${residentLod(tier)}.glb`:ASSETS[asset])),
   resident?loadResidentTextures([resident],tier,display.renderer):[],
   inspector||pose!=='rest'?loader.loadAsync(assetUrl('art/cats/cat_anims.glb')):undefined,
   inspector?loader.loadAsync(assetUrl('art/cats/cat_social.glb')):undefined,
   inspector?loadExpressions():null,
  ]);
  if(resident)applyResidentBuild(gltf.scene,resident);
  const mixer=new AnimationMixer(gltf.scene);
  const animations=[...clips?.animations??[],...social?.animations??[]];
  const express=bindExpressions(gltf.scene,expressions);
  let expressionTime=0,duration=1,current='rest';
  const setPose=(name:string)=>{
   mixer.stopAllAction();
   const clip=animations.find(c=>c.name===name);
   const cue=expressions?.expressions.find(e=>e.name===name);
   current=clip?.name??cue?.name??'rest';
   duration=clip?.duration??cue?.durationS??1;
   const t=Number(params.get('phase')??.34);
   expressionTime=duration*(Number.isFinite(t)?Math.max(0,Math.min(.999,t)):.34);
   if(clip){mixer.clipAction(clip).play();mixer.setTime(expressionTime);}
   express(current,expressionTime);
   document.body.dataset.clip=current;redraw();
  };
  setPose(pose);
  scene.add(gltf.scene);
  gltf.scene.traverse(node=>{
   if(node.type==='Bone')bones++;
   if(resident&&textures&&node instanceof Mesh&&node.material instanceof MeshStandardMaterial){
    node.frustumCulled=false;
    node.castShadow=studio&&!node.material.transparent;
    node.material=node.material.clone();
    applyResidentTextures(node,node.material,textures,resident);
   }
  });
  if(resident&&textures&&params.get('guards')!=='0')addSilhouette(gltf.scene,tier,textures.body,resident);
  if(clementine||duchess)gltf.scene.updateMatrixWorld(true);
  const bounds=new Box3().setFromObject(gltf.scene),center=bounds.getCenter(new Vector3()),size=bounds.getSize(new Vector3());
  const aspect=innerWidth/innerHeight;
  let distance=Math.max(size.x,size.y,size.z)*1.9;
  const eyeL=gltf.scene.getObjectByName('eye_L'),eyeR=gltf.scene.getObjectByName('eye_R');
  const view=params.get('view');
  if(resident&&view==='face'&&eyeL&&eyeR){
   eyeL.getWorldPosition(center).lerp(eyeR.getWorldPosition(new Vector3()),.5);
   distance=clementine ? .136 * Math.max(1,.99/aspect) : waffles ? .193 * Math.max(1,.96/aspect) : .18;
   const offset=new Vector3(tabby ? .038 : waffles ? .018 : 0,tabby ? .018 : clementine ? .004 : .012,distance);
   camera.position.copy(center).add(offset);
  }else if(duchess&&view==='chest'){
   center.set(0,.235,.15);
   distance=.44*Math.max(1,1.14/aspect);
   camera.position.copy(center).add(new Vector3(.082,.027,distance));
  }else if(duchess&&view==='tail'){
   center.set(0,.17,-.259);
   distance=.42*Math.max(1,1.19/aspect);
   camera.position.copy(center).add(new Vector3(distance,.071,-distance*.59));
  }else if(clementine&&view==='chest'){
   center.set(0,.092,.064);
   distance=.33*Math.max(1,.89/aspect);
   camera.position.copy(center).add(new Vector3(.032,.018,distance));
  }else if(clementine&&view==='back'){
   distance*=.66*Math.max(1,1.11/aspect);
   camera.position.copy(center).add(new Vector3(-distance*.52,distance*.86,-distance*.70));
  }else if(clementine&&view==='belly'){
   center.set(0,.110,-.022);
   distance=.40*Math.max(1,1.18/aspect);
   camera.position.copy(center).add(new Vector3(distance,-.094,distance*.49));
  }else if((resident==='pepper'||waffles)&&view==='chest'){
   center.set(0,waffles ? .196 : .241,waffles ? .102 : .138);
   distance=waffles ? .60 * Math.max(1,.92/aspect) : .40;
   camera.position.copy(center).add(new Vector3(.059,.014,distance));
  }else if(waffles&&view==='belly'){
   center.set(0,.187,-.045);
   distance=.59*Math.max(1,1.22/aspect);
   camera.position.copy(center).add(new Vector3(distance,-.067,distance*.68));
  }else if(tabby&&view==='shoulders'){
   center.set(0,.23,-.032);
   distance*=.74;
   camera.position.copy(center).add(new Vector3(distance*.12,distance,distance*.22));
  }else if(tabby){
   distance*=.66;
   camera.position.copy(center).add(new Vector3(distance,distance*.26,distance*(resident==='pepper'?.57:.45)));
  }else if(clementine){
   distance*=.62*Math.max(1,1.31/aspect);
   camera.position.copy(center).add(new Vector3(distance*.74,distance*.32,distance*.92));
  }else if(waffles||duchess){
   distance*=.59*Math.max(1,1.31/aspect);
   camera.position.copy(center).add(new Vector3(distance*.83,distance*.29,distance*.87));
  }else if(resident==='pixel'){
   distance*=.65;
   camera.position.copy(center).add(new Vector3(distance,distance*.24,distance*.55));
  }else camera.position.copy(center).add(new Vector3(distance*.8,distance*.45,distance));
  camera.lookAt(center);orbit=new OrbitControls(camera,display.renderer.domElement);orbit.target.copy(center);orbit.minDistance=distance*.45;orbit.maxDistance=distance*4;orbit.update();
  if(inspector){
   let view=params.get('view')??'turntable',angle=Number(params.get('angle'))||0;
   const focus=()=>{
    floor.visible=view!=='underside';
    inspectionView(camera,orbit!,gltf.scene,view,angle);redraw();
   };
   const range=document.createElement('input');
   range.type='range';range.min='0';range.max='345';range.step='15';range.value=String(angle);
   range.setAttribute('aria-label','Turntable degrees');
   range.addEventListener('input',()=>{angle=Number(range.value);focus();});
   controls.append(selector('Detail',details,view,v=>{view=v;focus();}),range,
    selector('Animation',['rest',...animations.map(a=>a.name),...expressions?.expressions.map(e=>e.name)??[]],pose,setPose));
   live=!reduced&&(params.get('play')==='1'||(params.has('clip')&&params.get('play')!=='0'));
   tick=dt=>{
    mixer.update(dt);expressionTime=(expressionTime+dt)%duration;express(current,expressionTime);
    orbit!.autoRotate=view==='turntable'&&document.body.dataset.clip==='rest';
    if(orbit!.autoRotate)orbit!.update(dt);
   };
   focus();
  }
 }
 const subject=asset==='street'?'Linden Row':resident?RESIDENTS[resident]:asset==='cat'?'65-bone capsule rig diagnostic':asset==='hand'?'Wrist-rigged hand':'Café environment';
 const label=document.createElement('aside');label.id='lookdev-status';label.className='glass hud-card';label.style.top='100px';label.textContent=`${subject} · ${document.body.dataset.tier} · drag to inspect`;
 const links=document.createElement('p');for(const name of Object.keys(ASSETS)){const link=document.createElement('a');link.href=siteUrl(`?lookdev=${name}&tier=${document.body.dataset.tier}`);link.textContent=`${name}  `;links.append(link);}label.append(links);
 if(tick){
  const play=document.createElement('button');play.type='button';play.textContent=live?'Pause':'Play';
  play.onclick=()=>{live=!live;play.textContent=live?'Pause':'Play';if(orbit)orbit.autoRotate=false;redraw();};
  const switchSubject=(key:string)=>(value:string)=>{
   params.set(key,value);location.assign(siteUrl('?'+params.toString()));
  };
  if(resident)controls.prepend(selector('Resident',Object.keys(RESIDENTS),resident,switchSubject('cat')));
  controls.append(selector('Render tier',['low','phone','mobile-high','desktop','high','ultra'],tier,switchSubject('tier')),play);
  for(const field of controls.querySelectorAll('input,select'))(field as HTMLElement).style.width='auto';
  play.className='icon-button';
  label.append(controls);
  links.hidden=true;
  document.querySelector('footer')?.setAttribute('hidden','');
  label.style.cssText='position:fixed;inset:auto auto 12px 12px;width:fit-content;max-width:calc(100% - 24px);padding:10px 14px;pointer-events:auto;font-size:12px;font-weight:600';
  controls.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:5px';
 }
 if(params.get('hud')==='0')label.hidden=true;
 document.body.append(label);document.body.dataset.bones=String(bones);
 installOrientation(()=>{});
 function redraw():void{
  if(!scene||!camera||framePending)return;
  framePending=true;
  requestAnimationFrame(now=>{
   if(live)tick?.(previous?Math.min(.05,(now-previous)/1000):0);
   previous=now;framePending=false;
   camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
   display.render(scene,camera,orbit?.getDistance());
   if(live)redraw();
   document.body.dataset.ready='true';
   document.body.dataset.drawCalls=String(display.renderer.info.render.calls);
   document.body.dataset.triangles=String(display.renderer.info.render.triangles);
  });
 }
 window.addEventListener('resize',redraw);
 orbit?.addEventListener('change',redraw);
 display.renderer.domElement.addEventListener('webglcontextrestored',redraw);
 redraw();
}
