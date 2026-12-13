import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import type { ContactPath } from './contact.ts';

const axis = new Vector3(0, 0, 1);
const target = new Vector3(), forward = new Vector3(), up = new Vector3(), side = new Vector3(), offset = new Vector3();
const pole = new Vector3(), bend = new Vector3(), aim = new Vector3(), end = new Vector3();
const desired = new Quaternion(), inverse = new Quaternion(), frame = new Matrix4();
const origin = new Vector3(), identity = new Quaternion();

/** All solve coordinates are local to the mirrored hand group. */
export class Arm {
  readonly upper: Object3D; readonly elbow: Object3D; readonly twist: Object3D; readonly wrist: Object3D;
  readonly index: Object3D; readonly palm: Object3D; readonly shoulder: Vector3;
  readonly #curl: { joint: Object3D; original: Quaternion }[];
  #flexed = false;
  constructor(rig: Object3D) {
    this.#curl = ['index_2', 'middle_2', 'ring_2'].map(name => ({ joint: rig.getObjectByName(name)!, original: new Quaternion() }));
    this.upper = rig.getObjectByName('upper_arm')!; this.shoulder = this.upper.position.clone();
    this.elbow = rig.getObjectByName('elbow')!; this.twist = rig.getObjectByName('forearm_twist')!;
    this.wrist = rig.getObjectByName('wrist')!; this.index = rig.getObjectByName('index_tip')!;
    this.palm = rig.getObjectByName('palm_contact')!;
  }
  relax(): void {
    if (!this.#flexed) return;
    for (const { joint, original } of this.#curl) joint.quaternion.copy(original);
    this.#flexed = false;
  }
  reset(): void {
    this.relax();
    this.upper.position.copy(this.shoulder);
    this.upper.quaternion.identity(); this.elbow.quaternion.identity(); this.twist.quaternion.identity(); this.wrist.quaternion.identity();
  }
  solve(group: Object3D, path: ContactPath, eye: Vector3, camera: Quaternion, weight: number): boolean {
    group.updateMatrix();
    frame.makeRotationFromQuaternion(camera).setPosition(eye).multiply(group.matrix).invert();
    target.copy(path.position).addScaledVector(path.normal, path.lift + .0015).applyMatrix4(frame);
    up.copy(path.normal).transformDirection(frame);
    this.upper.position.copy(this.shoulder);
    this.upper.position.z += .18 * weight;
    forward.subVectors(target, this.upper.position).normalize();
    side.crossVectors(up, forward);
    if (side.lengthSq() < .0001) side.set(1, 0, 0);
    side.normalize();
    forward.crossVectors(side, up).normalize();
    // The hand approaches slightly into the normal to keep the heel clear of the coat.
    if (path.zone !== 'back') forward.addScaledVector(up, -.36).normalize();
    up.crossVectors(forward, side).normalize();
    desired.setFromRotationMatrix(frame.makeBasis(side, up, forward)).slerp(identity, 1 - weight);
    if (path.zone === 'chin' || path.zone === 'tailBase') {
      this.relax();
      for (const { joint, original } of this.#curl) {
        original.copy(joint.quaternion);
        joint.rotateX(.16 * weight * Math.sin(path.phase * Math.PI * 6));
      }
      this.#flexed = true;
    }
    const pad = path.zone === 'back' ? this.palm : this.index;
    offset.copy(pad.position);
    for (let joint = pad.parent; joint && joint !== this.wrist; joint = joint.parent) {
      offset.applyQuaternion(joint.quaternion).add(joint.position);
    }
    target.sub(offset.applyQuaternion(desired)).lerp(origin, 1 - weight);
    const a = this.elbow.position.z, b = this.twist.position.z + this.wrist.position.z;
    const distance = aim.subVectors(target, this.upper.position).length();
    if (distance < Math.abs(a - b) + .004 || distance > a + b + .0001) return false;
    aim.normalize();
    const along = (a * a + distance * distance - b * b) / (2 * distance);
    // When the surface rolls away, rotate the elbow around the reach axis
    // before allowing flexion at the wrist. Preserve a downward pole at rest.
    pole.set(.48, -1, 0).addScaledVector(forward, -1.65 * weight).projectOnPlane(aim).normalize();
    bend.copy(aim).multiplyScalar(along).addScaledVector(pole, Math.sqrt(Math.max(0, a * a - along * along)));
    end.subVectors(target, this.upper.position).sub(bend).normalize();
    this.upper.quaternion.setFromUnitVectors(axis, bend.normalize());
    this.elbow.quaternion.setFromUnitVectors(axis, end.applyQuaternion(inverse.copy(this.upper.quaternion).invert()));
    this.wrist.quaternion.copy(inverse.copy(this.upper.quaternion).multiply(this.elbow.quaternion).invert()).multiply(desired);
    const angle = 2 * Math.atan2(this.wrist.quaternion.z, this.wrist.quaternion.w);
    this.twist.rotation.z = Math.max(-1.5, Math.min(1.5, Math.atan2(Math.sin(angle), Math.cos(angle))));
    this.wrist.quaternion.premultiply(inverse.copy(this.twist.quaternion).invert());
    // Reject a folded wrist even if the fingertip could mathematically meet.
    return weight === 1 && aim.copy(axis).applyQuaternion(this.wrist.quaternion).z >= .13;
  }
}
