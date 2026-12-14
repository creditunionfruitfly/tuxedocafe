import { CanvasTexture, CircleGeometry, Group, Mesh, MeshBasicMaterial, SkinnedMesh, Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { optionalAssetUrl } from '../core/assets.ts';
import type { Tier } from '../core/tiers.ts';

export const mavenLod=(tier:Tier)=>tier==='ultra'?0:tier==='desktop'||tier==='high'?1:tier==='low'?3:2;

function contact(){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d')!;
  for(const x of [43,85]){
    const shade=ctx.createRadialGradient(x,66,3,x,66,45);
    shade.addColorStop(0,'#321705a0');shade.addColorStop(.48,'#2c170940');shade.addColorStop(1,'#30190f00');
    ctx.fillStyle=shade;ctx.fillRect(0,0,128,128);
  }
  const oval=new Mesh(new CircleGeometry(.41,24),new MeshBasicMaterial({map:new CanvasTexture(canvas),transparent:true,depthWrite:false}));
  oval.rotation.x=-Math.PI/2;oval.position.set(0,.004,.036);
  return oval;
}

export async function barista(tier:Tier,exact=false){
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  for(let lod=mavenLod(tier);lod<=3;lod++){
    const url=optionalAssetUrl('art/maven/maven_lod'+lod+'.glb');
    if(!url){if(exact)break;continue;}
    try{
      const {scene}=await loader.loadAsync(url);
      if(!scene.getObjectByName('Head')||!scene.getObjectByName('Hips'))throw new Error('Missing Maven skeleton');
      const root=new Group();
      root.add(scene,contact());
      let triangles=0;
      scene.traverse(n=>{
        if(n instanceof Mesh){
          if(n instanceof SkinnedMesh){n.frustumCulled=false;n.castShadow=tier==='ultra';}
          n.receiveShadow=tier==='ultra';
          triangles+=(n.geometry.index?.count??n.geometry.attributes.position!.count)/3;
        }
      });
      return {root,scene,triangles,lod,dispose(){
        root.removeFromParent();
        const maps=new Set<Texture>();
        root.traverse(n=>{
          if(!(n instanceof Mesh))return;
          if(n instanceof SkinnedMesh)n.skeleton.dispose();
          n.geometry.dispose();
          for(const m of Array.isArray(n.material)?n.material:[n.material]){
            for(const t of Object.values(m))if(t instanceof Texture)maps.add(t);
            m.dispose();
          }
        });
        for(const map of maps)map.dispose();
      }};
    }catch(error){if(exact||lod===3)throw error;}
  }
  throw new Error('No compatible Maven asset');
}
