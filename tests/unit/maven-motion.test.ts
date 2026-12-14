import { readFileSync } from 'node:fs';
import { Mesh, Object3D, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { MavenMotion, motionNames, type MavenPose } from '../../src/anim/maven-motion.ts';
import { FIXED_STEP } from '../../src/core/loop.ts';
import motion from '../../data/maven-motion.json' with { type:'json' };
import shift from '../../data/maven-shift.json' with { type:'json' };

interface NodeSpec {name:string;translation?:number[];children?:number[];mesh?:number}
interface Gltf {
  nodes:NodeSpec[];scenes:{nodes:number[]}[];
  meshes:{extras?:{targetNames?:string[]}}[];
}
// Read the shipped rest translations and morph order directly. No WebGL or
// image decoder is needed to evaluate the same joint hierarchy as GLTFLoader.
function fixture(level=1){
  const file=readFileSync('public/assets/art/maven/maven_lod'+level+'.glb');
  const doc=JSON.parse(file.toString('utf8',20,20+file.readUInt32LE(12))) as Gltf;
  const root=new Object3D();
  const nodes=doc.nodes.map(spec=>{
    const names=spec.mesh===undefined?null:doc.meshes[spec.mesh]?.extras?.targetNames;
    const node=names?new Mesh():new Object3D();
    node.name=spec.name;
    if(spec.translation)node.position.fromArray(spec.translation);
    if(names&&node instanceof Mesh){
      node.morphTargetInfluences=new Array(names.length).fill(0);
      node.morphTargetDictionary=Object.fromEntries(names.map((name,i)=>[name,i]));
    }
    return node;
  });
  doc.nodes.forEach((spec,i)=>spec.children?.forEach(j=>nodes[i]!.add(nodes[j]!)));
  doc.scenes[0]!.nodes.forEach(j=>root.add(nodes[j]!));
  const motion=new MavenMotion(root,level===3?'low':level===2?'phone':'desktop');
  const pose:MavenPose={action:'idle',actionSeconds:0,speed:0,lift:0,target:null,mood:'neutral',scale:1,gaze:null};
  function run(action:string,frames=1,reduced=false){
    pose.action=action;
    for(let i=0;i<frames;i++){
      pose.actionSeconds=i*FIXED_STEP;
      motion.step(FIXED_STEP,pose,reduced);
    }
    root.updateMatrixWorld(true);
  }
  const position=(name:string,y=0)=>root.getObjectByName(name)!.localToWorld(new Vector3(0,y,0));
  return {root,run,pose,nodes,position,motion};
}

describe('Maven rig and authored motion',()=>{
  it.each([0,1,2,3])('preserves every expression and finite joint transforms at LOD %i',level=>{
    const f=fixture(level);
    for(const clip of motionNames){
      f.run(clip,18,level===3);
      expect(f.nodes.every(n=>n.matrixWorld.elements.every(Number.isFinite))).toBe(true);
    }
    const mesh=f.nodes.find(n=>n instanceof Mesh) as Mesh;
    expect(Object.keys(mesh.morphTargetDictionary!)).toEqual(motion.morphs);
    const results=new Set<string>();
    for(const mood of Object.keys(motion.expressions)){
      f.motion.reset();f.pose.mood=mood;f.run('talk',20);
      results.add(mesh.morphTargetInfluences!.map(x=>x.toFixed(2)).join());
    }
    expect(results.size).toBe(12);
    f.motion.dispose();expect(f.root.getObjectByName('Service tools')).toBeUndefined();
  });
  it('plants the stance foot through the walk cycle and tracks distance with speed',()=>{
    const f=fixture();
    for(const speed of [.48,1.16]){
      f.motion.reset();f.pose.speed=speed;f.pose.action='walk';
      let last=NaN;
      for(let i=1;i<150;i++){
        f.motion.step(FIXED_STEP,f.pose,false);
        const foot=f.position('FootL'),progress=i*FIXED_STEP*speed/motion.stride%1;
        if(progress<.5&&progress>.07&&i>24){
          expect(foot.y).toBeCloseTo(.117,3);
          if(Number.isFinite(last))expect(foot.z-last).toBeCloseTo(-speed*FIXED_STEP,3);
        }
        last=foot.z;
      }
    }
    f.motion.dispose();
  });
  it.each([.48,shift.speed])('swings both arms freely past the apron at %f m/s',speed=>{
    const f=fixture();
    f.pose.speed=speed;f.pose.action='walk';
    for(const side of ['L','R']){
      f.motion.reset();
      const bend:number[]=[],reach:number[]=[];
      for(let i=1;i<=240;i++){
        f.pose.actionSeconds=i*FIXED_STEP;
        f.motion.step(FIXED_STEP,f.pose);
        if(i<30)continue;
        const shoulder=f.position('UpperArm'+side),elbow=f.position('Forearm'+side),wrist=f.position('Hand'+side);
        const palm=f.position('Hand'+side,-.084),foot=f.position('Foot'+side);
        const angle=wrist.sub(elbow).angleTo(elbow.sub(shoulder))*180/Math.PI;
        bend.push(angle);reach.push(palm.z);
        if(Math.abs(palm.z)<.11)expect(Math.abs(palm.x)).toBeGreaterThan(.245);
        if(Math.abs(foot.z)>.22)expect(palm.z*foot.z).toBeLessThan(0);
      }
      const span=Math.max(...reach)-Math.min(...reach);
      expect(span).toBeGreaterThan(.32*speed);
      expect(span).toBeLessThan(.42*speed);
      expect(Math.min(...bend)).toBeGreaterThan(10);
      expect(Math.max(...bend)).toBeLessThan(30);
      expect(Math.max(...bend)-Math.min(...bend)).toBeGreaterThan(8*speed);
      expect(Math.max(...bend.slice(1).map((v,i)=>Math.abs(v-bend[i]!)))).toBeLessThan(2);
    }
    f.motion.dispose();
  });
  it('reaches the tabletop and supports the chest and hindquarters through a whole lift',()=>{
    const f=fixture();
    f.pose.target={x:0,y:.7925,z:.49};
    f.run('wipe',28);
    expect(f.position('HandR',-.084).y).toBeCloseTo(.8125,3);
    f.run('crouch',30);
    f.pose.target={x:0,y:.04,z:.46};
    f.run('offer',23);
    for(let i=0;i<=90;i++){
      const lift=Math.sin(Math.PI*i/90)**2;
      f.pose.lift=lift;
      const target=f.pose.target;
      target.y=.04+shift.cuddle.height*lift;target.z=.46-.14*lift;
      f.run(i<45?'rise':'lower');
      for(const side of ['L','R']){
        const palm=f.position('Hand'+side,-.084);
        expect(palm.distanceTo(new Vector3(side==='L'?.126:-.126,target.y,target.z))).toBeLessThan(.014);
      }
    }
    f.motion.dispose();
  });
  it.each([['greet','R'],['goodbye','L']] as const)('keeps wrist roll continuous across the %s wave',(action,side)=>{
    const f=fixture(),hand=f.root.getObjectByName('Hand'+side)!;
    const rest=new Quaternion(),last=new Quaternion();
    f.pose.action=action;
    for(let i=0;i<66;i++){
      f.pose.actionSeconds=i*FIXED_STEP;
      f.motion.step(FIXED_STEP,f.pose,false);
      expect(hand.quaternion.angleTo(rest)).toBeLessThan(Math.PI/4);
      if(i)expect(hand.quaternion.angleTo(last)).toBeLessThan(.26);
      last.copy(hand.quaternion);
    }
    f.motion.dispose();
  });
  it('blinks, converges eyes, settles springs and caps suspension steps',()=>{
    const f=fixture();
    const mesh=f.nodes.find(n=>n instanceof Mesh) as Mesh;
    f.pose.gaze={x:0,y:1.57,z:.58};
    f.run('listen',58);
    expect(mesh.morphTargetInfluences![mesh.morphTargetDictionary!.BlinkL!]).toBeGreaterThan(.8);
    expect(f.root.getObjectByName('EyeL')!.rotation.y).toBeLessThan(f.root.getObjectByName('EyeR')!.rotation.y);
    f.run('walk',23);
    const braid=f.root.getObjectByName('Braid1')!;
    const previous=braid.quaternion.clone();
    f.motion.step(120,f.pose,false);
    expect(braid.quaternion.angleTo(previous)).toBeLessThan(.25);
    f.motion.reset();
    expect(braid.quaternion.w).toBe(1);
    f.motion.dispose();
  });
});
