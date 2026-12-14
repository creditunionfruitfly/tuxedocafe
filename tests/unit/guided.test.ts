import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { AnimationMixer, PerspectiveCamera, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { EventBus } from '../../src/core/events.ts';
import { createRng } from '../../src/core/rng.ts';
import { Brain } from '../../src/cats/brain.ts';
import { applyResidentBuild, type Resident } from '../../src/cats/resident.ts';
import { DEFAULT_SETTINGS } from '../../src/input/settings.ts';
import { ContactPath } from '../../src/interaction/contact.ts';
import { createHand } from '../../src/interaction/hand.ts';
import { GuidedTouch, zoneGroups } from '../../src/interaction/guided.ts';
import { CloseUp } from '../../src/interaction/closeup.ts';
import cats from '../../data/cats.json' with { type: 'json' };

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(() => ({
  name: 'rig-only', loadTexture: () => Promise.resolve(new Texture()),
}));
const load = (name: string) => loader.parseAsync(Uint8Array.from(readFileSync(`public/assets/art/${name}.glb`)).buffer, '');
const [rig, body, clips] = await Promise.all([load('hand'), load('cats/cat_master_lod2'), load('cats/cat_anims')]);
const patron = { x: 0, z: 1.1 }, dt = 1 / 30;
function fixture(id: string, leftHanded = false) {
  const root = clone(body.scene);
  const brain = new Brain(id, createRng('guide'), { x: 0, z: 0 }, applyResidentBuild(root, id));
  const cat: Resident = { id, brain, name: id, root, step() {}, render() {}, eyes() {} };
  brain.engaged = true; brain.action = 'cat.rest.sit_idle';
  const camera = new PerspectiveCamera(), hand = createHand(camera);
  hand.setModel(clone(rig.scene), rig.animations); hand.update(true, false, leftHanded);
  const settings = { ...DEFAULT_SETTINGS, leftHanded };
  const guided = new GuidedTouch(hand, settings, () => false);
  const pose = (name: string) => {
    const mixer = new AnimationMixer(root);
    mixer.clipAction(clips.animations.find(a => a.name === name)!).play();
    mixer.update(.65); root.updateMatrixWorld(true); brain.action = name;
  };
  pose('cat.rest.sit_idle');
  return { cat, hand, camera, brain, guided, settings, pose };
}

it('solves against all nine moving skin regions on all eight builds, including mirrored fingertips', () => {
  const failures: string[] = [];
  for (const { id } of cats.cats) for (const left of [true, false]) {
    const { cat, hand, guided, camera, pose } = fixture(id, left);
    for (const { zones } of zoneGroups) for (const [zone] of zones) {
      pose(zone === 'belly' ? 'cat.rest.lie_side' : 'cat.rest.sit_idle');
      let error: string | null = null;
      for (let i = 0; i < 25; i++) {
        guided.restore(); hand.step(dt);
        error = guided.step(dt, cat, patron, zone);
        if (error || guided.contact) break;
      }
      if (error || guided.contact !== zone) failures.push([id, left, zone, error].join(' '));
      else {
        guided.apply(camera); camera.updateMatrixWorld(true);
        const pad = hand.group.getObjectByName(zone === 'back' ? 'palm_contact' : 'index_tip')!;
        const path = ContactPath.bind(cat.root, zone, left ? -1 : 1)!;
        path.sample(0);
        const distance = pad.getWorldPosition(new Vector3()).distanceTo(path.position);
        if (distance > .004) failures.push([id, left, zone, distance].join(' '));
        for (let i = 0; i < 40; i++) {
          guided.restore(); hand.step(dt); error = guided.step(dt, cat, patron, zone);
          if (error) { failures.push([id, left, zone, i, error].join(' ')); break; }
          const wrist = hand.group.getObjectByName('wrist')!;
          if (new Vector3(0, 0, 1).applyQuaternion(wrist.quaternion).z < .13) {
            failures.push([id, left, zone, i, 'wrist flexion'].join(' ')); break;
          }
        }
      }
      guided.release();
    }
  }
  expect(failures).toEqual([]);
});

it('keeps short taps and hidden zones silent, then releases a latched stroke', () => {
  const { cat, brain, guided, hand, settings } = fixture('mochi');
  const bus = new EventBus(), closeup = new CloseUp(bus, () => true, undefined, undefined, guided);
  closeup.target = cat;
  const hold = (id: string, down: boolean) => bus.emit('radial:hold', { id, down });
  const run = (ticks: number) => {
    for (let i = 0; i < ticks; i++) { guided.restore(); hand.step(dt); closeup.step(dt, patron); }
  };
  const start = brain.affinity;
  hold('head', true); run(4); hold('head', false); run(40);
  hold('belly', true); run(40); hold('belly', false);
  expect(brain.affinity).toBe(start); expect(brain.meter).toBe(0);
  settings.holdToggle = true; hold('cheeks', true); run(40);
  expect(brain.affinity).toBeGreaterThan(start); expect(guided.contact).toBe('cheeks');
  hold('cheeks', false); expect(guided.contact).toBeNull(); expect(brain.strokeQuality).toBe(0);
  const after = brain.affinity; run(40); expect(brain.affinity).toBe(after);
});

it('reaches from the accepted close-up even when the walking spot is across a table', () => {
  const { cat, brain, guided, hand } = fixture('mochi');
  const bus = new EventBus(), closeup = new CloseUp(bus, () => false, undefined, undefined, guided);
  const acrossRoom = { x: -4, z: -1.2 };
  closeup.target = cat;
  bus.emit('radial:hold', { id: 'cheeks', down: true });
  const start = brain.affinity;
  for (let i = 0; i < 35; i++) {
    guided.restore(); hand.step(dt); closeup.step(dt, acrossRoom);
  }
  expect(guided.contact).toBe('cheeks');
  expect(brain.affinity).toBeGreaterThan(start);
  expect(acrossRoom).toEqual({ x: -4, z: -1.2 });
  brain.disengage();
  closeup.step(dt, acrossRoom);
  expect(guided.contact).toBeNull();
  expect(brain.strokeQuality).toBe(0);
});

it('finds a clear angle by a table but never reaches through the furniture', () => {
  const { cat, guided, hand, settings, camera } = fixture('mochi');
  settings.holdToggle = true;
  // Facing the table edge at z = -1.25, the default camera would be inside it.
  const cheek = ContactPath.bind(cat.root, 'cheeks', 1)!;
  cheek.sample(0);
  cat.root.position.set(-2, 0, -1.25 - cheek.position.z - .12);
  for (let i = 0; i < 24; i++) {
    guided.restore(); hand.step(dt);
    expect(guided.step(dt, cat, patron, 'cheeks')).toBeNull();
  }
  expect(guided.contact).toBe('cheeks');
  guided.apply(camera);
  expect(camera.position.z).toBeLessThanOrEqual(-1.25 - .025);
  guided.release();
  cat.root.position.z += .15;
  expect(guided.step(dt, cat, patron, 'cheeks')).toBe('That spot is blocked.');
  expect(guided.contact).toBeNull();
});

it('observes individual preferences, warning and withdrawal', () => {
  const { brain } = fixture('pepper');
  expect(brain.preference('flank')).toBe(3); expect(brain.preference('head')).toBe(1);
  expect(fixture('waffles').brain.preference('back')).toBe(.5);
  expect(fixture('clementine').brain.preference('paws')).toBe(3);
  brain.meter = .61; expect(brain.pet('flank', dt, patron, true)).toBe('warning');
  brain.meter = .999; expect(brain.pet('flank', dt, patron, true)).toBe('over');
  expect(brain.engaged).toBe(false); expect(brain.engage(patron, true)).toBe(false);
});
