import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { Resident } from '../cats/resident.ts';

import { blocked, FURNITURE } from './collision.ts';

const radius = .06, limit = .4;
function occupied(x: number, z: number): boolean {
  for (const box of FURNITURE) if (blocked(x, z, box, radius)) return true;
  return false;
}

export function clampCatView(p: Vector3, eye: Vector3): void {
  const distance = p.distanceTo(eye);
  if (distance > limit) p.lerp(eye, 1 - limit / distance);
  if (!occupied(p.x, p.z)) return;

  if (!occupied(eye.x, eye.z)) {
    let safe = 0, hit = 1;
    const dx = p.x - eye.x, dz = p.z - eye.z;
    for (let i = 0; i < 6; i++) {
      const t = (safe + hit) / 2;
      if (occupied(eye.x + dx * t, eye.z + dz * t)) hit = t;
      else safe = t;
    }
    p.x = eye.x + dx * safe;
    p.z = eye.z + dz * safe;
    return;
  }

  // A crouch or perch can put the eye itself inside a footprint. Reject
  // shared faces (especially the bowl seam), keeping the nearer approach side.
  let excess = Infinity, best = Infinity, x = eye.x, z = eye.z;
  function consider(cx: number, cz: number): void {
    const d = (cx - eye.x) ** 2 + (cz - eye.z) ** 2;
    const over = Math.max(0, d - limit ** 2);
    const score = (cx - p.x) ** 2 + (cz - p.z) ** 2;
    if ((over < excess || (over === excess && score < best)) && !occupied(cx, cz)) { excess = over; best = score; x = cx; z = cz; }
  }
  const pad = radius + .000001;
  for (const box of FURNITURE) {
    const nx = Math.max(box.minX, Math.min(box.maxX, eye.x));
    const nz = Math.max(box.minZ, Math.min(box.maxZ, eye.z));
    const gap = Math.hypot(eye.x - nx, eye.z - nz);
    if (gap > 0 && gap < radius) consider(nx + (eye.x - nx) * pad / gap, nz + (eye.z - nz) * pad / gap);
    consider(box.minX - pad, eye.z);
    consider(box.maxX + pad, eye.z);
    consider(eye.x, box.minZ - pad);
    consider(eye.x, box.maxZ + pad);
  }
  // Deep inside a wide prop, clearance can require more than the lag limit.
  const dy = Math.sqrt(Math.max(0, limit ** 2 - (x - eye.x) ** 2 - (z - eye.z) ** 2));
  p.set(x, Math.max(eye.y - dy, Math.min(eye.y + dy, p.y)), z);
}

/** Alternate view of the same render, leaving the patron's camera and FOV parked. */
export class CatView {
  readonly camera: PerspectiveCamera;
  target: Resident | null = null;
  readonly #position = new Vector3(); readonly #orientation = new Quaternion();
  #visible = true;
  constructor(playerCamera: PerspectiveCamera) {
    this.camera = new PerspectiveCamera(75, playerCamera.aspect, playerCamera.near, playerCamera.far);
  }
  enter(cat: Resident): void {
    this.exit();
    this.target = cat;
    // Keep the damped eye position from crossing inside its own skinned mesh.
    this.#visible = cat.root.visible; cat.root.visible = false;
    cat.eyes(this.#position, this.camera.quaternion);
    clampCatView(this.camera.position.copy(this.#position), this.#position);
  }
  exit(): void {
    if (this.target) this.target.root.visible = this.#visible;
    this.target = null;
  }
  render(dt: number, aspect: number, reduced: boolean): void {
    if (!this.target) return;
    this.target.root.visible = false;
    const camera = this.camera;
    this.target.eyes(this.#position, this.#orientation);
    camera.position.lerp(this.#position, 1 - Math.exp(-dt / (reduced ? .18 : .07)));
    clampCatView(camera.position, this.#position);
    const angle = camera.quaternion.angleTo(this.#orientation);
    if (angle > 0) camera.quaternion.slerp(this.#orientation, Math.min(1 - Math.exp(-dt / (reduced ? .29 : .12)), (reduced ? 1.5 : 2.8) * dt / angle));
    if (camera.aspect !== aspect) { camera.aspect = aspect; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
  }
}
