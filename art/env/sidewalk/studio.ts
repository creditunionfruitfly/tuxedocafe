import { Accessor, Document } from '@gltf-transform/core';
import { BoxGeometry, Color, CylinderGeometry, DodecahedronGeometry, Float32BufferAttribute, PlaneGeometry, Vector3, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { applySurfaceUV } from '../../../tools/art/materials.ts';
import { primitive } from '../../../tools/art/gltf.ts';
import { createStreetMaterials, tileMeters } from './materials.ts';
import layout from '../../../data/downtown.json' with { type: 'json' };

export type P = [number,number,number];
type Batch = { geometry: BufferGeometry[]; tint: number[] };
type Emitter = { x:number; y:number; z:number; flux:number; range:number };

export async function streetStudio(doc:Document) {
  const scene = doc.createScene('Linden Row'), buffer = doc.createBuffer();
  const palette = await createStreetMaterials(doc);
  // Shared vehicle and window finishes. Vertex colour supplies paint variants without
  // allocating more materials or textures per shop, parked vehicle or wheel.
  function finish(name:string,roughness:number,metal:number) {
    return palette[name]=palette.stucco!.clone().setMetallicRoughnessTexture(palette.trim!.getMetallicRoughnessTexture()).setName(name).setBaseColorFactor([1,1,1,1])
      .setRoughnessFactor(roughness).setMetallicFactor(metal).setNormalScale(.07);
  }
  finish('light',1,0).setEmissiveFactor([1,.72,.36]);
  finish('sky',1,0).setEmissiveFactor([.3,.4,.4]);
  finish('glass',.12,.4).setAlphaMode('BLEND').setBaseColorFactor([.19,.3,.32,.3]);
  finish('windscreen',.26,.2).setAlphaMode('BLEND').setBaseColorFactor([.31,.5,.59,.76]);
  finish('enamel',.76,.31);
  palette.trim!.setMetallicFactor(.36);
  finish('headlight',.2,.2).setEmissiveFactor([1,.93,.8]);
  finish('taillight',.2,.2).setEmissiveFactor([1,.015,.006]);
  for(const name of ['windows','signs','display','displayCafe','displayFlower','displayPost','displayMarket']) {
    const mat=palette[name]!;
    mat.setEmissiveTexture(mat.getBaseColorTexture()).setEmissiveFactor([1,.8,.55]);
  }
  const emitters:Emitter[] = [];
  function lamp(x:number,y:number,z:number,flux:number,range:number) {
    emitters.push({x,y,z,flux,range});
  }
  const groups=new Map<string,Map<string,Batch>>();
  const nodes=new Map<string,ReturnType<Document['createNode']>>();
  let current='block';
  function group(name:string,parent?:string,position:P=[0,0,0],extras:Record<string,number>={}) {
    current=name;
    if (nodes.has(name)) return;
    const node=doc.createNode(name).setTranslation(position).setExtras(extras);
    (parent ? nodes.get(parent)! : scene).addChild(node);
    nodes.set(name,node);
  }
  group(current);
  function add(geometry:BufferGeometry,key:string,p:P,tint=0xffffff,rotation:P=[0,0,0],keepUV=false) {
    const geo=geometry.index?geometry.toNonIndexed():geometry;
    if (!keepUV) applySurfaceUV(geo,key,tileMeters[key]??1);
    // Bake irradiance in the final, world-space frame after rigid transforms.
    geo.deleteAttribute('uv1');
    geo.rotateX(rotation[0]).rotateY(rotation[1]).rotateZ(rotation[2]).translate(...p);
    const parts=groups.get(current)??new Map<string,Batch>();
    if(!parts.has(key))parts.set(key,{geometry:[],tint:[]});
    const batch=parts.get(key)!;
    batch.geometry.push(geo);batch.tint.push(tint);groups.set(current,parts);
  }
  function box(key:string,x:number,y:number,z:number,w:number,h:number,d:number,tint?:number,rx=0,ry=0,rz=0) {
    add(new BoxGeometry(w,h,d),key,[x,y,z],tint,[rx,ry,rz]);
  }
  function panel(key:string,x:number,y:number,z:number,w:number,h:number,yaw:number,tint=0xffffff,rect=[0,0,1,1]) {
    const geo=new PlaneGeometry(w,h), uv=geo.getAttribute('uv');
    for(let i=0;i<4;i++)uv.setXY(i,rect[uv.getX(i)*2]!,rect[3-uv.getY(i)*2]!);
    add(geo,key,[x,y,z],tint,[0,yaw,0],true);
  }
  function orb(key:string,x:number,y:number,z:number,r:number,h=r,d=r,tint=0xffffff) {
    add(new DodecahedronGeometry(1).scale(r,h,d),key,[x,y,z],tint);
  }
  function rod(key:string,a:P,b:P,r:number,tint?:number,end=r,segments=6) {
    const delta=new Vector3(...b).sub(new Vector3(...a));
    const shape=new CylinderGeometry(end,r,delta.length(),segments).rotateX(Math.PI/2);
    shape.lookAt(delta);add(shape,key,delta.multiplyScalar(.5).add(new Vector3(...a)).toArray(),tint);
  }
  // Broad bounced pools and softer direct lobes share a single interpolated scalar.
  // Static micro-occlusion is independent of clock time. Wheels stay in local space.
  function bake(geo:BufferGeometry,stationary:boolean) {
    const p=geo.getAttribute('position'), n=geo.getAttribute('normal');
    const uv=new Float32BufferAttribute(new Float32Array(p.count*2),2);
    for(let i=0;i<p.count;i++) {
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      let flux=0,ao=stationary?.91+.09*n.getY(i):1;
      if(stationary){
        for(const light of emitters) {
          const dx=light.x-x,dz=light.z-z,dy=light.y-y;
          const d2=dx*dx+dz*dz+dy*dy;
          if(d2>=light.range**2)continue;
          const cosine=Math.max(0,(n.getX(i)*dx+n.getY(i)*dy+n.getZ(i)*dz)/Math.sqrt(d2+.001));
          flux+=light.flux*(.32+.68*cosine)*(1-d2/light.range**2)**2/(1+d2);
        }
        if(y<.5)for(const [cx,cz] of layout.planters) {
          const d2=(x-cx!)**2+(z-cz!)**2;
          ao*=1-.43*Math.max(0,1-d2/1.6);
        }
      }
      uv.setXY(i,Math.min(1,flux),ao);
    }
    geo.setAttribute('uv1',uv);
  }
  function build() {
    let draws=0;
    for(const [name,parts] of groups) {
      const mesh=doc.createMesh(name);
      const node=nodes.get(name)!;
      // Isolate meshopt decode transforms from animation and wheel pivot nodes.
      node.addChild(doc.createNode(name+'Geometry').setMesh(mesh));
      for(const [key,{geometry,tint}] of parts) {
        if(!palette[key])throw new Error('No material for '+key);
        const joined=mergeGeometries(geometry);
        bake(joined,name==='block'||name==='foliage');
        const prim=primitive(doc,joined).setMaterial(palette[key]!);
        const colors=new Uint8Array(joined.getAttribute('position').count*3);
        let vertex=0;
        geometry.forEach((geo,i)=>{
          const c=new Color(tint[i]!).multiplyScalar(255);
          for(let j=0;j<geo.getAttribute('position').count;j++){
            colors[vertex++]=Math.round(c.r);colors[vertex++]=Math.round(c.g);colors[vertex++]=Math.round(c.b);
          }
        });
        prim.setAttribute('COLOR_0',doc.createAccessor().setBuffer(buffer).setType(Accessor.Type.VEC3!).setArray(colors).setNormalized(true));
        mesh.addPrimitive(prim);draws++;
      }
    }
    if(draws>57)throw new Error('Too many outdoor draws: '+draws);
    console.log('Linden Row batches',draws);
  }
  return {add,box,rod,panel,orb,group,lamp,build};
}
export type Studio = Awaited<ReturnType<typeof streetStudio>>;
