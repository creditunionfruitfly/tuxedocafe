import { AdditiveAnimationBlendMode, AnimationMixer, AnimationUtils, Group, LoopOnce, LoopRepeat, Matrix4, Mesh, Quaternion, Vector3, type AnimationAction, type AnimationClip, type MeshStandardMaterial, type Object3D, type WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { behavior } from './locations.ts';
import cats from '../../data/cats.json' with { type: 'json' };
import builds from '../../data/cat-builds.json' with { type: 'json' };
import catalog from '../../data/animation-catalog.json' with { type: 'json' };
import { SocialPose } from './social-pose.ts';
import { Encounters, muzzle } from './encounter.ts';
import { assetUrl, optionalAssetUrl } from '../core/assets.ts';
import type { Rng } from '../core/rng.ts';
import { residentLod, type Tier } from '../core/tiers.ts';
import { reachable, type Waypoint } from '../scenes/navigation.ts';
import { separateCats } from './mover.ts';
import { Brain, type World } from './brain.ts';
import { castDetail } from './detail.ts';
import { addDuchessFur } from './duchess-fur.ts';
import { applyResidentTextures, loadResidentTextures } from './surfaces.ts';

export interface Resident { readonly id: string; readonly name: string; readonly root: Object3D; readonly brain: Brain; step(dt: number, world: World): void; render(alpha: number): void; eyes(position: Vector3, orientation: Quaternion): void }
export interface Cast { readonly encounters?: Encounters | null; view?: ReturnType<typeof castDetail>['view']; readonly residents: readonly Resident[]; step(dt: number, player: { x: number; z: number } | null): void; dispose(): void }
const SPACING = .8, FADE = .25;
const CATALOG = new Map<string,{layer:string; loop:boolean; durationS:number; authoredSpeed?:number; overWalk?:boolean}>(
  [...catalog.clips, ...catalog.socialClips].map(clip => [clip.name, clip]));
const EYE_FORWARD = new Quaternion(0, 1, 0, 0); // The rig faces +Z; a Three camera looks down -Z.
/** Bands that pick the base gait clip from real speed (m/s at adult scale). */
const gaitFor = (speed: number): string => speed < .05 ? 'cat.loco.idle' : speed < 1.15 ? 'cat.loco.walk' : speed < 2.5 ? 'cat.loco.trot' : 'cat.loco.gallop';
export { residentLod };
export const residentScale = (id: string): number => {
  const model = cats.cats.find(cat => cat.id === id)!.model;
  return (builds.builds as Record<string, { scale: number }>)[model.build]!.scale * model.scale;
};

const biscuitBodyFat = cats.cats.find(cat => cat.id === 'biscuit')!.model.morphs?.bodyFat ?? 0;
const pepperEarLength = cats.cats.find(cat => cat.id === 'pepper')!.model.overrides?.ears?.length ?? 1;
const wafflesHeadGirth = cats.cats.find(cat => cat.id === 'waffles')!.model.overrides?.head?.girth ??
  builds.builds.chunky.groups.head.girth;
const kitten = builds.builds.kitten;

// Head-local millimetres, in addition to Clementine's kitten socket adjustment.
const eyeInsetMm: Readonly<Record<string, number>> = {
  mochi: 2, waffles: 2.25, pepper: 2, biscuit: 2,
  clementine: 1.25, juniper: 2, pixel: 2, duchess: 2,
};
const eyeInset = (id: string): number => (eyeInsetMm[id] ?? 2) / 1000;

// Eye clips only rotate. Keep the pre-inset socket positions for the POV midpoint.
function cameraSocket(head: Object3D, name: string, id: string) {
  const eye = head.getObjectByName(name);
  if (!eye) return undefined;
  const position = eye.position.clone();
  position.z += eyeInset(id);
  return { parent: eye.parent, position };
}

function applyKittenProportions(root: Object3D, scale: number): void {
  const head = root.getObjectByName('head');
  if (head) {
    const { girth, length } = kitten.groups.head;
    head.scale.set(girth, girth, length);
    for (const child of head.children) {
      if (child.name === 'jaw') continue;
      const eye = child.name.startsWith('eye_');
      const width = eye ? kitten.groups.eyes.girth : 1;
      child.scale.set(width / girth, width / girth, width / length);
      if (eye) {
        // Align the globe with the wider, more lateral headKitten lid aperture.
        child.position.x *= 1.12;
        child.position.z -= .0017;
        child.scale.x *= 1.14;
      } else if (child.name.startsWith('ear_')) {
        child.scale.x *= kitten.groups.ears.girth;
        child.scale.y *= kitten.groups.ears.length;
      }
    }
  }

  const paw = root.getObjectByName('hind_L_paw');
  const foot = new Vector3();
  const originalY = paw?.getWorldPosition(foot).y ?? 0;
  for (const group of ['spine', 'frontLegs', 'hindLegs', 'tail'] as const) {
    const { length } = kitten.groups[group];
    for (const name of builds.groups[group]) {
      for (const child of root.getObjectByName(name)?.children ?? []) {
        // Shoulder translations are driven by the locomotion clips.
        if (!child.name.endsWith('_scapula')) child.position.multiplyScalar(length);
      }
    }
  }
  if (paw) {
    // Lower the shortened stance without editing the shared pelvis and root tracks.
    const stance = new Group();
    stance.position.y = (originalY - paw.getWorldPosition(foot).y) / scale;
    stance.add(...root.children);
    root.add(stance);
  }
}

export function applyResidentBuild(root: Object3D, id: string): number {
  const scale = residentScale(id);
  root.scale.setScalar(scale);
  const morph = id === 'clementine' ? 'headKitten' : 'bodyFat';
  const weight = id === 'clementine' ? kitten.morphs.headKitten :
    id === 'waffles' ? builds.builds.chunky.morphs.bodyFat :
    id === 'duchess' ? builds.builds.senior.morphs.bodyFat : id === 'biscuit' ? biscuitBodyFat : undefined;
  if (weight !== undefined) {
    root.traverse(node => {
      if (!(node instanceof Mesh) || !node.morphTargetInfluences) return;
      const target = node.morphTargetDictionary?.[morph];
      if (target !== undefined) node.morphTargetInfluences[target] = weight;
    });
  }
  if (id === 'waffles') {
    const head = root.getObjectByName('head');
    if (head) {
      head.scale.set(wafflesHeadGirth, wafflesHeadGirth, 1);
      for (const child of head.children) {
        if (child.name === 'jaw') continue;
        // Move the sockets with the head while preserving eye and ear size.
        child.scale.set(1 / wafflesHeadGirth, 1 / wafflesHeadGirth, 1);
      }
    }
  } else if (id === 'clementine') {
    applyKittenProportions(root, scale);
  } else if (id === 'pepper') {
    for (const name of ['ear_L_01', 'ear_R_01']) {
      const base = root.getObjectByName(name);
      // Ear animation drives rotation. Stretch the ear and tip along the rest up axis.
      if (base) base.scale.y = pepperEarLength;
    }
  }
  // Globes and corneas are skinned to these joints. The lid aperture is part
  // of cat_body (blink/squint morphs), not a separate transform on any LOD.
  const head = root.getObjectByName('head');
  for (const child of head?.children ?? []) {
    if (child.name === 'eye_L' || child.name === 'eye_R') child.position.z -= eyeInset(id);
  }
  return scale;
}

/** A spot on open floor away from the cats already placed, from this cat's own stream. */
export function startSpot(rng: Rng, taken: readonly Waypoint[]): Waypoint {
  for (let tries = 0; tries < 40; tries++) {
    const spot = { x: rng.range(-4.5, 4.5), z: rng.range(-4.5, 2.5) };
    if (reachable(spot.x, spot.z) && taken.every(other => Math.hypot(other.x - spot.x, other.z - spot.z) > SPACING)) return spot;
  }
  return { x: .6, z: -1.5 };
}

/** Tray occupants can change between social encounters. Refresh their short-lived
 * reservations separately, without appending to long-lived social paths. */
export function reserveTrayExits(brains:readonly Brain[]):void {
  for (const cat of brains) cat.mover.exits.length=0;
  for (const visitor of brains) if (visitor.tray>=0) {
    const exit=behavior.litter[visitor.tray]!.from;
    for (const cat of brains) if (cat!==visitor) cat.mover.exits.push(exit);
  }
}

/** Every resident on the shared master mesh, each with its own coat, iris, build scale and RNG stream. */
export async function loadCast(tier: Tier, world: Rng, renderer: WebGLRenderer, lifebreather = false): Promise<Cast> {
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const supplement = lifebreather && optionalAssetUrl('art/cats/cat_social.glb');
  const [model, anims, maps, social, far] = await Promise.all([
    loader.loadAsync(assetUrl(`art/cats/cat_master_${residentLod(tier)}.glb`)), loader.loadAsync(assetUrl('art/cats/cat_anims.glb')),
    loadResidentTextures(cats.cats.map(cat => cat.id), tier, renderer, lifebreather),
    supplement ? loader.loadAsync(supplement).catch(() => null) : null,
    lifebreather && tier !== 'low' ? loader.loadAsync(assetUrl('art/cats/cat_master_lod2.glb')) : null,
  ]);
  // Additive layers are authored against a reference pose; convert them once for every cat's mixer.
  const clips = new Map<string, AnimationClip>(anims.animations.map(clip => [clip.name, clip]));
  if (social) for (const clip of social.animations) clips.set(clip.name,clip);
  const encounters = social && catalog.socialClips.every(clip => clips.has(clip.name)) ? new Encounters() : null;
  for (const [name, clip] of clips) {
    if (CATALOG.get(name)?.layer !== 'additive') continue;
    const additive = clip.clone(), [refName, refSeconds] = String(clip.userData?.additiveReference ?? '').split('@'), ref = clips.get(refName ?? '');
    AnimationUtils.makeClipAdditive(additive, ref ? Math.round(Number(refSeconds ?? 0) * 30) : 0, ref ?? additive, 30);
    additive.blendMode = AdditiveAnimationBlendMode; clips.set(name, additive);
  }
  const owned = new Set<{ dispose(): void }>(), placed: Waypoint[] = [], brains: Brain[] = [];
  for (const mapsForCat of maps) for (const texture of Object.values(mapsForCat)) if (texture) owned.add(texture);
  model.scene.traverse(node => { if (node instanceof Mesh) { owned.add(node.geometry); const m = node.material as MeshStandardMaterial; owned.add(m); if (m.map) owned.add(m.map); } });
  const residents = cats.cats.map((cat, index): Resident & { animate(dt: number): void } => {
    const rng = world.fork(`cat:${cat.id}`);
    const start = cat.id === 'mochi' ? { x: .6, z: -1.5 } : startSpot(rng, placed);
    placed.push(start);
    const root = clone(model.scene);
    const scale = applyResidentBuild(root, cat.id);
    const strideScale = cat.model.build === 'kitten' ? kitten.groups.frontLegs.length : 1;
    const head = root.getObjectByName('head') ?? root, eyeL = cameraSocket(head, 'eye_L', cat.id), eyeR = cameraSocket(head, 'eye_R', cat.id), rotation = new Matrix4();
    root.traverse(node => {
      if (!(node instanceof Mesh)) return;
      node.castShadow = true; node.frustumCulled = false;
      const material = (node.material as MeshStandardMaterial).clone(); node.material = material; owned.add(material);
      applyResidentTextures(node, material, maps[index]!, cat.id);
    });
    if (cat.id === 'duchess') addDuchessFur(root, tier, maps[index]!.body, owned);
    const brain = new Brain(cat.id, rng, start, scale), mover = brain.mover, mixer = new AnimationMixer(root), actions = new Map<string, AnimationAction>();
    const pose = encounters ? new SocialPose(root) : null;
    brains.push(brain);
    const action = (name: string): AnimationAction | null => {
      let found = actions.get(name);
      const clip = clips.get(name);
      if (!found && clip) { found = mixer.clipAction(clip); found.setLoop(CATALOG.get(name)?.loop ? LoopRepeat : LoopOnce, Infinity); found.clampWhenFinished = true; actions.set(name, found); }
      return found ?? null;
    };
    // The base gait loops always run; their weights follow speed, and an action fades them out.
    const gaits = ['cat.loco.idle', 'cat.loco.walk', 'cat.loco.trot', 'cat.loco.gallop'].map(name => action(name)!);
    for (const gait of gaits) { gait.play(); gait.setEffectiveWeight(0); }
    gaits[0]!.time = rng.range(0, gaits[0]!.getClip().duration);
    const weights = new Map<AnimationAction, number>();
    let accumulated = 0;
    let current: AnimationAction | null = null, currentId = -1, transition = 0, transitionName: string | null = null;
    const fade = (target: AnimationAction, goal: number, dt: number, rate: number): void => {
      const w = weights.get(target) ?? 0, next = w + Math.max(-dt * rate, Math.min(dt * rate, goal - w));
      weights.set(target, next); target.setEffectiveWeight(next); if (next > 0 && !target.isRunning()) target.play();
    };
    return {
      id: cat.id, name: cat.name, root, brain,
      eyes(position, orientation) {
        head.updateWorldMatrix(true, false);
        if (eyeL?.parent === head && eyeR?.parent === head) position.copy(eyeL.position).lerp(eyeR.position, .5);
        else if (head === root) position.set(0, .29, .29); // Standing placeholder without a head joint.
        else position.set(0, .0215, .0535);
        position.z += .025;
        // During a greeting the other muzzle can be millimetres from the eye
        // socket. Ease back inside the hidden viewer before the near plane cuts it.
        const peer = brain.partner;
        if (peer) {
          const clearance = Math.hypot(mover.x - peer.mover.x, mover.z - peer.mover.z) - muzzle(brain) - muzzle(peer);
          const t = Math.max(0, Math.min(1, (.24 - clearance) / .24));
          position.z -= .13 * t * t * (3 - 2 * t) / scale;
        }
        position.applyMatrix4(head.matrixWorld);
        orientation.setFromRotationMatrix(rotation.extractRotation(head.matrixWorld)).multiply(EYE_FORWARD);
      },
      step(dt, shared) {
        brain.step(dt, shared);
      },
      animate(dt) {
        pose?.restore();
        for (const pulse of brain.pulses) {
          if (pulse === 'cat.loco.start' || pulse === 'cat.loco.stop') { if (!brain.action) { transitionName = pulse; transition = CATALOG.get(pulse)?.durationS ?? .5; } continue; }
          action(pulse)?.reset().setEffectiveWeight(1).play();
        }
        transition -= dt;
        const wanted = brain.action === 'cat.react.walk_away' && !mover.speed ? null : brain.action ?? (transition > 0 ? transitionName : null), id = brain.action ? brain.actionId : transition > 0 ? -2 : -1;
        if (id !== currentId) {
          current?.fadeOut(FADE); current = wanted ? action(wanted) : null; currentId = id;
          current?.reset().setEffectiveWeight(1).fadeIn(FADE).play();
        }
        if (current && wanted === 'cat.react.walk_away') current.timeScale = Math.max(.3, mover.speed / (.85 * scale * strideScale));
        // Median stance displacement on the authored 30 Hz clips (m/s).
        // The low clip is an action and must be scaled independently of gait.
        if (current && wanted === 'cat.perk.harness_low_walk') current.timeScale = mover.speed / (.3 * scale);
        const speed = mover.speed / scale, gait = gaitFor(speed), base = current && !CATALOG.get(current.getClip().name)?.overWalk ? 0 : 1;
        for (const g of gaits) {
          fade(g, g.getClip().name === gait ? base : 0, dt, 1 / FADE);
          const name = g.getClip().name;
          const authored = brain.walk && name === 'cat.loco.walk' ? .583 : CATALOG.get(name)?.authoredSpeed ?? 0;
          if (authored) g.timeScale = Math.max(.3, speed / (authored * strideScale));
        }
        for (const [name, layer] of actions) if (CATALOG.get(name)?.layer === 'additive' && CATALOG.get(name)?.loop) fade(layer, brain.layers.includes(name) ? 1 : 0, dt, 4);
        for (const name of brain.layers) { const layer = action(name); if (layer && !weights.has(layer)) fade(layer, 0, dt, 4); }
        accumulated += dt;
        if (brain.walk || !root.userData.distant || brain.partner || brain.engaged || brain.pulses.length || accumulated >= 1 / 15) {
          mixer.update(accumulated); accumulated = 0;
          pose?.apply(brain);
        }
      },
      render(alpha) {
        let turn = mover.yaw - mover.previousYaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        root.position.set(mover.previousX + (mover.x - mover.previousX) * alpha, mover.previousY + (mover.y - mover.previousY) * alpha, mover.previousZ + (mover.z - mover.previousZ) * alpha);
        root.rotation.y = mover.previousYaw + turn * alpha;
      },
    };
  });
  const detail = lifebreather ? castDetail(residents, far?.scene, maps, owned, tier, renderer) : undefined;
  // Reuse these arrays on every tick. The travelling cat still updates its own
  // needs and mixer here, but cannot block a tray, social meeting or café route.
  const indoor: Brain[] = [], movers: Brain['mover'][] = [];
  const shared = { player: null as Waypoint | null, cats: indoor, social: !!encounters };
  return {
    residents, encounters, view: detail?.view,
    step(dt, player) {
      shared.player = player;
      indoor.length = movers.length = 0;
      for (const cat of brains) if (!cat.walk?.outside) {
        indoor.push(cat); movers.push(cat.mover);
      }
      encounters?.step(dt,shared);
      reserveTrayExits(indoor);
      for (const resident of residents) resident.step(dt, shared);
      separateCats(movers);
      for (const resident of residents) resident.animate(dt);
    },
    dispose() { detail?.dispose(); for (const item of owned) item.dispose(); },
  };
}
