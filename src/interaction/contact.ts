import { sculptPoint } from '../../art/cats/luxe.ts';
import { Quaternion, SkinnedMesh, Triangle, Vector3, type Object3D } from 'three';
import type { Zone } from '../cats/brain.ts';
import type { Resident } from '../cats/resident.ts';

// Guide curves in the archived skin's bind space (millimetres). Project once,
// then follow the surface with the same skin weights and build morphs as the GPU.
const guides: Record<Zone, number[][]> = {
  cheeks: [[45,290,212],[45,297,204],[45,291,195],[45,283,202],[45,290,212]],
  chin: [[0,260,215],[0,260,232],[0,260,215]],
  head: [[0,359,216],[0,357,201],[0,350,183]],
  back: [[0,315,93],[0,302,28],[0,302,-40],[0,313,-121]],
  flank: [[60,236,67],[60,250,14],[60,236,-57],[60,223,14],[60,236,67]],
  belly: [[0,138,45],[0,143,10],[0,150,-27],[0,143,10],[0,138,45]],
  tailBase: [[0,314,-153],[0,311,-173],[0,314,-153]],
  tail: [[0,249,-263],[0,222,-292],[0,177,-321],[0,120,-345]],
  paws: [[30,31,130],[30,30,134],[30,31,130]],
};
const tri = new Triangle(), point = new Vector3(), closest = new Vector3();
class Anchor {
  a = 0; b = 0; c = 0;
  readonly weights = new Vector3();
  constructor(mesh: SkinnedMesh, xyz: number[], side: number) {
    const { index, attributes } = mesh.geometry, p = attributes.position!;
    point.fromArray(xyz).multiplyScalar(.001); point.x *= side;
    const id = mesh.geometry.userData.resident;
    if (typeof id === 'string') sculptPoint(id, point);
    let best = Infinity;
    if (!index) throw new Error('Expected indexed resident body');
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
      tri.a.fromBufferAttribute(p, a); tri.b.fromBufferAttribute(p, b); tri.c.fromBufferAttribute(p, c);
      tri.closestPointToPoint(point, closest);
      const distance = closest.distanceToSquared(point);
      if (distance >= best || !tri.getBarycoord(closest, this.weights)) continue;
      best = distance; this.a = a; this.b = b; this.c = c;
    }
  }
  sample(mesh: SkinnedMesh, position: Vector3, normal: Vector3): void {
    mesh.getVertexPosition(this.a, tri.a); mesh.getVertexPosition(this.b, tri.b); mesh.getVertexPosition(this.c, tri.c);
    const w = this.weights;
    position.copy(tri.a).multiplyScalar(w.x).addScaledVector(tri.b, w.y).addScaledVector(tri.c, w.z).applyMatrix4(mesh.matrixWorld);
    tri.getNormal(normal).transformDirection(mesh.matrixWorld);
  }
}

export class ContactPath {
  readonly position = new Vector3(); readonly normal = new Vector3();
  readonly #p = new Vector3(); readonly #n = new Vector3();
  readonly #mesh: SkinnedMesh; readonly #anchors: Anchor[];
  readonly zone: Zone; readonly side: number;
  lift = 0; phase = 0;
  constructor(mesh: SkinnedMesh, zone: Zone, side: number) {
    this.#mesh = mesh; this.zone = zone; this.side = side;
    this.#anchors = guides[zone].map(xyz => new Anchor(mesh, xyz, side));
  }
  static bind(root: Object3D, zone: Zone, side: number): ContactPath | null {
    let mesh: SkinnedMesh | null = null;
    root.traverseVisible(node => {
      if (node instanceof SkinnedMesh && node.geometry.index &&
          node.geometry.index.count > (mesh?.geometry.index?.count ?? 0)) mesh = node;
    });
    return mesh ? new ContactPath(mesh, zone, side) : null;
  }
  sample(phase: number): void {
    this.phase = phase;
    // Return above the coat, so a long stroke never runs against the grain.
    const oneWay = this.zone === 'back' || this.zone === 'head' || this.zone === 'tail';
    const u = !oneWay ? phase : phase < .75 ? phase / .75 : (1 - phase) * 4;
    this.lift = oneWay && phase > .75 ? .035 * Math.sin(Math.PI * 4 * (phase - .75)) : 0;
    const t = u * (this.#anchors.length - 1), i = Math.min(this.#anchors.length - 2, Math.floor(t));
    this.#anchors[i]!.sample(this.#mesh, this.position, this.normal);
    this.#anchors[i + 1]!.sample(this.#mesh, this.#p, this.#n);
    this.position.lerp(this.#p, t - i); this.normal.lerp(this.#n, t - i).normalize();
  }
}

export function exposed(cat: Resident, zone: Zone): boolean {
  const pose = cat.brain.action;
  if (!cat.brain.engaged || cat.brain.blink.sleeping || cat.brain.mover.moving) return false;
  if (pose === 'cat.rest.lie_side' || pose === 'cat.rest.sprawl') return true;
  return zone !== 'belly' && (pose === 'cat.rest.sit_idle' || (pose === 'cat.rest.loaf' && zone !== 'paws'));
}

// A bounded adjustment after animation. Restore before advancing the mixer
// (a joint may have no track in the next clip).
export class TouchResponse {
  #joint?: Object3D;
  readonly #rotation = new Quaternion();
  readonly #eyes: { values: number[]; index: number; value: number }[] = [];
  #face?: Object3D;
  restore(): void {
    if (!this.#joint) return;
    this.#joint.quaternion.copy(this.#rotation);
    for (const eye of this.#eyes) eye.values[eye.index] = eye.value;
    this.#joint = undefined;
  }
  pose(cat: Resident, path: ContactPath, weight: number): void {
    const { zone, side } = path;
    const yieldAway = cat.brain.meter >= .6 || cat.brain.preference(zone) > 1;
    const lean = weight * (yieldAway ? -1 : 1);
    let bone = 'head', x = 0, y = 0, z = 0;
    switch (zone) {
      case 'cheeks': y = side * .13 * lean; break;
      case 'chin': bone = 'neck_02'; x = -.18 * lean; break;
      case 'head': x = .1 * lean; break;
      case 'back': bone = 'spine_03'; x = -.07 * lean; break;
      case 'flank': bone = 'spine_02'; y = side * .095 * lean; break;
      case 'belly': bone = 'spine_01'; z = side * .085 * lean; break;
      case 'tailBase': bone = 'tail_01'; x = .18 * lean; break;
      case 'tail': bone = 'tail_06'; y = .21 * lean; break;
      case 'paws': bone = side > 0 ? 'front_L_toe' : 'front_R_toe'; x = .16 * lean; break;
    }
    const joint = cat.root.getObjectByName(bone);
    if (!joint) return;
    if (this.#face !== cat.root) {
      this.#face = cat.root; this.#eyes.length = 0;
      cat.root.traverse(node => {
        if (!(node instanceof SkinnedMesh) || !node.morphTargetInfluences) return;
        for (const key of ['squint_L', 'squint_R']) {
          const index = node.morphTargetDictionary?.[key];
          if (index !== undefined) this.#eyes.push({ values: node.morphTargetInfluences, index, value: 0 });
        }
      });
    }
    for (const eye of this.#eyes) {
      eye.value = eye.values[eye.index]!;
      if (!yieldAway) eye.values[eye.index] = Math.max(eye.value, weight * (zone === 'cheeks' ? .57 : .32));
    }
    this.#joint = joint; this.#rotation.copy(joint.quaternion);
    joint.rotateX(x); joint.rotateY(y); joint.rotateZ(z);
  }
}
