import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { AnimationMixer, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { Brain } from '../../src/cats/brain.ts';
import { applyResidentBuild } from '../../src/cats/resident.ts';
import { muzzle } from '../../src/cats/encounter.ts';
import { SocialPose } from '../../src/cats/social-pose.ts';
import { createRng } from '../../src/core/rng.ts';
import catalog from '../../data/animation-catalog.json' with { type: 'json' };

it('binds the 14 supplementary clips and plants paws on the real kitten and chunky rigs in both roles', async () => {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const bytes = readFileSync('public/assets/art/cats/cat_social.glb');
  const {scene} = await loader.parseAsync(Uint8Array.from(readFileSync('public/assets/art/cats/cat_anims.glb')).buffer,'');
  const {animations} = await loader.parseAsync(Uint8Array.from(bytes).buffer,'');
  expect(animations.map(c=>c.name).sort()).toEqual(catalog.socialClips.map(c=>c.name).sort());
  for (const id of ['clementine','waffles','mochi']) for (const role of ['nose_offer','nose_receive','groom_lick','groom_accept']) {
    const root = clone(scene), scale = applyResidentBuild(root,id), rig = new SocialPose(root);
    const cat = new Brain(id,createRng(id),{x:0,z:0},scale), peer = new Brain(id === 'mochi' ? 'clementine':'mochi',createRng('other'),{x:0,z:0}, id === 'mochi' ? .6:1);
    cat.partner = peer; peer.partner = cat;
    peer.mover.z = muzzle(cat) + muzzle(peer); peer.mover.yaw = Math.PI;
    cat.mover.yaw = 0;
    const name = 'cat.social.' + role;
    cat.interrupt([{kind:'clip',clip:name}],'socialize'); cat.partner = peer;
    peer.action = role === 'groom_accept' ? 'cat.social.groom_lick' : 'cat.social.nose_receive';
    const mixer = new AnimationMixer(root);
    const clip = animations.find(c=>c.name === name)!;
    mixer.clipAction(clip).play();
    const age = role === 'groom_lick' ? .3 : .6;
    mixer.update(age);
    cat.step(age,{cats:[cat,peer],player:null,social:true});
    const head = root.getObjectByName('head')!, paw = root.getObjectByName('front_L_paw')!;
    const before = paw.getWorldPosition(new Vector3()), q = head.quaternion.clone();
    rig.apply(cat);
    expect(head.quaternion.angleTo(q)).toBeLessThan(.086);
    expect(before.distanceTo(paw.getWorldPosition(new Vector3()))).toBeLessThan(.005);
    expect(cat.contact, id + role).toBe(true);
    rig.restore();
    expect(head.quaternion.toArray()).toEqual(q.toArray());
  }
});
