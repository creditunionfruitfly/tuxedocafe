import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { it } from 'vitest';
import { AnimationMixer, SkinnedMesh, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { applyResidentBuild } from '../../src/cats/resident.ts';
import { bindExpressions, type Expressions } from '../../src/cats/expressions.ts';
import { addSilhouette } from '../../src/cats/duchess-fur.ts';
import catalog from '../../data/animation-catalog.json' with {type:'json'};
import skeleton from '../../art/rig/skeleton.json' with {type:'json'};
import cats from '../../data/cats.json' with {type:'json'};

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(() => ({
  name: 'skin-check', loadTexture: () => Promise.resolve(new Texture()),
}));
const dir='public/assets/art/cats/';
const load = (name:string) => loader.parseAsync(Uint8Array.from(readFileSync(dir+name+'.glb')).buffer, '');
const [base,social] = await Promise.all([load('cat_anims'),load('cat_social')]);
const expressions: Expressions = JSON.parse(readFileSync(dir+'cat_expressions.json','utf8'));
const all = [...base.animations, ...social.animations];
const joints = skeleton.bones.map(b=>b.name);
const point = new Vector3();

it.each([0,1,2])('LOD%i binds 81 clips, expressions and attachments on every resident', async lod => {
  assert.equal(all.length,81);
  assert.deepEqual(all.map(c=>c.name).sort(), [...catalog.clips,...catalog.socialClips].map(c=>c.name).sort());
  const {scene} = await load('cat_master_lod'+lod);
  let peak=0;
  for (const {id} of cats.cats) {
    const root=clone(scene), owned = new Set<{dispose():void}>();
    applyResidentBuild(root,id,owned);
    const tier=lod===0?'desktop':lod===1?'phone':'low';
    const map=new Texture();
    addSilhouette(root,tier,map,id,owned);
    const meshes:SkinnedMesh[]=[];
    root.traverse(m=>{if(m instanceof SkinnedMesh) meshes.push(m);});
    const body=meshes.find(m=>!Array.isArray(m.material)&&m.material.name==='cat_fur')!;
    const weights=body.morphTargetInfluences!, names=body.morphTargetDictionary!;
    assert.deepEqual(Object.keys(names),catalog.morphTargets);
    const morph=bindExpressions(root,expressions);
    for(const cue of expressions.expressions) {
      for(const name of Object.keys(cue.curves)) assert.ok(name in names);
      morph(cue.name,cue.durationS*.36);
      if(cue.name==='blink') assert.ok(weights[names.blink_L!]!>.98 && weights[names.blink_R!]!>.98);
    }
    const rig=body.skeleton;
    assert.equal(rig.bones.length,65);
    assert.deepEqual(rig.bones.map(b=>b.name),joints);
    let count=0;
    for(const m of meshes){
      const geo=m.geometry, n=geo.getAttribute('position').count;
      const indices=geo.getAttribute('skinIndex'), skin=geo.getAttribute('skinWeight');
      count+=(geo.index?.count??n)/3;
      assert.equal(indices.count,n);assert.equal(skin.count,n);
      assert.ok(geo.getAttribute('position').array.every(Number.isFinite));
      assert.ok(geo.getAttribute('normal').array.every(Number.isFinite));
      for(const a of geo.morphAttributes.position??[]) assert.ok(a.array.every(Number.isFinite));
      for(let i=0;i<n;i++){
        let sum=0;
        for(let k=0;k<4;k++){
          assert.ok(indices.getComponent(i,k)<65);
          sum+=skin.getComponent(i,k);
        }
        assert.ok(Math.abs(sum-1)<.008,m.name+' unbound vertex '+i);
      }
    }
    peak=Math.max(peak,count);
    assert.ok(count<=[60000,24000,8000][lod]!);
    const phase=readFileSync(dir+'textures/'+id+'/phase-lod'+lod+'.bin');
    assert.equal(phase.length,body.geometry.getAttribute('position').count*8);
    for(let i=0;i<phase.length;i+=4) assert.ok(Number.isFinite(phase.readFloatLE(i)));
    const mixer=new AnimationMixer(root);
    for(const clip of all){
      for(const track of clip.tracks) assert.ok(root.getObjectByName(track.name.split('.')[0]!),track.name);
      mixer.clipAction(clip).play();
      for(const t of [0,.25,.5,.75,.999]){
        mixer.setTime(t*clip.duration);morph(clip.name,t*clip.duration);root.updateMatrixWorld(true);
        assert.ok(weights.every(Number.isFinite));
        for(const bone of rig.bones) assert.ok(bone.matrixWorld.elements.every(Number.isFinite));
        for(const mesh of meshes){
          const last=mesh.geometry.getAttribute('position').count-1;
          for(const i of [0,last>>1,last]){
            mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld);
            assert.ok(point.length()<4,id+' '+clip.name+' '+mesh.name);
          }
        }
      }
      mixer.stopAllAction();
    }
    mixer.uncacheRoot(root);map.dispose();for(const resource of owned)resource.dispose();
  }
  console.log('LOD'+lod,peak,'peak triangles including silhouette and socket geometry');
},60000);
