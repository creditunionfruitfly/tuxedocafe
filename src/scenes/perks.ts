import { AnimationMixer, Box3, DirectionalLight, Group, HemisphereLight, LoopOnce, Mesh, MeshStandardMaterial, NeutralToneMapping, PerspectiveCamera, Scene, SkinnedMesh, Texture, Vector3, WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { assetUrl, siteUrl } from '../core/assets.ts';
import layout from '../../data/downtown.json' with { type:'json' };
import './perks.css';

const families = ['Coffee','Catnip','Laser','Feather','Harness'];
type Options = { reducedMotion:boolean; leftHanded:boolean; skin?:string; sleeve?:string; build?:string; standalone?:boolean };

/** A preview owns its renderer, controls and clips, never a resident or the player's inventory. */
export async function previewPerks(initial:string, options:Options) {
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [props,hand]=await Promise.all([
    loader.loadAsync(assetUrl('art/perks.glb')),loader.loadAsync(assetUrl('art/hand.glb')),
  ]);
  const dialog=document.createElement('dialog');
  dialog.id='perk-studio'; dialog.setAttribute('aria-label','Perk preview');
  dialog.innerHTML=`<header><div><small>PERK PREVIEW</small><h2></h2></div><button class="done">Done</button></header>
    <canvas aria-label="Drag to turn the model"></canvas>
    <section><button class="grip">Show grip</button><select aria-label="Harness fit" hidden></select><button class="spin">Pause</button></section><nav aria-label="Perk models"></nav>`;
  const canvas=dialog.querySelector('canvas')!, renderer=new WebGLRenderer({canvas,alpha:true,antialias:true});
  renderer.toneMapping=NeutralToneMapping;
  renderer.setPixelRatio(Math.min(1.5,devicePixelRatio));
  const scene=new Scene(), camera=new PerspectiveCamera(36,1,.006,6), turntable=new Group(), center=new Group();
  const key=new DirectionalLight(0xffefd3,2.4),rim=new DirectionalLight(0xbfefff,1.45);
  key.position.set(1.2,2,1.7);rim.position.set(-1,1,-1);
  scene.add(key,rim,new HemisphereLight(0xfffefa,0xe3b697,1.7),turntable);
  turntable.add(center); center.add(props.scene,hand.scene);
  const propMixer=new AnimationMixer(props.scene), handMixer=new AnimationMixer(hand.scene);
  const names=families.map(label=>label.toLowerCase()), models=names.map(id=>props.scene.getObjectByName(id)!);
  const harness=models[4]!, fits=harness.userData.fits;
  const heading=dialog.querySelector('h2')!,fit=dialog.querySelector('select')!,nav=dialog.querySelector('nav')!;
  const grip=dialog.querySelector<HTMLButtonElement>('.grip')!,spin=dialog.querySelector<HTMLButtonElement>('.spin')!;
  for(const build of Object.keys(fits)) fit.add(new Option(build[0]!.toUpperCase()+build.slice(1),build));
  fit.value=options.build && fits[options.build] ? options.build : 'adult';
  let paused=options.reducedMotion, attached=false, selected=0, drag:number|null=null;
  const point=new Vector3(),socket=new Vector3(),bounds=new Box3(),size=new Vector3();
  const resources=new Set<{dispose():void}>();
  for(const root of [hand.scene,props.scene])root.traverse(node=>{
    if(!(node instanceof Mesh))return;
    resources.add(node.geometry);
    if(node instanceof SkinnedMesh)resources.add(node.skeleton);
    for(const m of Array.isArray(node.material)?node.material:[node.material]){
      if(m instanceof MeshStandardMaterial){
        if(m.name==='skin' && options.skin)m.color.set(options.skin);
        if(m.name==='sleeve' && options.sleeve)m.color.set(options.sleeve);
      }
      resources.add(m);
      for(const t of Object.values(m)) if(t instanceof Texture)resources.add(t);
    }
  });
  function resize(){
    const width=canvas.clientWidth,height=Math.max(canvas.clientHeight,1);
    renderer.setSize(width,height,false);
    camera.aspect=width/height;
    const distance=Math.max(.18,size.length()*1.63/Math.min(1,camera.aspect));
    camera.position.set(0,distance*.43,distance);camera.lookAt(0,0,0);camera.updateProjectionMatrix();
  }
  function select(i:number){
    selected=i;const id=names[i]!, model=models[i]!;
    heading.textContent=families[i]!;
    models.forEach((node,j)=>{node.visible=i===j;nav.children[j]!.setAttribute('aria-pressed',String(i===j));});
    fit.hidden=id!=='harness';
    const shape=fits[fit.value];
    harness.scale.fromArray(shape.scale).multiplyScalar(shape.rootScale);
    harness.position.fromArray(shape.offset).multiplyScalar(shape.rootScale);
    turntable.rotation.y=id==='coffee'?-.22:-.77;
    center.position.set(0,0,0);
    propMixer.stopAllAction();
    propMixer.clipAction(props.animations.find(a=>a.name==='perk.'+id)!).reset().play();
    propMixer.update(0);
    handMixer.stopAllAction();
    const action=handMixer.clipAction(hand.animations.find(a=>a.name===model.userData.handPose)!);
    action.setLoop(LoopOnce,1); action.clampWhenFinished=true;action.reset().play();handMixer.update(.31);
    hand.scene.visible=attached;
    hand.scene.scale.x=options.leftHanded?-1:1;
    model.getObjectByName(id+'_grip')!.getWorldPosition(socket);
    center.worldToLocal(socket);
    hand.scene.position.copy(socket).sub(point.set(0,-.032,.074));
    // Bounds in the prop's unrotated frame keep the camera fixed through a full revolution.
    const yaw=turntable.rotation.y;turntable.rotation.y=0;scene.updateMatrixWorld(true);
    bounds.setFromObject(model,true);
    if(attached) bounds.expandByPoint(point.copy(socket).add(new Vector3(0,.03,-.15)));
    bounds.getCenter(center.position).negate(); bounds.getSize(size);
    turntable.rotation.y=yaw;
    grip.textContent=attached?'Hide grip':'Show grip';
    grip.setAttribute('aria-pressed',String(attached));
    dialog.dataset.perk=id;resize();
  }
  for(const [i,label] of families.entries()){
    const button=document.createElement('button');button.textContent=label;button.onclick=()=>select(i);nav.append(button);
  }
  fit.onchange=()=>select(selected);
  grip.onclick=()=>{attached=!attached;select(selected);};
  const sync=()=>{spin.textContent=paused?'Rotate':'Pause';};
  spin.onclick=()=>{paused=!paused;sync();};sync();
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=e.clientX;};
  canvas.onpointermove=e=>{if(drag!==null){turntable.rotation.y+=(e.clientX-drag)*.016;drag=e.clientX;}};
  canvas.onlostpointercapture=()=>{drag=null;};
  dialog.querySelector<HTMLButtonElement>('.done')!.onclick=()=>dialog.close();
  document.body.append(dialog);dialog.showModal();
  select(Math.max(0,names.indexOf(initial.toLowerCase())));
  window.addEventListener('resize',resize);
  let previous=0;
  renderer.setAnimationLoop(now=>{
    const dt=Math.min(.05,(now-previous)/1000);previous=now;
    if(!paused&&drag===null){turntable.rotation.y+=dt*2*Math.PI/layout.rotationSeconds;propMixer.update(dt);}
    renderer.render(scene,camera);
  });
  if(options.standalone) document.body.dataset.ready='true';
  await new Promise<void>(resolve=>{dialog.onclose=()=>resolve();});
  renderer.setAnimationLoop(null);window.removeEventListener('resize',resize);
  for(const resource of resources)resource.dispose();
  renderer.dispose();renderer.forceContextLoss();dialog.remove();
  if(options.standalone)location.assign(siteUrl(''));
}
