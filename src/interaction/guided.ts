import { Matrix4, Quaternion, Vector3, type PerspectiveCamera } from 'three';
import behavior from '../../data/behavior.json' with { type: 'json' };
import type { Resident } from '../cats/resident.ts';
import type { Zone } from '../cats/brain.ts';
import type { Settings } from '../input/settings.ts';
import { clear, walkable, type Waypoint } from '../scenes/navigation.ts';
import { ContactPath, exposed, TouchResponse } from './contact.ts';
import type { Hand } from './hand.ts';

const up = new Vector3(0, 1, 0), view = new Matrix4(), look = new Vector3(), side = new Vector3();
const handClearance = .025;
const alternateAngles = [30, -30, 60, -60, 90, -90].map(degrees => degrees * Math.PI / 180);
const clearReach = (eye: Vector3, spot: Vector3) =>
  walkable(eye.x, eye.z, handClearance) && clear(eye, spot, handClearance);
const timing = behavior.petting;
const ease = (t: number): number => t * t * (3 - 2 * t);
export const zoneGroups = [
  { id: 'face', label: 'Face', zones: [['cheeks','Rub cheek'], ['chin','Scratch chin'], ['head','Between the ears']] },
  { id: 'body', label: 'Body', zones: [['back','Stroke back'], ['flank','Rub flank'], ['belly','Rub belly']] },
  { id: 'tips', label: 'Tail & paws', zones: [['tailBase','Scratch tail base'], ['tail','Stroke tail'], ['paws','Touch paw']] },
] as const;

/** Owns a single voluntary contact. Camera and arm use the same fixed-step frame. */
export class GuidedTouch {
  readonly #hand: Hand; readonly #settings: Settings; readonly #carrying: () => boolean;
  readonly #response = new TouchResponse();
  readonly #eye = new Vector3(); readonly #orientation = new Quaternion();
  #time = 0; #frame = 0; #path: ContactPath | null = null;
  contact: Zone | null = null;
  constructor(hand: Hand, settings: Settings, carrying: () => boolean) {
    this.#hand = hand; this.#settings = settings; this.#carrying = carrying;
  }
  restore(): void { this.#response.restore(); }
  release(): void {
    this.#hand.release(); this.restore();
    this.contact = null; this.#time = 0; this.#path = null;
  }
  fade(dt: number): void {
    if (!this.#path) this.#frame = this.#settings.reducedMotion ? 0 : Math.max(0, this.#frame - dt / timing.frameSeconds);
  }
  apply(camera: PerspectiveCamera): void {
    camera.position.lerp(this.#eye, ease(this.#frame));
    camera.quaternion.slerp(this.#orientation, ease(this.#frame));
  }
  #compose(cat: Resident, path: ContactPath): void {
    const { zone, position, side: sign } = path;
    if (zone === 'chin') this.#eye.set(.17 * sign, -.095, .43);
    else if (zone === 'tail' || zone === 'tailBase') this.#eye.set(.35 * sign, .29, -.24);
    else if (zone === 'back' || zone === 'flank' || zone === 'belly') this.#eye.set(.45 * sign, .26, .06);
    else this.#eye.set(.28 * sign, zone === 'cheeks' ? .1 : .27, .34);
    this.#eye.applyQuaternion(cat.root.quaternion);
    if (zone === 'belly') this.#eye.set(path.normal.x, 0, path.normal.z).normalize().multiplyScalar(.41).addScaledVector(up, .19);
    this.#eye.add(position);
    this.#eye.y = Math.max(.075, this.#eye.y);
    // A chair or wall can occupy the preferred view. Try nearby angles
    // around the same contact point once, before starting the stroke.
    if (!clearReach(this.#eye, position)) {
      side.subVectors(this.#eye, position);
      for (const angle of alternateAngles) {
        this.#eye.copy(side).applyAxisAngle(up, angle * sign).add(position);
        if (clearReach(this.#eye, position)) break;
      }
    }
    side.subVectors(this.#eye, position).cross(up).normalize();
    look.copy(position).addScaledVector(side, this.#settings.leftHanded ? .106 : -.106);
    this.#orientation.setFromRotationMatrix(view.lookAt(this.#eye, look, up));
  }
  step(dt: number, cat: Resident, patron: Waypoint, zone: Zone): string | null {
    this.contact = null;
    if (this.#carrying()) return 'Put down what you’re carrying first.';
    this.#time += dt;
    if (!this.#path && !this.#settings.holdToggle && this.#time < this.#settings.holdMs / 1000) return null;
    if (!exposed(cat, zone)) return 'Give them space until they’re comfortable.';
    if (!this.#path) {
      cat.render(1);
      const facing = cat.root.rotation.y;
      const lateral = (patron.x - cat.root.position.x) * Math.cos(facing) - (patron.z - cat.root.position.z) * Math.sin(facing);
      const sign = Math.abs(lateral) < .06 ? (this.#settings.leftHanded ? -1 : 1) : Math.sign(lateral);
      this.#path = ContactPath.bind(cat.root, zone, sign);
      if (!this.#path) return 'There’s no clear spot for your hand.';
      this.#time = 0;
    }
    const path = this.#path;
    this.#frame = this.#settings.reducedMotion ? 1 : Math.min(1, this.#frame + dt / timing.frameSeconds);
    const delay = this.#settings.reducedMotion ? timing.reachSeconds : timing.frameSeconds;
    const age = this.#time - delay;
    const phase = (Math.max(0, age) / timing.strokeSeconds) % 1;
    if (age > 0) this.#response.pose(cat, path, Math.min(1, age / timing.reachSeconds) * (.75 + .25 * Math.sin(phase * Math.PI * 2)));
    cat.root.updateMatrixWorld(true);
    path.sample(phase);
    const p = path.position;
    if (p.y < .008 * cat.root.scale.x || (zone === 'belly' && path.normal.y < -.55)) return 'That spot is tucked away.';
    // The hand moves with the close-up camera. The walking position only
    // determines which side we approach from, never the length of the reach.
    if (this.#time === 0) this.#compose(cat, path);
    if (!clearReach(this.#eye, p)) return 'That spot is blocked.';
    const weight = ease(Math.min(1, this.#time / timing.reachSeconds));
    const reached = this.#hand.reach(path, this.#eye, this.#orientation, this.#settings.leftHanded, weight);
    if (!reached && weight === 1) return 'That spot is out of reach.';
    if (reached && this.#frame === 1 && path.lift < .001) this.contact = zone;
    return null;
  }
}
