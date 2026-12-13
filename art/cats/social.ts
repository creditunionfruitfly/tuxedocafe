import { Document, type Node } from '@gltf-transform/core';
import { MeshoptDecoder } from 'meshoptimizer';
import { Euler, Quaternion, Vector3 } from 'three';
import catalog from '../../data/animation-catalog.json' with { type: 'json' };
import { io, saveAsset } from '../../tools/art/gltf.ts';

type Rig = Map<string, Node>;
const turn = (x = 0, y = 0, z = 0) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));
const ease = (a: number, b: number, frame: number) => {
  const t = Math.max(0, Math.min(1, (frame - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const sides = ['L', 'R'] as const;

// Pitch the chest about the first vertebra and refold each arm to the
// original carpal target. Preserve the paw orientation through the bow.
function bow(rig: Rig, pose: Map<string, Quaternion>, pitch: number) {
  const pos = (name: string) => new Vector3(...rig.get(name)!.getWorldTranslation());
  const hinge = pos('spine_01'), tilt = turn(pitch);
  pose.set('spine_01', tilt);
  for (const side of sides) {
    const arm = 'front_' + side;
    const shoulder = pos(arm + '_upper'), elbow = pos(arm + '_fore'), wrist = pos(arm + '_wrist');
    const upper = elbow.clone().sub(shoulder), lower = wrist.clone().sub(elbow);
    const target = wrist.clone().sub(shoulder.sub(hinge).applyQuaternion(tilt).add(hinge));
    const length = (v: Vector3) => Math.hypot(v.y, v.z);
    const angle = (v: Vector3) => Math.atan2(-v.z, -v.y);
    const a = length(upper), b = length(lower), c = length(target);
    const alpha = angle(target) + Math.acos((a * a + c * c - b * b) / (2 * a * c));
    const beta = angle(target) - Math.acos((b * b + c * c - a * a) / (2 * b * c));
    const first = alpha - angle(upper), second = beta - angle(lower);
    pose.set(arm + '_upper', turn(first - pitch));
    pose.set(arm + '_fore', turn(second - first));
    pose.set(arm + '_wrist', turn(-second));
    const error = upper.applyQuaternion(turn(first)).add(lower.applyQuaternion(turn(second))).distanceTo(target);
    if (!(error < .0001)) throw new Error(`Unplanted ${arm}: ${error} m`);
  }
}

function sample(rig: Rig, clip: string, f: number, frames: number) {
  const pose = new Map<string, Quaternion>();
  const beat = (a: number, b: number, c: number, d: number) => ease(a, b, f) * (1 - ease(c, d, f));
  const phase = 2 * Math.PI * f / frames, side = clip.endsWith('_r') ? -1 : 1;
  let pitch = 0, yaw = 0, roll = 0, chin = 0, ear = 0, jaw = 0, lift = 0, flick = 0;
  switch (clip) {
    case 'approach_arc_l': case 'approach_arc_r':
      yaw = side * (.43 * beat(0, 10, 17, 31) - .11 * beat(17, 30, 31, 36));
      pitch = -.12 * beat(1, 12, 20, 36); ear = .17 * beat(0, 6, 17, 32);
      lift = beat(0, 14, 32, 38); flick = .08; break;
    case 'nose_offer': case 'nose_receive': {
      const offer = clip === 'nose_offer', reach = beat(offer ? 2 : 6, 18, 24, 34);
      pitch = reach * (.31 + .026 * Math.sin(phase * 5)); chin = -.34 * reach;
      yaw = (offer ? 1 : -1) * .19 * beat(24, 30, 31, 36); ear = .16 * reach;
      lift = .75 * beat(0, 11, 27, 36); break;
    }
    case 'cheek_pass_l': case 'cheek_pass_r': {
      const press = beat(3, 15, 29, 36);
      yaw = side * press * (.41 - .63 * ease(18, 34, f)); roll = -side * .39 * press;
      pitch = .16 * press; chin = -.42 * beat(12, 31, 36, 47);
      ear = -.34 * press; lift = beat(0, 14, 36, 48); flick = .13; break;
    }
    case 'groom_offer':
      pitch = -.18 * beat(1, 8, 10, 17) + .28 * beat(10, 23, 27, 35);
      chin = -.22 * beat(12, 22, 27, 35); ear = .28 * beat(1, 8, 20, 34); break;
    case 'groom_accept':
      pitch = .31 * beat(9, 18, 32, 38); yaw = -.31 * beat(10, 23, 32, 40);
      roll = .38 * beat(12, 24, 33, 39); ear = -.48 * beat(9, 21, 33, 39); break;
    case 'groom_lick':
      pitch = .42 * beat(0, 9, 14, 27); chin = .15 * beat(0, 8, 11, 16) - .29 * beat(11, 22, 23, 30);
      jaw = .24 * beat(5, 10, 18, 24); ear = .12 * beat(0, 9, 18, 30); break;
    case 'play_crouch': case 'play_reply': {
      const reply = clip === 'play_reply', drop = beat(reply ? 6 : 0, reply ? 13 : 7, 20, 27);
      bow(rig, pose, (reply ? .16 : .23) * drop);
      pitch = -.29 * drop; yaw = .14 * Math.sin(phase * 2) * drop;
      ear = .24 * drop; lift = .47 * drop; flick = .19; break;
    }
    case 'play_break':
      pitch = -.28 * beat(0, 6, 11, 23); yaw = .51 * beat(3, 12, 16, 27);
      ear = -.28 * beat(0, 5, 13, 24); flick = .21; break;
    case 'avert_gaze': case 'yield_sideways': {
      const look = beat(1, 9, frames - 7, frames);
      yaw = (clip === 'avert_gaze' ? -.81 : .62) * look;
      pitch = .17 * look; ear = -.4 * look; flick = .074; break;
    }
    default: throw new Error(`Missing social pose for ${clip}`);
  }
  pose.set('neck_01', turn(pitch * .55, yaw * .25));
  pose.set('neck_02', turn(pitch * .45, yaw * .3, roll * .21));
  pose.set('head', turn(chin, yaw * .45, roll * .79));
  if (jaw || clip === 'groom_lick') pose.set('jaw', turn(jaw));
  for (const s of sides) {
    const sign = s === 'L' ? 1 : -1;
    pose.set(`ear_${s}_01`, turn(ear, yaw * .25, sign * ear * .48));
    pose.set('eye_' + s, turn(-pitch * .19, yaw * .22));
    pose.set('whisker_' + s, turn(0, -sign * ear * .85));
  }
  for (let i = 1; i <= 12; i++) {
    const lag = Math.sin(phase * 2 - .39 * i) * Math.sin(phase / 2);
    pose.set('tail_' + String(i).padStart(2, '0'), turn(lift * (i === 1 ? .93 : i < 9 ? .21 : -.074), flick * lag * i / 12));
  }
  return pose;
}

export async function makeSocialClips() {
  // Clone only the restored bind hierarchy. The archived clips, LODs and
  // expressions remain byte-for-byte unchanged.
  await MeshoptDecoder.ready;
  const archive = await io.read('public/assets/art/cats/cat_anims.glb');
  const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene('Paired encounters'), rig: Rig = new Map();
  for (const bone of archive.getRoot().listNodes()) {
    const node = doc.createNode(bone.getName()).setTranslation(bone.getTranslation()).setRotation(bone.getRotation());
    rig.set(bone.getName(), node);
    const parent = bone.getParentNode();
    (parent ? rig.get(parent.getName())! : scene).addChild(node);
  }
  const { fps, socialClips } = catalog;
  if (fps !== 30 || new Set(socialClips.map(c => c.name)).size !== 14) throw new Error('Invalid paired animation inventory');
  for (const clip of socialClips) {
    const frames = Math.round(clip.durationS * fps);
    const animation = doc.createAnimation(clip.name).setExtras({ ...clip, fps, frames: frames + 1 });
    const times = doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(Float32Array.from({ length: frames + 1 }, (_, i) => i / fps));
    const tracks = new Map<string, number[]>();
    for (let i = 0; i <= frames; i++) {
      for (const [name, rotation] of sample(rig, clip.name.slice('cat.social.'.length), i, frames)) {
        if (name === 'root' || !rig.has(name)) throw new Error(`Invalid animation target ${name}`);
        if (!tracks.has(name)) tracks.set(name, []);
        tracks.get(name)!.push(...rotation.toArray());
      }
    }
    for (const [name, values] of tracks) {
      if (values.length !== 4 * (frames + 1) || !values.every(Number.isFinite)) throw new Error(`Invalid ${clip.name} / ${name}`);
      if (clip.loop && values.some((v, i) => i < 4 && Math.abs(v - values.at(i - 4)!) > .00001)) throw new Error('Loop seam in ' + clip.name);
      if (values.every((v, i) => v === (i % 4 === 3 ? 1 : 0))) continue;
      const output = doc.createAccessor().setBuffer(buffer).setType('VEC4').setArray(new Float32Array(values));
      const sampler = doc.createAnimationSampler().setInput(times).setOutput(output).setInterpolation('LINEAR');
      animation.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(rig.get(name)!).setTargetPath('rotation').setSampler(sampler));
    }
  }
  const path = 'public/assets/art/cats/cat_social.glb';
  const stats = await saveAsset(doc, path, 0);
  const clips = (await io.read(path)).getRoot().listAnimations();
  if (socialClips.some(c => !clips.find(a => a.getName() === c.name && a.listChannels().length))) throw new Error('Lost paired clip during export');
  return stats;
}
