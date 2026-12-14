import behavior from '../../data/behavior.json' with { type: 'json' };
import { clear, reachable, route, walkable, type Waypoint } from '../scenes/navigation.ts';

import { blocked, FURNITURE, ROOM } from '../scenes/collision.ts';

const TURN_RATE = 3.2;
export const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Moves one cat over the café floor on the fixed step: routes, turns before walking, and keeps the previous pose for interpolation. */
export class Mover {
  x: number; z: number; y = 0; yaw = 0; speed = 0;
  previousX: number; previousZ: number; previousY = 0; previousYaw = 0;
  #path: Waypoint[] = []; #speed = 0;
  #travelTick = false;
  #anchorX = 0; #anchorZ = 0; #still = 0; #elapsed = 0; #nextCheck = 0;
  #onMat(): boolean {
    const { water, food } = behavior.spots;
    return Math.hypot(this.x - water.x, this.z - water.z) < .5 || Math.hypot(this.x - food.x, this.z - food.z) < .5;
  }
  get stalled(): boolean {
    return this.moving && (this.#still >= (this.#queued && !this.#onMat() ? behavior.traffic.queueLimit : behavior.traffic.giveUp) || this.#elapsed > 45);
  }
  #attempt = 0;
  #queued = false;
  #direct = false;
  #wait = 0;
  #retry = false;
  readonly radius: number;
  /** Only the two cats in reserved, parallel passing lanes may share shoulder clearance. */
  passing: Mover | null = null;
  shoulder = 0;
  reserved: readonly Waypoint[] = [];
  readonly exits:Waypoint[]=[];
  staffPassage?: (from:Waypoint,x:number,z:number,radius:number)=>boolean;
  canPass(from:Waypoint,to:Waypoint):boolean {
    return !this.staffPassage || this.staffPassage(from,to.x,to.z,this.radius);
  }
  gap(other: Mover): number {
    return this.passing === other && other.passing === this ? this.shoulder + other.shoulder : this.radius + other.radius;
  }
  constructor(start: Waypoint, yaw = 0, scale = 1) { this.radius = .22 * scale; this.x = this.previousX = start.x; this.z = this.previousZ = start.z; this.yaw = this.previousYaw = yaw; }
  get moving(): boolean { return this.#path.length > 0; }
  get target(): Waypoint | null { return this.#path.at(-1) ?? null; }
  /** Routes over open floor; `direct` walks straight, e.g. into a litter box. False when no route exists. */
  goTo(target: Waypoint, speed: number, direct = false): boolean {
    this.#queued = this.#retry = false;
    this.#direct = direct;
    this.#elapsed = this.#wait = 0;
    this.#path = direct ? [{ ...target }] : route(this, target, undefined, this.radius);
    this.#speed = speed;
    return this.moving;
  }
  stop(): void { this.#path = []; this.speed = 0; }
  begin(): void {
    // A change of mind without displacement must not restart the progress clock.
    if (!this.#travelTick) {
      this.#anchorX = this.x; this.#anchorZ = this.z;
      this.#still = 0; this.#nextCheck = behavior.traffic.replan;
    }
    this.#travelTick = false;
    this.#attempt = 0; this.previousX = this.x; this.previousZ = this.z; this.previousY = this.y; this.previousYaw = this.yaw; this.speed = 0; }
  /** Turns toward a heading and returns the angle still to go. */
  turn(yaw: number, dt: number): number {
    const diff = wrap(yaw - this.yaw), step = Math.sign(diff) * Math.min(Math.abs(diff), TURN_RATE * dt);
    this.yaw = wrap(this.yaw + step); return diff - step;
  }
  place(x: number, z: number, y: number): void { this.x = x; this.z = z; this.y = y; }
  step(dt: number, street = false): void {
    const next = this.#path[0];
    if (!next) return;
    this.#travelTick = true;
    this.#elapsed += dt;
    this.#still += dt;
    if (!this.#queued && Math.hypot(this.x - this.#anchorX, this.z - this.#anchorZ) > .12) {
      this.#anchorX = this.x; this.#anchorZ = this.z;
      this.#still = 0; this.#nextCheck = behavior.traffic.replan;
    }
    if (this.#queued) { this.speed = 0; return; }
    if (this.#wait > 0) {
      this.#wait -= dt;
      this.#retry = this.#wait <= 0;
      this.speed = 0;
      return;
    }
    if (!this.#direct && this.#still >= this.#nextCheck) {
      this.#nextCheck += behavior.traffic.replan;
      this.#retry = true;
      return;
    }
    const dx = next.x - this.x, dz = next.z - this.z, distance = Math.hypot(dx, dz), left = this.turn(Math.atan2(dx, dz), dt);
    this.speed = this.#speed * Math.max(0, Math.cos(left));
    const advance = Math.min(distance, this.speed * dt);
    if (!this.#direct && advance > 0 && distance > 0 &&
        !clear(this, { x: this.x + dx * advance / distance, z: this.z + dz * advance / distance }, this.radius)) {
      this.#retry = true; this.speed = 0; return;
    }
    if (!this.#direct && (this.reserved.length || this.exits.length) && advance > 0) {
      const x = this.x + dx * advance / distance, z = this.z + dz * advance / distance;
      for (let i=0;i<this.reserved.length+this.exits.length;i++) {
        const p=this.reserved[i] ?? this.exits[i-this.reserved.length]!;
        const d = (x - p.x) ** 2 + (z - p.z) ** 2;
        if (d < (this.radius + .22) ** 2 && d < (this.x - p.x) ** 2 + (this.z - p.z) ** 2) {
          this.#retry = true; this.speed = 0; return;
        }
      }
    }
    if (!street && this.staffPassage && advance>0 &&
        !this.staffPassage(this,this.x+dx*advance/distance,this.z+dz*advance/distance,this.radius)) {
      this.#retry=true; this.speed=0; return;
    }
    this.#attempt = advance;
    if (distance > 1e-6) { this.x += dx / distance * advance; this.z += dz / distance * advance; }
    if (distance - advance < 1e-6) this.#path.shift();
  }
  resetProgress(): void { this.#still = 0; this.#nextCheck = behavior.traffic.replan; }
  /** After a displaced landing or tray exit, step out of the authored footprint.
   * Only the footprint already occupied can be crossed on the way back out. */
  floorExit(all: readonly Mover[]): Waypoint | undefined {
    const allowed = this.#passage(all);
    for (let ring = 1; ring <= 12; ring++) for (let i = 0; i < 16; i++) {
      const angle = i * Math.PI / 8;
      const dx = Math.sin(angle) * .1, dz = Math.cos(angle) * .1;
      const to = { x: this.x + dx * ring, z: this.z + dz * ring };
      if (!reachable(to.x, to.z) || !allowed(this, to)) continue;
      let safe = true;
      for (let j = 1; j < ring; j++) if (!fits(this, this.x + dx * j, this.z + dz * j)) safe = false;
      if (safe) return to;
    }
    return undefined;
  }
  /** Find an unobstructed way out, preferring a short retreat over another contested destination. */
  escape(all: readonly Mover[]): Waypoint | undefined {
    for (const reach of [1.2, .75, .4]) for (let i = 0; i < 16; i++) {
      const yaw = this.yaw + Math.PI + (i % 2 ? i + 1 : -i) * Math.PI / 16;
      const p = { x: this.x + Math.sin(yaw) * reach, z: this.z + Math.cos(yaw) * reach };
      if (walkable(p.x, p.z) && clear(this, p, this.radius) && this.#passage(all)(this, p)) return p;
    }
    return undefined;
  }
  /** Replan only after contact cancels progress, or when a waiting cat retries. */
  recover(all: readonly Mover[]): void {
    const goal = this.target;
    if (!goal) return;
    if (this.#attempt > 0 && Math.hypot(this.x - this.previousX, this.z - this.previousZ) < this.#attempt * .25) this.speed = 0;
    if (this.#direct) return;
    // Leave room for the current visitor to exit. Stable cast order breaks ties.
    const distance = Math.hypot(this.x - goal.x, this.z - goal.z);
    if (distance < 1.1) {
      let before = true;
      for (const other of all) {
        if (other === this) { before = false; continue; }
        const target = other.target;
        const d = Math.hypot(other.x - goal.x, other.z - goal.z);
        if (d < this.gap(other) ||
            (target && target.x === goal.x && target.z === goal.z &&
             (d < distance || (d === distance && before)))) {
          this.#queued = true;
          this.speed = 0;
          return;
        }
      }
    }
    if (this.#queued) { this.#queued = false; this.#retry = true; this.#wait = 0; }
    if (this.#wait > 0) return;
    if (!this.#retry && (this.#attempt < .0001 || Math.hypot(this.x - this.previousX, this.z - this.previousZ) > this.#attempt * .25)) return;
    this.#retry = false;
    const allowed = this.#passage(all);
    const path = allowed(goal, goal) ? route(this, goal, allowed, this.radius) : [];
    if (path.length) this.#path = path;
    else {
      this.#wait = behavior.traffic.retry;
      this.speed = 0;
    }
  }
  #passage(all: readonly Mover[]): (from: Waypoint, to: Waypoint) => boolean {
    return (from, to) => {
      if (!this.canPass(from,to)) return false;
      const dx = to.x - from.x, dz = to.z - from.z;
      const length2 = dx * dx + dz * dz;
      for (const other of all) {
        if (other === this) continue;
        const x = other.x - from.x, z = other.z - from.z;
        const t = Math.max(0, Math.min(1, (x * dx + z * dz) / (length2 || 1)));
        const gap = this.gap(other);
        if ((x - t * dx) ** 2 + (z - t * dz) ** 2 < gap * gap - 1e-9) return false;
      }
      for (let i=0;i<this.reserved.length+this.exits.length;i++) {
        const p=this.reserved[i] ?? this.exits[i-this.reserved.length]!;
        const x = p.x - from.x, z = p.z - from.z;
        const t = Math.max(0, Math.min(1, (x * dx + z * dz) / (length2 || 1)));
        if ((x - t * dx) ** 2 + (z - t * dz) ** 2 < (this.radius + .22) ** 2) return false;
      }
      return true;
    };
  }
}

function fits(cat: Mover, x: number, z: number): boolean {
  const r = cat.radius;
  if (cat.staffPassage && !cat.staffPassage(cat,x,z,r)) return false;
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
  const gap = cat.gap(anchor);
  for (let k = 0; k < (straight ? 1 : 32); k++) {
    const angle = (k % 2 ? k + 1 : -k) * Math.PI / 32;
    const c = Math.cos(angle), s = Math.sin(angle);
    const x = anchor.x + gap * (nx * c - nz * s);
    const z = anchor.z + gap * (nz * c + nx * s);
    if (!fits(cat, x, z)) continue;
    let clear = true;
    for (const other of all) {
      if (other === cat || other === anchor) continue;
      if ((x - other.x) ** 2 + (z - other.z) ** 2 < (cat.gap(other)) ** 2 - 1e-10) {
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
      const dx = b.x - a.x, dz = b.z - a.z, gap = a.gap(b);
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
  guardInterpolation(all);
  for (const cat of all) cat.recover(all);
}

/** A jump or constrained correction can cross another cat between clear endpoints.
 * Hold only the affected XZ poses for this tick. Each retry freezes at least
 * one more mover, so a chain of blocked contacts is bounded by cast size. */
function guardInterpolation(all: readonly Mover[]): void {
  for (let retry = 0; retry < all.length; retry++) {
    let changed = false;
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i]!, b = all[j]!;
      const x = b.previousX - a.previousX, z = b.previousZ - a.previousZ;
      const dx = b.x - a.x - x, dz = b.z - a.z - z;
      const travel = dx * dx + dz * dz;
      const gap = a.gap(b);
      // Never restore an initially overlapping pair (e.g. a coincident spawn).
      if (!travel || x * x + z * z < gap * gap - 1e-9) continue;
      const t = Math.max(0, Math.min(1, -(x * dx + z * dz) / travel));
      if ((b.x - a.x) ** 2 + (b.z - a.z) ** 2 >= gap * gap - 1e-9 &&
          (x + dx * t) ** 2 + (z + dz * t) ** 2 >= (gap - .01) ** 2) continue;
      a.x = a.previousX; a.z = a.previousZ;
      b.x = b.previousX; b.z = b.previousZ;
      changed = true;
    }
    if (!changed) return;
  }
}
