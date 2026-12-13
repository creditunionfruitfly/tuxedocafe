import { CanvasTexture, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, PointLight, DirectionalLight, FogExp2, HemisphereLight, Mesh, MeshStandardMaterial, Scene, Texture, type PerspectiveCamera } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { assetUrl } from '../core/assets.ts';
import { bindCafeSky } from '../render/cafe-sky.ts';
import type { DaylightState } from '../render/daylight.ts';
import { streetMap } from './street-map.ts';
import layout from '../../data/downtown.json' with { type: 'json' };

export async function downtown() {
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(assetUrl('art/env_sidewalk.glb'));
  const world = new Scene(), fill = new HemisphereLight(), sun = new DirectionalLight();
  world.add(scene,fill,sun);
  const fog = world.fog = new FogExp2(0xffffff,.026);
  world.background = fog.color;
  const lamps = new Set<MeshStandardMaterial>(), owned = new Set<{ dispose():void }>();
  scene.traverse(node => {
    if (!(node instanceof Mesh)) return;
    owned.add(node.geometry);
    for(const material of Array.isArray(node.material)?node.material:[node.material]) {
      owned.add(material);
      if (material.name === 'light') lamps.add(material);
      for(const item of Object.values(material)) if (item instanceof Texture) owned.add(item);
    }
  });
  const sky = bindCafeSky(scene,{baked:false});
  const practicals = [[0,2.75,-1.7],[-5,3,-7],[5,3,-7],[0,3,-15]].map(([x,y,z])=>{
    const light=new PointLight(0xffc489,0,11,1.6);
    light.position.set(x!,y!,z!);world.add(light);return light;
  });
  // Shared soft contact patches anchor the wheels, tree canopies and lamps,
  // including tiers that don't allocate a shadow framebuffer.
  const tile=document.createElement('canvas'); tile.width=tile.height=64;
  const ctx=tile.getContext('2d')!, fade=ctx.createRadialGradient(32,32,0,32,32,32);
  fade.addColorStop(0,'#fff');fade.addColorStop(.5,'#fffb');fade.addColorStop(1,'#fff0');
  ctx.fillStyle=fade;ctx.fillRect(0,0,64,64);
  const texture=new CanvasTexture(tile);
  const shade=new InstancedMesh(new PlaneGeometry(1,1).rotateX(-Math.PI/2),
    new MeshBasicMaterial({map:texture,color:0x22121a,opacity:.48,transparent:true,depthWrite:false}),32);
  shade.frustumCulled=false;
  world.add(shade);owned.add(texture);owned.add(shade.geometry);owned.add(shade.material);owned.add(shade);
  const matrix=new Matrix4();
  let count=0;
  function patch(x:number,y:number,z:number,w:number,d:number){
    shade.setMatrixAt(count++,matrix.makeScale(w,1,d).setPosition(x,y,z));
  }
  for(const [x,z] of layout.planters)patch(x!,-.002,z!,3.9,3);
  for(const [x,z] of layout.benches)patch(x!,-.002,z!,1.6,2.4);
  for(const x of layout.lamps)patch(x,-.002,-7.16,.85,.85);
  for(const x of [-17,-9,6,15])patch(x,-.133,-8.86,5.4,2.2);
  const fixed=count;
  const cars = layout.cars.map(({speed,z},i)=>{
    const node=scene.getObjectByName('traffic'+i)!;
    node.position.z+=z;
    return {node,speed,origin:node.position.x};
  });
  const leaves = scene.getObjectByName('foliage')!, base = leaves.position.x;
  let elapsed=0, last:DaylightState|undefined;
  return {
    world, map:streetMap, cars,
    frame(dt:number,state:DaylightState,reduced:boolean) {
      if(last!==state){
        sky.update(state); last=state;
        sun.position.fromArray(state.direction); sun.color.fromArray(state.color); sun.intensity=state.intensity;
        fill.color.fromArray(state.fillColor); fill.groundColor.set('#e9b88a');
        fill.intensity=.84+1.32*state.daylight;
        practicals.forEach((light,i)=>{light.intensity=(i===0?13:21)*(1-state.daylight);});
        fog.color.fromArray(state.skyHorizon);
        for(const lamp of lamps) lamp.emissiveIntensity=.15+2.4*(1-state.daylight);
      }
      elapsed+=dt;
      const span=layout.period;
      for(const {node,speed,origin} of cars) node.position.x=origin+((elapsed*speed+span*.5)%span+span)%span-span*.5;
      count=fixed;
      for(const {node} of cars)patch(node.position.x,-.133,node.position.z,5.4,2.2);
      shade.count=count;shade.instanceMatrix.needsUpdate=true;
      leaves.position.x=base+(reduced?0:.043*Math.sin(elapsed*layout.swayHz*Math.PI*2));
    },
    clamp(camera:PerspectiveCamera,x:number,z:number){
      const p=camera.position,dx=p.x-x,dz=p.z-z;
      p.x=x; p.z=z; streetMap.slide(p,dx,dz,.12);
    },
    dispose(){sky.dispose(); for(const resource of owned)resource.dispose(); sun.dispose(); fill.dispose(); world.clear();},
  };
}
