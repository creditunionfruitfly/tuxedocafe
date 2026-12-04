import { route, type Waypoint } from '../scenes/navigation.ts';

import { blocked, FURNITURE, ROOM } from '../scenes/collision.ts';

const TURN_RATE = 3.2;
export const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Moves one cat over the café floor on the fixed step: routes, turns before walking, and keeps the previous pose for interpolation. */
export class Mover {
  x: number; z: number; y = 0; yaw = 0; speed = 0;
  previousX: number; previousZ: number; previousY = 0; previousYaw = 0;
  #path: Waypoint[] = []; #speed = 0;
  readonly radius: number;
  constructor(start: Waypoint, yaw = 0, scale = 1) { this.radius = .22 * scale; this.x = this.previousX = start.x; this.z = this.previousZ = start.z; this.yaw = this.previousYaw = yaw; }
  get moving(): boolean { return this.#path.length > 0; }
  get target(): Waypoint | null { return this.#path.at(-1) ?? null; }
  /** Routes over open floor; `direct` walks straight, e.g. into a litter box. False when no route exists. */
  goTo(target: Waypoint, speed: number, direct = false): boolean { this.#path = direct ? [{ ...target }] : route(this, target); this.#speed = speed; return this.moving; }
  stop(): void { this.#path = []; this.speed = 0; }
  begin(): void { this.previousX = this.x; this.previousZ = this.z; this.previousY = this.y; this.previousYaw = this.yaw; this.speed = 0; }
  /** Turns toward a heading and returns the angle still to go. */
  turn(yaw: number, dt: number): number {
    const diff = wrap(yaw - this.yaw), step = Math.sign(diff) * Math.min(Math.abs(diff), TURN_RATE * dt);
    this.yaw = wrap(this.yaw + step); return diff - step;
  }
  place(x: number, z: number, y: number): void { this.x = x; this.z = z; this.y = y; }
  step(dt: number): void {
    const next = this.#path[0];
    if (!next) return;
    const dx = next.x - this.x, dz = next.z - this.z, distance = Math.hypot(dx, dz), left = this.turn(Math.atan2(dx, dz), dt);
    this.speed = this.#speed * Math.max(0, Math.cos(left));
    const advance = Math.min(distance, this.speed * dt);
    if (distance > 1e-6) { this.x += dx / distance * advance; this.z += dz / distance * advance; }
    if (distance - advance < .02) this.#path.shift();
  }
}

function fits(cat: Mover, x: number, z: number): boolean {
  const r = cat.radius;
  if (x < ROOM.minX + r || x > ROOM.maxX - r || z < ROOM.minZ + r || z > ROOM.maxZ - r) return false;
  for (const box of FURNITURE) {
    // Direct litter and perch animations can already be inside their own footprint.
    if (blocked(x, z, box, r) && !blocked(cat.x, cat.z, box, r)) return false;
  }
  return true;
}

// Only used when a straight push was blocked or a third cat closed the gap.
// Try the nearest clear point on the contact circle, alternating sides.
function settle(cat: Mover, anchor: Mover, all: readonly Mover[], nx: number, nz: number, straight: boolean): boolean {
  const gap = cat.radius + anchor.radius;
  for (let k = 0; k < (straight ? 1 : 32); k++) {
    const angle = (k % 2 ? k + 1 : -k) * Math.PI / 32;
    const c = Math.cos(angle), s = Math.sin(angle);
    const x = anchor.x + gap * (nx * c - nz * s);
    const z = anchor.z + gap * (nz * c + nx * s);
    if (!fits(cat, x, z)) continue;
    let clear = true;
    for (const other of all) {
      if (other === cat || other === anchor) continue;
      if ((x - other.x) ** 2 + (z - other.z) ** 2 < (cat.radius + other.radius) ** 2 - 1e-10) {
        clear = false;
        break;
      }
    }
    if (clear) { cat.x = x; cat.z = z; return true; }
  }
  return false;
}

/** Two deterministic XZ passes after all brains advance, before pose interpolation. */
export function separateCats(all: readonly Mover[]): void {
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i]!, b = all[j]!;
      const dx = b.x - a.x, dz = b.z - a.z, gap = a.radius + b.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 >= gap * gap - 1e-10) continue;
      const distance = Math.sqrt(d2);
      // Preserve approach order at coincident centers, with a stable tie break.
      const px = b.previousX - a.previousX, pz = b.previousZ - a.previousZ;
      const prior = distance ? 0 : Math.hypot(px, pz);
      const nx = distance ? dx / distance : prior ? px / prior : 1;
      const nz = distance ? dz / distance : prior ? pz / prior : 0;
      const activeA = a.speed > .001, activeB = b.speed > .001;
      const share = activeA === activeB ? .5 : activeA ? 1 : 0;
      if (pass === 0) {
        const push = gap - distance;
        const ax = a.x - nx * push * share, az = a.z - nz * push * share;
        const bx = b.x + nx * push * (1 - share), bz = b.z + nz * push * (1 - share);
        if (fits(a, ax, az) && fits(b, bx, bz)) {
          a.x = ax; a.z = az; b.x = bx; b.z = bz;
          continue;
        }
      }
      // Prefer an axial correction for either cat before trying a sideways one.
      if (share > 0 && settle(a, b, all, -nx, -nz, true)) continue;
      if (share < 1 && settle(b, a, all, nx, nz, true)) continue;
      if (share > 0 && settle(a, b, all, -nx, -nz, false)) continue;
      if (share < 1) settle(b, a, all, nx, nz, false);
    }
  }
}
