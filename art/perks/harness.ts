import {
  BufferGeometry, Color, DynamicDrawUsage, Float32BufferAttribute, Group, Mesh, Matrix4,
  MeshStandardMaterial, SkinnedMesh, Texture, Vector3,
  type Object3D, type PerspectiveCamera,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { assetUrl } from '../../src/core/assets.ts';
import { Lead, SEGMENTS } from './lead.ts';
import { pavement } from './pavement.ts';

type Phase = 'offer' | 'vest' | 'clip' | 'walk';

// Tape allowances measured against the deformed resident at both bands.
// Uniform size comes from the resident root. Waffles' bodyFat morph widens
// the ribs but lowers the dorsal line, so scaling uniformly leaves a gap.
const tailoring:Record<string,number> = { mochi:0, waffles:.85, biscuit:.25, juniper:0 };

function webbing(points:Vector3[]) {
  const sides=8, geometry=new BufferGeometry();
  const positions=new Float32BufferAttribute(new Float32Array(points.length*sides*3),3).setUsage(DynamicDrawUsage);
  const normals=new Float32BufferAttribute(new Float32Array(positions.count*3),3).setUsage(DynamicDrawUsage);
  const colors:number[]=[], faces:number[]=[], color=new Color();
  for(let j=0;j<points.length;j++) for(let i=0;i<sides;i++) {
    const a=j*sides+i, b=j*sides+(i+1)%sides;
    if(j) faces.push(a-sides,b-sides,a,b-sides,b,a);
    color.set(i%4===0?0xffdab0:i%4===2?0xcf423b:0xff7764);
    colors.push(color.r,color.g,color.b);
  }
  geometry.setAttribute('position',positions).setAttribute('normal',normals)
    .setAttribute('color',new Float32BufferAttribute(colors,3)).setIndex(faces);
  const mesh=new Mesh(geometry,new MeshStandardMaterial({vertexColors:true,roughness:.81}));
  mesh.frustumCulled=false;
  const axis=new Vector3(), across=new Vector3(), normal=new Vector3(), offset=new Vector3();
  function update() {
    across.set(1,0,0);
    for(let j=0;j<points.length;j++) {
      axis.subVectors(points[Math.min(j+1,SEGMENTS)]!,points[Math.max(j-1,0)]!).normalize();
      if(Math.abs(across.dot(axis))>.999) across.set(0,1,0);
      normal.crossVectors(axis,across).normalize();
      across.crossVectors(normal,axis).normalize();
      const p=points[j]!;
      for(let i=0;i<sides;i++) {
        const angle=i*2*Math.PI/sides, k=j*sides+i;
        offset.copy(across).multiplyScalar(Math.cos(angle)).addScaledVector(normal,Math.sin(angle));
        normals.setXYZ(k,offset.x,offset.y,offset.z);
        offset.multiplyScalar(.0046).add(p);
        positions.setXYZ(k,offset.x,offset.y,offset.z);
      }
    }
    positions.needsUpdate=normals.needsUpdate=true;
  }
  return {mesh,update};
}

export async function createHarness(cat:{id:string;root:Object3D}, camera:PerspectiveCamera, hand:Object3D) {
  const fat=tailoring[cat.id];
  const spine=cat.root.getObjectByName('spine_03'), ribs=cat.root.getObjectByName('spine_05');
  if(fat===undefined || !spine || !ribs) throw new Error('No compatible vest fit');
  const { scene }=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(assetUrl('art/perks.glb'));
  const lead=new Lead(), ribbon=webbing(lead.points), ground=pavement(cat.root);
  const owned=new Set<{dispose():void}>();
  const collect=(node:Object3D)=>{
    if(!(node instanceof Mesh)) return;
    owned.add(node.geometry);
    if(node instanceof SkinnedMesh) owned.add(node.skeleton);
    for(const m of Array.isArray(node.material)?node.material:[node.material]) {
      owned.add(m);
      for(const map of Object.values(m)) if(map instanceof Texture) owned.add(map);
    }
  };
  scene.traverse(collect); collect(ribbon.mesh);
  const find=(id:string)=>scene.getObjectByName('harness'+id)!;
  const back=find('_spine'), chest=find('_chest'), vest=find('_straps'), ring=find('_ring'), loop=find('_handle');
  if(!back || !chest || !vest || !ring || !loop) {
    for(const item of owned) item.dispose();
    ground.dispose(); throw new Error('Incomplete walking equipment');
  }
  // Redirect the two existing weighted joints to the matching resident
  // joints. Their rest origins coincide, including the inverse bind offset.
  spine.add(back); ribs.add(chest); cat.root.add(vest);
  back.scale.set(1+fat*.21,1-fat*.085,1);
  chest.scale.copy(back.scale);
  const handle=new Group(), offer=new Group(); handle.add(loop); hand.add(handle,offer);
  loop.position.set(0,-.041,0);
  handle.position.set(0,-.026,.071); handle.rotation.y=Math.PI/2;
  vest.traverse(node=>{
    if(!(node instanceof SkinnedMesh)) return;
    node.frustumCulled=false;
    const material=node.material as MeshStandardMaterial;
    // Decode Meshopt's per-primitive bind transform. Shape both band profiles
    // in metres and return to the existing skin, keeping its weights and UVs.
    const decode=new Matrix4().makeTranslation(0,.27,0).multiply(node.skeleton.boneInverses[0]!);
    const encode=decode.clone().invert(), point=new Vector3();
    const position=node.geometry.getAttribute('position');
    const shaped=new Float32BufferAttribute(new Float32Array(position.count*3),3);
    for(let i=0;i<position.count;i++) {
      point.fromBufferAttribute(position,i).applyMatrix4(decode);
      const front=Math.min(1,Math.max(0,(point.z-.008)/.07));
      const bottom=Math.min(1,Math.max(0,(.232-point.y)/.077));
      const top=Math.min(1,Math.max(0,(point.y-.231)/.068));
      point.x*=.97+front*(.025+.16*top-.145*bottom);
      point.y+=bottom*(.003+.017*front)-top*front*.002;
      point.z-=bottom*front*(.014+fat*.009);
      if(material.name==='Sunset canvas' && point.y>.27) {
        point.y-=.003+.007*Math.sin(Math.PI*front);
        point.x*=1.23;
      }
      point.applyMatrix4(encode); shaped.setXYZ(i,point.x,point.y,point.z);
    }
    node.geometry.setAttribute('position',shaped);
    if(material.name==='Lagoon webbing' || material.name==='Sunset canvas') {
      material.roughness=.84; material.normalScale.set(.42,.42);
      material.color.set(material.name==='Lagoon webbing'?0x189f98:0xff6958);
      // Contrasting whipstitch at both tape edges, sharing the strap draw.
      const g=node.geometry, uv=g.getAttribute('uv'), pos=g.getAttribute('position');
      const color=new Float32BufferAttribute(new Float32Array(uv.count*3).fill(1),3);
      for(let i=0;i<uv.count;i++) {
        const side=Math.abs(Math.sin(uv.getY(i)*Math.PI*2));
        if(side>.85 && Math.cos(uv.getX(i)*36*Math.PI)>.5 && Math.abs(pos.getX(i))>.12) color.setXYZ(i,4,1.45,1.24);
      }
      g.setAttribute('color',color); material.vertexColors=true;
    }
    if(material.name==='Brushed gold') { material.metalness=.62; material.roughness=.28; }
  });
  let outdoor=false, age=0, elapsed=0, previous:Phase|undefined;
  const anchor=new Vector3(), end=new Vector3(), local=new Vector3(), wrist=new Vector3();
  const haunch=cat.root.getObjectByName('pelvis')!, rump=new Vector3();
  vest.visible=ring.visible=handle.visible=false; ring.position.y-=.004;
  return {
    get tension(){ return lead.tension; },
    outdoors(enabled:boolean) { outdoor=enabled; lead.reset(); },
    update(dt:number, phase:Phase, left:boolean, reduced:boolean, daylight=1, directed=false) {
      if(previous!==phase) {
        age=0; previous=phase;
        if(phase==='offer') {
          offer.add(back,chest,vest);
          offer.position.set(0,-.026,.071); offer.rotation.set(-.17,-.56,.16);
        } else if(offer.children.length) {
          spine.add(back); ribs.add(chest); cat.root.add(vest);
        }
      }
      age+=dt; elapsed+=dt;
      const sign=left?-1:1;
      const presented=phase==='offer', clipped=phase==='clip' || phase==='walk';
      const ease=reduced?1:Math.min(1,age*1.75), drop=1-ease*ease*(3-2*ease);
      const lift=phase==='vest'?.075*drop:0;
      back.position.set(0,lift-.015*fat,0); chest.position.set(0,lift-.014*fat,0);
      if(presented) {
        offer.scale.set(-sign,1,1);
        back.position.set(0,-.048,-.018); chest.position.set(0,-.067,.075);
      }
      vest.visible=ring.visible=true;
      hand.visible=!directed; handle.visible=clipped;
      hand.scale.set(-sign,1,1);
      const reaching=phase==='vest'?1:phase==='clip'?drop:0;
      hand.rotation.set(.25-.42*reaching,Math.PI+sign*(.45-.19*reaching),-sign*.34);
      const sway=reduced?0:.006*Math.sin(elapsed*3.7);
      wrist.set(sign*(presented?.19:.158),(presented?-.038:-.086)+sway,presented?-.485:-.401);
      anchor.set(0,.012/ring.scale.y,0); ring.localToWorld(anchor);
      if(reaching) {
        local.copy(anchor);

        camera.worldToLocal(local);
        local.x+=sign*.041; local.y+=phase==='vest'?.024:.082; local.z+=.084;
        // Stay within arm's reach, even when the player looks away.
        local.clampLength(.20,.62); local.z=Math.min(-.16,local.z);
        wrist.lerp(local,reaching);
      }
      hand.position.copy(wrist);
      const parent=cat.root.parent;
      if(!parent) return;
      if(ribbon.mesh.parent!==parent) parent.add(ribbon.mesh);
      ribbon.mesh.visible=clipped;
      if(clipped) {
        if(directed) {
          // Inspection camera is independent from the handler.
          end.set(.84,1.05,-1.16).applyMatrix4(cat.root.matrixWorld);
        } else {
          end.set(0,-.09,0); handle.localToWorld(end);
        }
        haunch.getWorldPosition(rump);
        rump.y+=.076;
        lead.update(dt,anchor,end,outdoor,rump);
        ribbon.update();
      }
      ground.update(parent,outdoor,elapsed,reduced,daylight);
    },
    dispose(){
      for(const item of [vest,back,chest,handle,offer,ribbon.mesh]) item.removeFromParent();
      for(const resource of owned) resource.dispose();
      ground.dispose();
    },
  };
}
