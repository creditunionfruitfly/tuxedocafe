import { muzzleRetraction } from '../../art/cats/luxe.ts';
import { Mesh, Quaternion, Vector3, type Object3D } from 'three';
import type { Brain } from './brain.ts';
import { muzzle } from './encounter.ts';

const aim = new Vector3(), tip = new Vector3(), toward = new Vector3();
const turn = new Quaternion(), orientation = new Quaternion();
const names = ['head','neck_02','neck_01','spine_05','spine_04','spine_03'];
const legs = ['front_L','front_R','hind_L','hind_R'];
const soft = ['squint_L','squint_R','cheekPuff','whiskerForward'];
const tense = ['earFlatten_L','earFlatten_R','noseWrinkle','mouthOpen'];
const envelope = (age: number, at: number, end: number) => Math.max(0, Math.min(1, age / at, (end - age) / .24));

/** One bounded CCD sweep, in each joint's local frame. All targets are temporary:
 * no applied angle becomes the input to the following mixer evaluation. */
function reach(end: Object3D, offset: Vector3, target: Vector3, joints: Object3D[], limit: number) {
  for (const joint of joints) {
    end.localToWorld(tip.copy(offset));
    joint.worldToLocal(tip);
    joint.worldToLocal(toward.copy(target));
    if (tip.lengthSq() < 1e-8 || toward.lengthSq() < 1e-8) continue;
    turn.setFromUnitVectors(tip.normalize(),toward.normalize());
    orientation.identity().rotateTowards(turn,joint.name === 'head' ? Math.min(limit,.085) : limit);
    joint.quaternion.multiply(orientation);
  }
}

/** A selective post-mixer pass. World-space targets are derived in the current rig's
 * frame, so a render interpolation fraction cannot move the simulation roots. */
export class SocialPose {
  readonly #root: Object3D;
  readonly #head: Object3D;
  readonly #neck: Object3D[];
  readonly #ears: Object3D[];
  readonly #tail: Object3D[];
  readonly #feet: { paw: Object3D; chain: Object3D[]; plant: Vector3 }[];
  readonly #saved: {bone:Object3D; q:Quaternion}[];
  readonly #faces: {values:number[]; index:number; original:number; angry:boolean}[] = [];
  readonly #nose = new Vector3(0,-.011,.084);
  readonly #origin = new Vector3();
  #applied = false;
  constructor(root: Object3D) {
    this.#root = root;
    const bone = (name: string) => root.getObjectByName(name)!;
    this.#neck = names.map(bone);
    this.#head = this.#neck[0]!;
    this.#ears = ['ear_L_01','ear_R_01'].map(bone);
    this.#tail = ['tail_08','tail_09','tail_10','tail_11'].map(bone);
    this.#feet = legs.map(leg => ({
      paw:bone(leg + '_paw'), plant:new Vector3(),
      chain:(leg.startsWith('front') ? ['wrist','fore','upper'] : ['metatarsal','hock','shin']).map(j => bone(leg + '_' + j)),
    }));
    this.#saved = [...this.#neck,...this.#ears,...this.#tail,...this.#feet.flatMap(f=>f.chain)]
      .map(bone => ({bone, q:new Quaternion()}));
    root.traverse(node => {
      if (!(node instanceof Mesh) || !node.morphTargetInfluences || !node.morphTargetDictionary) return;
      for (const key of [...soft, ...tense]) {
        const index = node.morphTargetDictionary[key];
        if (index !== undefined) this.#faces.push({values:node.morphTargetInfluences,index,original:0,angry:tense.includes(key)});
      }
    });
  }
  restore() {
    if (!this.#applied) return;
    for (const {bone,q} of this.#saved) bone.quaternion.copy(q);
    for (const face of this.#faces) face.values[face.index] = face.original;
    this.#applied = false;
  }
  apply(cat: Brain) {
    cat.contact = false;
    const peer = cat.partner, clip = cat.action;
    if (!peer || !clip || (!clip.startsWith('cat.social.') && !clip.startsWith('cat.react.'))) return;
    this.#applied = true;
    for (const {bone,q} of this.#saved) q.copy(bone.quaternion);
    const age = cat.actionSeconds, danger = clip.startsWith('cat.react.');
    const rub = clip.startsWith('cat.social.cheek_pass'), licking = clip === 'cat.social.groom_lick';
    const nose = clip.startsWith('cat.social.nose_') || licking || peer.action === 'cat.social.groom_lick';
    const w = envelope(age,licking ? .3 : .5,licking ? 1 : rub ? 1.45 : 1.2);
    for (const f of this.#faces) {
      f.original = f.values[f.index]!;
      if (f.angry === danger) f.values[f.index] = Math.max(f.original,w * (danger ? .75 : .25));
    }
    for (const ear of this.#ears) ear.rotateX(w * (danger ? -.24 : .08));
    for (let i=0;i<this.#tail.length;i++) this.#tail[i]!.rotateY(.07 * Math.sin(5 * age - .45 * i) * w);
    if ((!nose && !rub) || w <= 0) return;
    const me = cat.mover, other = peer.mover;
    const dx = other.x - me.x, dz = other.z - me.z;
    const forward = dx * Math.sin(me.yaw) + dz * Math.cos(me.yaw);
    const side = dx * Math.cos(me.yaw) - dz * Math.sin(me.yaw);
    const y = .289 * (Math.min(cat.scale,peer.scale) + .25 * Math.abs(cat.scale - peer.scale));
    if (rub) aim.set(Math.sign(side) * .04, y / cat.scale, .24);
    else aim.set(side / 2 / cat.scale, (y + (licking ? .008 * Math.cos(12 * age) : 0)) / cat.scale,
      (forward * muzzle(cat) / (muzzle(cat) + muzzle(peer)) - .002) / cat.scale);
    this.#root.localToWorld(aim);
    for (const foot of this.#feet) foot.paw.getWorldPosition(foot.plant);
    this.#nose.set(0, -.004, .084 - muzzleRetraction(cat.id));
    reach(this.#head,this.#nose,aim,this.#neck,(cat.id === 'clementine' ? .21 : .135) * w);
    for (const {paw,plant,chain} of this.#feet) {
      reach(paw,this.#origin,plant,chain,.1 * w);
      reach(paw,this.#origin,plant,chain,.1 * w);
    }
    this.#head.localToWorld(tip.copy(this.#nose));
    cat.contact = rub ? me.passing === other && Math.abs(side) < me.gap(other) + .02 &&
      forward > -.05 && forward < muzzle(cat) + muzzle(peer) : tip.distanceTo(aim) < .026;
  }
}
