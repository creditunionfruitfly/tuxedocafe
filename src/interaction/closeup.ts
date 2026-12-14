import { Matrix4, Quaternion, Sphere, Vector3, type PerspectiveCamera, type Ray } from 'three';
import cats from '../../data/cats.json' with { type: 'json' };
import { exposed } from './contact.ts';
import { zoneGroups, type GuidedTouch } from './guided.ts';
import type { EventBus } from '../core/events.ts';
import type { Reaction, Zone } from '../cats/brain.ts';
import type { Resident } from '../cats/resident.ts';

export interface RadialItem { id: string; label: string; disabled?: boolean; hold?: boolean }
const ZONES: readonly { id: Zone; label: string }[] = [{ id: 'cheeks', label: 'Cheeks' }, { id: 'chin', label: 'Chin' }, { id: 'head', label: 'Between the ears' }, { id: 'back', label: 'Back' }, { id: 'belly', label: 'Belly' }, { id: 'tailBase', label: 'Base of the tail' }];
const PERKS = ['Catnip', 'Laser', 'Feather wand', 'Harness walk'];
const MAIN: readonly RadialItem[] = [{ id: 'pet', label: 'Pet' }, { id: 'blink', label: 'Slow blink' }, { id: 'play', label: 'Play' }, { id: 'perks', label: 'Perks' }, { id: 'leave', label: 'Leave' }];
const WATCH: readonly RadialItem[] = [{ id: 'leave', label: 'Leave' }];
const CAPTION: Record<Reaction, string> = { content: 'Purring, leaning into your hand.', warning: 'Tail lashing, ears turning back. Time to stop.', over: 'A swat! That was too much.' };
const REACH = 6, EASE = .6, SIDE = .2;
const nameOf = (id: string): string => cats.cats.find(cat => cat.id === id)?.name ?? id;

/**
 * Tap a cat for a close-up: the camera eases in, the cat decides on its own terms whether to stay,
 * and a round menu offers petting by zone, a slow blink, play and Perk previews.
 */
export class CloseUp {
  target: Resident | null = null;
  readonly #bus: EventBus; readonly #reducedMotion: () => boolean; readonly #leftHanded: () => boolean;
  readonly #canWatch: () => boolean;
  readonly #guided?: GuidedTouch;
  #group = ''; #pose: string | null = null;
  #blend = 0; #leaving = 0; #zone: Zone | null = null; #reaction: Reaction | null = null;
  readonly #sphere = new Sphere(); readonly #hit = new Vector3(); readonly #pos = new Vector3(); readonly #look = new Vector3(); readonly #quat = new Quaternion(); readonly #m = new Matrix4(); readonly #up = new Vector3(0, 1, 0);
  constructor(bus: EventBus, reducedMotion: () => boolean, leftHanded: () => boolean = () => false, canWatch: () => boolean = () => false, guided?: GuidedTouch) {
    this.#guided = guided;
    this.#bus = bus; this.#reducedMotion = reducedMotion; this.#leftHanded = leftHanded; this.#canWatch = canWatch;
    bus.on('radial:select', ({ id }) => this.#select(id));
    bus.on('radial:hold', ({ id, down }) => this.#hold(id as Zone, down));
  }
  /** The nearest resident a tap ray hits, within a few metres. */
  pick(ray: Ray, residents: readonly Resident[], reach = REACH, obstruction = Infinity): Resident | null {
    let best: Resident | null = null, distance = Math.min(reach, obstruction);
    for (const cat of residents) {
      const s = cat.root.scale.x; this.#sphere.center.copy(cat.root.position).y += .18 * s; this.#sphere.radius = .24 * s;
      if (ray.intersectSphere(this.#sphere, this.#hit)) { const d = this.#hit.distanceTo(ray.origin); if (d < distance) { distance = d; best = cat; } }
    }
    return best;
  }
  enter(cat: Resident, patron: { x: number; z: number }): void {
    this.target = cat; this.#leaving = 0; this.#zone = null; this.#reaction = null;
    const name = nameOf(cat.id);
    if (cat.brain.engage(patron, !!this.#guided)) { this.#bus.emit('notice', { text: `${name} settles down with you.` }); this.#menu(MAIN); }
    else { this.#bus.emit('notice', { text: `${name} isn't in the mood for company.` }); this.#leaving = this.#canWatch() ? 4 : 1.6; if (this.#canWatch()) this.#menu(WATCH); }
  }
  exit(keepPlan = false): void {
    this.#release(); this.target?.brain.disengage(keepPlan); this.target = null; this.#zone = null;
    if (keepPlan) this.#blend = 0;
    this.#bus.emit('radial', null);
  }
  step(dt: number, patron: { x: number; z: number }): void {
    this.#guided?.fade(dt);
    this.#blend = this.#reducedMotion() ? (this.target ? 1 : 0) : Math.max(0, Math.min(1, this.#blend + (this.target ? dt : -dt) / EASE));
    const cat = this.target;
    if (!cat) return;
    if (this.#leaving > 0) { if ((this.#leaving -= dt) <= 0) this.exit(); return; }
    if (this.#guided && cat.brain.engaged && cat.brain.wantsSpace) {
      this.#bus.emit('notice', { text: `${cat.name} needs a break.` }); cat.brain.disengage();
    }
    if (!cat.brain.engaged) { this.#release(); this.#bus.emit('radial', null); this.#leaving = 1.4; return; }
    if (!this.#zone) {
      if (this.#group && this.#pose !== cat.brain.action) this.#select(this.#group);
      return;
    }
    if (this.#guided) {
      const reason = this.#guided.step(dt, cat, patron, this.#zone);
      if (reason) { this.#release(); this.#bus.emit('notice', { text: reason }); this.#menu(MAIN); return; }
      if (!this.#guided.contact || this.#blend < 1) return;
    }
    const reaction = cat.brain.pet(this.#zone, dt, patron, !!this.#guided);
    if (reaction !== this.#reaction) { this.#reaction = reaction; this.#bus.emit('notice', { text: CAPTION[reaction] }); }
    if (reaction === 'over') { this.#release(); this.#bus.emit('radial', null); this.#leaving = 1.4; }
  }
  /** Eases the patron's camera toward a low, close view of the cat's face, framed off-centre so the round menu sits beside it. */
  apply(camera: PerspectiveCamera): void {
    const cat = this.target ?? null;
    if (this.#blend <= 0 || !cat) return;
    const s = cat.root.scale.x, p = cat.root.position, dx = camera.position.x - p.x, dz = camera.position.z - p.z, d = Math.hypot(dx, dz) || 1, e = this.#blend * this.#blend * (3 - 2 * this.#blend);
    this.#pos.set(p.x + dx / d * .8 * s, p.y + .48 * s + .08, p.z + dz / d * .8 * s); const side = (this.#leftHanded() ? -SIDE : SIDE) * s / d; this.#look.set(p.x + dz * side, p.y + .24 * s, p.z - dx * side);
    this.#quat.setFromRotationMatrix(this.#m.lookAt(this.#pos, this.#look, this.#up));
    camera.position.lerp(this.#pos, e); camera.quaternion.slerp(this.#quat, e); this.#guided?.apply(camera);
  }
  #menu(items: readonly RadialItem[]): void { this.#group = ''; this.#bus.emit('radial', { title: nameOf(this.target?.id ?? ''), center: this.#canWatch(), items }); }
  #select(id: string): void {
    const brain = this.target?.brain;
    if (!brain) return;
    const group = zoneGroups.find(menu => menu.id === id);
    if (this.#guided && id === 'pet') {
      this.#menu([...zoneGroups.map(({ id, label }) => ({ id, label })), { id: 'back', label: 'Back' }]);
    } else if (this.#guided && group) {
      const zones = group.zones.map(([id, label]) => ({ id, label, hold: true, disabled: !exposed(this.target!, id) }));
      this.#menu([...zones, { id: 'pet', label: 'Back' }]);
      this.#group = id; this.#pose = brain.action;
    } else if (this.#guided && id === 'perks') {
      this.#menu([...['Coffee','Catnip','Laser','Feather','Harness'].map(label => ({ id: 'perk:' + label, label:label==='Harness'?'Harness walk':label })), { id: 'back', label: 'Back' }]);
    } else if (id === 'pet') this.#menu([...ZONES.map(zone => ({ ...zone, hold: true })), { id: 'back', label: 'Back' }]);
    else if (id === 'perks') this.#menu([...PERKS.map(label => ({ id: `perk:${label}`, label, disabled: true })), { id: 'back', label: 'Back' }]);
    else if (id === 'back') { this.#hold(this.#zone ?? 'back' as Zone, false); this.#menu(MAIN); }
    else if (id === 'blink') this.#bus.emit('notice', { text: brain.slowBlink() ? `${nameOf(this.target!.id)} blinks slowly back.` : 'No blink back yet. Trust takes time.' });
    else if (id === 'play') { brain.playWith(); this.#bus.emit('notice', { text: 'A quick game with your hand.' }); }
    else if (id === 'leave') this.exit();
  }
  #hold(zone: Zone, down: boolean): void {
    if (down) {
      if (this.target?.brain.engaged) { this.#zone = zone; this.#reaction = null; }
      return;
    }
    this.#release();
  }
  #release(): void {
    this.#guided?.release();
    if (this.#zone) this.target?.brain.stopPetting();
    this.#zone = null;
  }
}
