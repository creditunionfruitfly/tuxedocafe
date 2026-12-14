import type { HarnessWalk } from './harness.ts';
import type { Cuddle } from '../maven/cuddle.ts';
import { behavior } from './locations.ts';
import catalog from '../../data/animation-catalog.json' with { type: 'json' };
import cats from '../../data/cats.json' with { type: 'json' };
import type { Rng } from '../core/rng.ts';
import { ROOM } from '../scenes/collision.ts';
import { clear, reachable, walkable, type Waypoint } from '../scenes/navigation.ts';
import { Mover, wrap } from './mover.ts';
import { perkPlan, perkUtility, type Invitation } from './perk.ts';
import { CatBlink } from './blink.ts';

export type Need = keyof typeof behavior.needRise;
export type Gait = keyof typeof behavior.gaitSpeed;
type Satisfy = Partial<Record<Need, number>>;
export type Step =
  | { kind: 'go'; to: Waypoint; gait: Gait; speed?: number; direct?: boolean; clip?: string; layers?: readonly string[]; satisfy?: Satisfy }
  | { kind: 'face'; yaw: number }
  | { kind: 'clip'; clip: string; seconds?: number; layers?: readonly string[]; pulse?: readonly string[]; satisfy?: Satisfy }
  | { kind: 'jump'; clip: string; to: { x: number; z: number; y: number } };
export interface World { readonly player: Waypoint | null; readonly cats: readonly Brain[]; readonly social?: boolean }
type Perch = (typeof behavior.perches)[number];

const CLIPS = new Map([...catalog.clips, ...catalog.socialClips].map(clip => [clip.name, clip]));
export const clipSeconds = (name: string): number => CLIPS.get(name)?.durationS ?? 1;
const NEEDS = Object.keys(behavior.needRise) as Need[];
const PAIRS = behavior.pairs as Record<string, string>;
export const pairOf = (a: string, b: string): string => PAIRS[`${a}|${b}`] ?? PAIRS[`${b}|${a}`] ?? 'neutral';
const GOALS = ['rest', 'eat', 'drink', 'litter', 'groom', 'explore', 'window', 'perch', 'play', 'zoomies', 'seekPlayer', 'avoidPlayer', 'socialize', 'scratch'] as const;
export type Goal = (typeof GOALS)[number] | 'perk' | 'cuddle' | 'harness';
export type Zone = keyof typeof behavior.petting.zones;
export type Reaction = 'content' | 'warning' | 'over';
const C = (name: string): string => `cat.${name}`;
const COMMITTED = new Set<Goal>(['window', 'perch', 'litter', 'cuddle']);
const RESTING = new Set(['rest.sit_idle', 'rest.loaf', 'rest.lie_side', 'rest.sprawl', 'rest.sleep_curl'].map(C));
const SLOW_BLINK = C('social.slow_blink'), SLEEP = C('rest.sleep_curl'), HOLD_FOR_PATRON = 1e9;
const faceTo = (from: Waypoint, to: Waypoint): number => Math.atan2(to.x - from.x, to.z - from.z);

/**
 * One cat's mind (README Cats: behavior spec): needs rise, a utility scorer re-thinks every 0.5–2 s with
 * inertia and seeded noise, and the winning goal becomes a plan of steps that plays the clip catalog.
 * Runs on the fixed step with the cat's own RNG stream and never obeys the player.
 */
export class Brain {
  readonly mover: Mover; readonly traits: (typeof cats.cats)[number]['traits']; readonly needs = {} as Record<Need, number>;
  readonly blink: CatBlink;
  readonly cap: number; affinity: number; goal: Goal = 'rest';
  action: string | null = null; actionId = 0; layers: readonly string[] = []; pulses: string[] = [];
  #plan: Step[] = []; #fresh = true; #time = 0; #think: number; #from = { x: 0, z: 0, y: 0 }; #turn = 0;
  #cooldown: Record<string, number> = {}; #playerDistance = Infinity; #committed = false;
  /** Close-up state: the cat chose to stay with the patron, and its overstimulation meter (README). */
  engaged = false; meter = 0; #petting = false; #extra: string[] = []; #queued: string[] = [];
  /** Read after close-up input on the same fixed step. Zero when there is no contented stroke. */
  strokeQuality = 0;
  get actionSeconds(): number { return this.#time; }
  readonly id: string; readonly rng: Rng; readonly scale: number;
  constructor(id: string, rng: Rng, start: Waypoint, scale = 1) {
    this.id = id; this.rng = rng; this.scale = scale;
    this.blink = new CatBlink(rng.fork('eyelids'));
    const cat = cats.cats.find(entry => entry.id === id)!;
    this.#responder = cat.catnipResponder; this.traits = cat.traits; this.mover = new Mover(start, rng.range(-Math.PI, Math.PI), scale);
    this.cap = rng.range(cat.maxAffinityRange[0]!, cat.maxAffinityRange[1]!); this.affinity = this.cap * rng.range(.1, .3);
    for (const need of NEEDS) this.needs[need] = rng.range(.1, .6);
    this.#think = rng.range(0, behavior.rethinkSeconds[1]!);
  }
  staff:Cuddle|null=null;
  walk:HarnessWalk|null=null;
  /** Preserve a committed jump arc and the single-lane litter exit while staff route. */
  reserves(p:Waypoint,r:number):boolean {
    if (!this.#committed) return false;
    const gap=(r+this.mover.radius)**2;
    let from:Waypoint=this.mover;
    for (const step of this.#plan) {
      if (step.kind!=='jump' && step.kind!=='go') continue;
      if (step.kind==='jump' || step.direct) {
        const dx=step.to.x-from.x,dz=step.to.z-from.z,x=p.x-from.x,z=p.z-from.z;
        const t=Math.max(0,Math.min(1,(x*dx+z*dz)/(dx*dx+dz*dz||1)));
        if ((x-t*dx)**2+(z-t*dz)**2<gap) return true;
      }
      from=step.to;
    }
    return false;
  }
  invitation: Invitation | null = null;
  #answer: Invitation | null = null;
  #aim = {x:0,z:0};
  #responder = false;
  readonly dirty = [false,false];
  stress = 0;
  tray = -1;
  willing(kind: Invitation['kind'] | 'harness'): boolean {
    if (this.walk || this.engaged || this.partner || this.wantsSpace || this.meter>=.6 || this.mover.y!==0 ||
        (this.#cooldown.avoidHand??0)>0 || this.busy || (this.#committed && this.#plan.length)) return false;
    if (kind==='catnip') return this.#responder && (this.#cooldown.nip??0)<=0;
    if (kind==='lap') return this.affinity>=behavior.perk.lapBond && (this.#cooldown.lap??0)<=0;
    return true;
  }
  watchRefill(station: 'food'|'water'): void {
    const spot = behavior.spots[station], me = this.mover;
    if (this.walk?.outside || this.blink.sleeping || Math.hypot(spot.x-me.x,spot.z-me.z)>behavior.perk.refillRange ||
        Math.cos(faceTo(me,spot)-me.yaw)<0 || !clear(me,spot,.05)) return;
    this.affinity += (this.cap-this.affinity)*behavior.perk.refillBond;
    this.#cooldown[station] = behavior.perk.refillSeconds;
  }
  partner: Brain | null = null;
  contact = false;
  get socialReady(): boolean { return (this.#cooldown.greet ?? 0) <= 0; }
  socialBreak(): void { this.#cooldown.greet = behavior.encounter.cooldown; }
  get planDone(): boolean { return this.#plan.length === 0; }
  get available(): boolean {
    if (this.walk || !this.socialReady || this.partner || this.busy || this.engaged || this.meter >= .6 || this.mover.y !== 0 || this.blink.sleeping ||
        (this.#committed && this.#plan.length) || (this.#cooldown.avoidHand ?? 0) > 0) return false;
    if (this.#plan[0]?.kind === 'go' && this.#plan[0].direct) return false;
    return this.goal === 'explore' || this.goal === 'socialize' || this.goal === 'play' ||
      (this.goal === 'rest' && (!this.#plan.length || this.action === 'cat.rest.sit_idle'));
  }
  get busy(): boolean { const step = this.#plan[0]; return step?.kind === 'jump' || (step?.kind === 'clip' && !CLIPS.get(step.clip)?.loop && !this.#fresh); }
  /** Replaces whatever the cat is doing; perk and reaction scenes use this. */
  interrupt(plan: Step[], goal: Goal = this.goal): void {
    this.partner = null;
    this.mover.stop();
    this.#plan = plan; this.#fresh = true; this.goal = goal;
    if (goal!=='litter' || !plan.length) this.tray = -1;
    if (goal!=='perk' || !plan.length) this.#answer = null;
    // Perches, the litter box and deep sleep run to their end: no cat is left on a shelf or mid-nap.
    this.#committed = (goal==='perk' && (this.#answer?.kind==='lap'||this.#answer?.kind==='catnip')) || COMMITTED.has(goal) || plan.some(step => step.kind === 'clip' && step.clip === C('rest.sleep_curl'));
  }
  step(dt: number, world: World): void {
    this.mover.begin();
    // A paid resident waits for the patron at the title screen. Loading a
    // save before starting play must not consume the rest of their outing.
    if (this.walk?.waitingPaid) return;
    const previousPulses = this.pulses;
    this.pulses = this.#queued; this.#queued = previousPulses; this.#queued.length = 0;
    for (const need of NEEDS) this.needs[need] = Math.min(1, this.needs[need] + behavior.needRise[need] * dt);
    for (const key in this.#cooldown) this.#cooldown[key]! -= dt;
    const tuning = behavior.perk;
    this.stress = !this.walk?.outside && (this.dirty[0] || this.dirty[1]) ? Math.min(1,this.stress+dt*tuning.stressRise) : Math.max(0,this.stress-dt*tuning.stressRecovery);
    if (this.walk) this.walk.step(dt, world);
    else this.#indoor(dt, world);
    this.#run(dt, world);
    this.staff?.support(this);
    if (!this.#petting) this.meter = Math.max(0, this.meter - behavior.petting.drain * dt);
    if (this.engaged) this.layers = [...this.layers, ...this.#extra];
    const relaxed = this.meter < .6 && (this.#petting || (this.action ? RESTING.has(this.action) || this.action === 'cat.social.head_rub' : !this.mover.moving));
    if (this.blink.step(dt, this.action === SLEEP ? 'asleep' : relaxed ? 'relaxed' : 'alert', this.pulses.includes(SLOW_BLINK))) this.pulses.push(SLOW_BLINK);
    this.#petting = false; this.#extra.length = 0; this.strokeQuality = 0;
  }
  #indoor(dt: number, world: World): void {
    const me = this.mover;
    if (this.tray>=0 && this.dirty[this.tray] && this.#plan[0]?.kind==='go' && !this.#plan[0].direct) this.interrupt([], 'explore');
    if (this.#answer && this.goal==='perk') this.#checkOffer();
    if (!this.engaged && !this.#plan.length && me.y === 0 && !walkable(me.x, me.z, me.radius)) {
      const floor = me.floorExit(world.cats.map(cat => cat.mover));
      if (floor) {
        this.interrupt([{ kind: 'go', to: floor, gait: 'walk', direct: true }], 'explore');
        this.#committed = true;
      }
    }
    const free = !this.partner && !this.busy && !(this.#committed && this.#plan.length) && !this.engaged;
    if (free) this.#react(world, dt);
    if ((this.#think -= dt) <= 0) {
      this.#think = this.rng.range(behavior.rethinkSeconds[0]!, behavior.rethinkSeconds[1]!);
      if (free) this.#rethink(world);
    }
    if (!world.social && free && this.#canGreet()) this.#meet(world);
  }
  #checkOffer(): void {
    const reply = this.#answer!, first = this.#plan[0];
    if (reply.kind==='lap') {
      if (reply===this.invitation && !this.wantsSpace && this.meter<.6) return;
      // Finish an airborne jump. Once settled, stand up and take the reserved route down.
      if (first?.kind==='jump' || this.action==='cat.move.land') return;
      if (!this.mover.y) this.interrupt([], 'explore');
      else if (first?.kind==='clip') { this.#plan.shift(); this.#fresh=true; }
      return;
    }
    const expired = this.invitation!==reply || this.meter>=.6 || this.wantsSpace;
    const moved = Math.hypot(reply.x-this.#aim.x,reply.z-this.#aim.z)>.45;
    if (expired || (moved && !this.busy && this.#time>.25)) {
      this.interrupt([], 'explore');
      this.#think=0;
    }
  }
  get wantsSpace(): boolean {
    const n = this.needs;
    return this.blink.sleeping || Math.max(n.hunger, n.thirst, n.litter, n.energy) >= behavior.encounter.urgent;
  }
  /** A patron came close for a close-up. The cat decides, on its own terms, whether to stay. */
  engage(patron: Waypoint, guided = false): boolean {
    if (this.walk || this.partner || this.blink.sleeping || (guided && (this.meter >= .6 || this.wantsSpace))) return false;
    if (this.busy || (this.#committed && this.#plan.length) || (this.#cooldown.avoidHand ?? 0) > 0) { if (!this.busy && !this.#committed) this.interrupt(this.#away(patron), 'avoidPlayer'); return false; }
    const chance = Math.min(.95, Math.max(.1, this.affinity / this.cap * .5 + this.affinity * .5 + this.traits.sociability * .3 - .15));
    if (this.rng.next() > chance) { this.interrupt(this.#away(patron), 'avoidPlayer'); return false; }
    this.engaged = true;
    if (!guided) this.meter = 0;
    // A resting cat can share its current pose. Never roll it over for the patron.
    const resting = this.#plan[0];
    if (guided && resting?.kind === 'clip' && resting.clip === this.action && RESTING.has(resting.clip)) {
      this.#plan = [resting]; resting.seconds = HOLD_FOR_PATRON;
      return true;
    }
    this.interrupt([{ kind: 'face', yaw: faceTo(this.mover, patron) }, { kind: 'clip', clip: C('rest.sit_down') }, { kind: 'clip', clip: C('rest.sit_idle'), seconds: HOLD_FOR_PATRON, layers: [C('layer.tail_up')] }], 'seekPlayer');
    return true;
  }
  disengage(keepPlan = false): void {
    if (!this.engaged) return;
    this.engaged = false;
    if (!keepPlan) { this.interrupt([]); return; }
    // Finish the current action, but never leave an indefinite interaction sit behind.
    const last = this.#plan.at(-1);
    if (last?.kind === 'clip' && last.seconds === HOLD_FOR_PATRON) last.seconds = Math.max(8, this.#plan.length === 1 ? this.#time + 3 : 0);
  }
  preference(zone: Zone): number {
    const profile = cats.cats.find(cat => cat.id === this.id)!;
    if ((profile.dislikedZones ?? cats.defaults.dislikedZones).includes(zone)) return 3;
    return (profile.likedZones ?? cats.defaults.likedZones).includes(zone) ? .5 : 1;
  }
  /** One fixed step of stroking a zone; returns how the cat feels about it. */
  pet(zone: Zone, dt: number, patron: Waypoint, guided = false): Reaction {
    const p = behavior.petting, factor = guided ? this.preference(zone) : zone === 'belly' && this.traits.sociability > .85 ? 1 : p.zones[zone];
    this.#petting = true; this.meter += p.rise * this.traits.touchSensitivity * factor * dt;
    if (this.meter >= 1) {
      this.affinity = Math.max(0, this.affinity - p.overLoss); this.#cooldown.avoidHand = p.avoidSeconds; this.engaged = false;
      const swat: Step[] = this.traits.boldness > .6 ? [{ kind: 'clip', clip: C('react.swat'), layers: [C('layer.ears_back')] }] : [];
      this.interrupt([...swat, ...this.#away(patron)], 'avoidPlayer');
      return 'over';
    }
    if (this.meter >= .6) { this.#extra = [C('layer.tail_lash'), C('layer.ears_back')]; if (this.rng.next() < dt * 2) this.#queued.push(C('layer.skin_twitch')); return 'warning'; }
    this.affinity += p.bondRate * (1 / factor) * (this.cap - this.affinity) * dt;
    this.strokeQuality = Math.min(1, p.zones.cheeks / factor);
    this.#extra = [C('layer.purr_breath'), C('layer.lean_in')];
    return 'content';
  }
  /** The hand left: stopping in the warning band earns a little trust (README). */
  stopPetting(): void {
    if (this.#petting && this.meter >= .6 && this.meter < 1) this.affinity = Math.min(this.cap, this.affinity + behavior.petting.stopBonus);
    this.#petting = false; this.strokeQuality = 0; this.#extra = [];
  }
  /** A slow blink from the patron; a trusting cat returns it. */
  slowBlink(): boolean {
    if (this.affinity < this.cap * .3) return false;
    this.#queued.push(SLOW_BLINK); this.affinity = Math.min(this.cap, this.affinity + .005); return true;
  }
  /** A short play bout with the patron's hand, then back to sitting with them. */
  playWith(): void {
    const plan: Step[] = [C('play.bat_left'), C('play.pounce'), C('play.bat_right')].map(clip => ({ kind: 'clip', clip, layers: [C('layer.ears_forward')], satisfy: { play: .15 } }));
    this.interrupt([...plan, { kind: 'clip', clip: C('rest.sit_idle'), seconds: HOLD_FOR_PATRON, layers: [C('layer.tail_up')] }], 'seekPlayer');
    this.affinity = Math.min(this.cap, this.affinity + .01);
  }
  score(goal: Goal, world: World): number {
    const n = this.needs, t = this.traits, near = world.player ? Math.hypot(world.player.x - this.mover.x, world.player.z - this.mover.z) : Infinity;
    switch (goal) {
      case 'harness': return this.walk?.utility() ?? 0;
      case 'cuddle': return this.staff?.score(this) ?? 0;
      case 'rest': return n.energy * 1.1;
      case 'perk': return this.invitation ? perkUtility(this,this.invitation,world) : 0;
      case 'eat': return n.hunger + ((this.#cooldown.food??0)>0 ? .55 : 0);
      case 'drink': return n.thirst + ((this.#cooldown.water??0)>0 ? .55 : 0);
      case 'litter': return (this.dirty[0] && this.dirty[1]) || world.cats.some(other => other !== this && other.goal === 'litter' && other.#plan.length) ? 0 : n.litter * (n.litter > .5 ? 1.2 : .5);
      case 'groom': return n.grooming * .8;
      case 'explore': {
        // Prefer clearing the shared staff lane over settling into a nap there.
        // Only the utility scorer makes this choice, before any committed clip.
        if (this.staff && !this.#plan.length && this.mover.y===0 && this.#serviceLane(this.mover)) return 1.4;
        return .22 + t.boldness * .1;
      }
      case 'window': return .14 + (1 - t.sociability) * .12;
      case 'perch': return .12 + t.boldness * .12;
      case 'play': return n.play * (.4 + t.playfulness * .6);
      case 'zoomies': return n.energy < .5 ? n.play * (.3 + t.playfulness) : 0;
      case 'seekPlayer': return world.player ? n.social * t.sociability * (.4 + this.affinity) : 0;
      case 'avoidPlayer': return near < 1.4 ? (1 - this.affinity) * (1 - t.boldness) * 1.2 : 0;
      case 'socialize': {
        if (world.social && (!this.socialReady || (this.staff && this.wantsSpace))) return 0;
        const peer = this.#companion(world);
        if (!peer) return 0;
        const trusted = world.social && pairOf(this.id, peer.id) === 'friendly';
        return n.social * (t.sociability + (trusted ? .5 : 0));
      }
      case 'scratch': return (this.#cooldown.scratch ?? 0) <= 0 ? .3 : 0;
    }
  }
  #rethink(world: World): void {
    let best: Goal = this.goal, top = -Infinity;
    for (const goal of GOALS) {
      const value = this.score(goal, world) + this.rng.range(-behavior.noise, behavior.noise) + (goal === this.goal && this.#plan.length ? behavior.inertia : 0);
      if (value > top) { top = value; best = goal; }
    }
    if (this.staff?.open) {
      const score=this.score('cuddle',world);
      if (score>0 && score+this.rng.range(-behavior.noise,behavior.noise)>top) {
        const plan=this.staff.invite(this);
        if (plan.length) return this.interrupt(plan,'cuddle');
      }
    }
    if (this.invitation) {
      const score = this.score('perk',world);
      if (score>0 && score+this.rng.range(-behavior.noise,behavior.noise)>top) best='perk';
    }
    if (best !== this.goal || !this.#plan.length) this.interrupt(this.#build(best, world), best);
  }
  #canGreet(): boolean {
    const me = this.mover;
    if (this.walk || this.engaged || this.busy || this.#committed || this.meter >= .6 || me.y !== 0 ||
        (this.#cooldown.greet ?? 0) > 0 || (this.#cooldown.avoidHand ?? 0) > 0) return false;
    if (this.#plan[0]?.kind === 'go' && this.#plan[0].direct) return false;
    if (this.goal !== 'explore' && this.goal !== 'socialize' && this.action !== C('rest.sit_idle')) return false;
    if (this.action && this.action !== C('rest.sit_idle')) return false;
    if (Math.max(this.needs.thirst, this.needs.hunger, this.needs.litter, this.needs.energy) >= behavior.encounter.urgent) return false;
    const { water, food } = behavior.spots;
    return Math.hypot(me.x - water.x, me.z - water.z) > 1.1 && Math.hypot(me.x - food.x, me.z - food.z) > 1.1;
  }
  #meet(world: World): void {
    const me = this.mover;
    for (const other of world.cats) {
      if (other === this) continue;
      const peer = other.mover, d = Math.hypot(me.x - peer.x, me.z - peer.z);
      if (d > behavior.encounter.range || d < me.radius + peer.radius + .08 || !other.#canGreet()) continue;
      const bond = pairOf(this.id, other.id);
      if (bond === 'tense' || !clear(me, peer)) continue;
      if (bond !== 'friendly' && this.traits.sociability + other.traits.sociability < 1) continue;
      this.#greet(peer, bond === 'friendly');
      other.#greet(me, bond === 'friendly');
      return;
    }
  }
  #greet(peer: Mover, friendly: boolean): void {
    this.#cooldown.greet = behavior.encounter.cooldown;
    this.#think = behavior.encounter.pause + 1.2;
    this.interrupt([{ kind: 'face', yaw: faceTo(this.mover, peer) },
      { kind: 'clip', clip: C(friendly ? 'social.tail_up_greeting' : 'rest.sit_idle'),
        seconds: behavior.encounter.pause, pulse: [SLOW_BLINK], layers: [C('layer.ears_forward')],
        satisfy: { social: friendly ? .08 : .04 } }], 'socialize');
  }
  #react(world: World, dt: number): void {
    const me = this.mover;
    if (!world.social) for (const other of world.cats) {
      if (other === this || pairOf(this.id, other.id) !== 'tense' || (this.#cooldown.hiss ?? 0) > 0) continue;
      if (Math.hypot(other.mover.x - me.x, other.mover.z - me.z) > 1 || me.y > 0 || other.mover.y > 0) continue;
      this.#cooldown.hiss = 30;
      const plan: Step[] = [{ kind: 'face', yaw: faceTo(me, other.mover) }, { kind: 'clip', clip: C('react.hiss'), layers: [C('layer.ears_back'), C('layer.tail_lash')] }];
      if (this.traits.boldness > .6) plan.push({ kind: 'clip', clip: C('react.swat'), layers: [C('layer.ears_back')] });
      return this.interrupt([...plan, ...this.#away(other.mover)], 'avoidPlayer');
    }
    if (!world.player) return;
    const distance = Math.hypot(world.player.x - me.x, world.player.z - me.z), closing = (this.#playerDistance - distance) / dt;
    this.#playerDistance = distance;
    if (distance < .6 && closing > 1.2 && (this.#cooldown.startle ?? 0) <= 0 && me.y === 0) {
      this.#cooldown.startle = 25;
      this.interrupt([{ kind: 'clip', clip: C('react.flinch_startle'), layers: [C('layer.ears_back')] }, ...this.#away(world.player)], 'avoidPlayer');
    }
  }
  #companion(world: World): Brain | undefined {
    let best: Brain | undefined, distance = Infinity;
    for (const other of world.cats) {
      const d = Math.hypot(other.mover.x - this.mover.x, other.mover.z - this.mover.z) *
        (world.social && pairOf(this.id, other.id) === 'friendly' ? .35 : 1);
      if (other !== this && (!world.social || other.available) && pairOf(this.id, other.id) !== 'tense' && other.mover.y === 0 && d < distance) { best = other; distance = d; }
    }
    return best;
  }
  /** A spot on open floor away from a threat, walked off with the walk-away clip. */
  #away(from: Waypoint): Step[] {
    const base = faceTo(from, this.mover);
    for (let i = 0; i < 8; i++) {
      const angle = base + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * .5, to = { x: this.mover.x + Math.sin(angle) * 2, z: this.mover.z + Math.cos(angle) * 2 };
      if (walkable(to.x, to.z)) return [{ kind: 'go', to, gait: 'walk', clip: C('react.walk_away'), layers: [C('layer.tail_low'), C('layer.ears_back')] }];
    }
    return [];
  }
  #serviceLane(p:Waypoint):boolean {
    return (p.x>2.65 && p.z< -2.68) || (p.x>1 && p.x<2.3 && p.z>-.45 && p.z<.15);
  }
  #spot(min: number, max: number): Waypoint {
    for (let i = 0; i < 12; i++) {
      const to = { x: this.rng.range(ROOM.minX + .5, ROOM.maxX - .5), z: this.rng.range(ROOM.minZ + .5, ROOM.maxZ - .5) }, d = Math.hypot(to.x - this.mover.x, to.z - this.mover.z);
      if ((!this.staff || !this.#serviceLane(to)) && reachable(to.x, to.z) && d >= min && d <= max) return to;
    }
    return { x: this.mover.x, z: this.mover.z };
  }
  #perch(perch: Perch, layers: readonly string[]): Step[] {
    const high = perch.height === 'high', settle = this.rng.pick([C('rest.loaf'), C('rest.sit_idle')]);
    return [{ kind: 'go', to: perch.from, gait: 'walk' }, { kind: 'face', yaw: faceTo(perch.from, perch) },
      { kind: 'jump', clip: C(high ? 'move.jump_up_high' : 'move.jump_up_low'), to: perch }, { kind: 'face', yaw: perch.yaw },
      { kind: 'clip', clip: settle, seconds: this.rng.range(10, 30), layers, satisfy: { energy: .005 } },
      { kind: 'face', yaw: faceTo(perch, perch.from) },
      { kind: 'jump', clip: C(high ? 'move.jump_down_high' : 'move.jump_down_low'), to: { ...perch.from, y: 0 } }, { kind: 'clip', clip: C('move.land') }];
  }
  #build(goal: Goal, world: World): Step[] {
    const r = this.rng, s = behavior.spots, me = this.mover, ears = [C('layer.ears_forward')], happyTail = [C(this.affinity > .5 ? 'layer.tail_up' : 'layer.tail_flick')];
    switch (goal) {
      case 'harness':
      case 'cuddle': return []; // Requires a live invitation and a fresh reservation.
      case 'perk': {
        const offer = this.invitation;
        if (!offer) return [];
        this.#answer=offer; this.#aim.x=offer.x; this.#aim.z=offer.z;
        return perkPlan(this,offer,world,offer.kind==='catnip'?this.#spot(2,5):me);
      }
      case 'rest': {
        const e = this.needs.energy, plan: Step[] = [];
        if (this.staff && this.#serviceLane(me)) plan.push({kind:'go',to:this.#spot(1,3),gait:'walk'});
        // Cats often knead their spot before settling into a real sleep.
        if (e > .42 || (e > .22 && r.next() < .3)) plan.push({ kind: 'clip', clip: C('care.knead'), seconds: r.range(3, 6), layers: [C('layer.purr_breath')] });
        plan.push({ kind: 'clip', clip: C('rest.sit_down') });
        if (e > .42) plan.push({ kind: 'clip', clip: C('rest.sleep_curl'), seconds: r.range(30, 70), satisfy: { energy: .02 } }, { kind: 'clip', clip: C('rest.wake_stretch') });
        else if (e > .22) plan.push({ kind: 'clip', clip: r.pick([C('rest.loaf'), C('rest.lie_side'), C('rest.sprawl')]), seconds: r.range(15, 35), satisfy: { energy: .012 } });
        else plan.push({ kind: 'clip', clip: C('rest.sit_idle'), seconds: r.range(6, 12), satisfy: { energy: .006 } });
        return plan;
      }
      case 'eat': return [{ kind: 'go', to: s.food, gait: 'walk', layers: happyTail }, { kind: 'face', yaw: s.food.yaw }, { kind: 'clip', clip: C('care.eat_crouch'), seconds: r.range(8, 14), satisfy: { hunger: .1 } }, { kind: 'clip', clip: C('care.groom_face'), seconds: 3, satisfy: { grooming: .05 } }];
      case 'drink': {
        const plan: Step[] = [{ kind: 'go', to: s.water, gait: 'walk' }, { kind: 'face', yaw: s.water.yaw }];
        if (r.next() < this.traits.playfulness * .5) plan.push({ kind: 'clip', clip: C('care.paw_water'), seconds: 3 });
        return [...plan, { kind: 'clip', clip: C('care.drink_lap'), seconds: r.range(4, 7), satisfy: { thirst: .2 } }];
      }
      case 'litter': {
        // Keep both the tray and its single exit free until the visitor returns to the floor.
        const free = behavior.litter.filter((box,i) => !this.dirty[i] && me.canPass(box.from,box) && !world.cats.some(other => other !== this &&
          Math.hypot(other.mover.x - box.x, other.mover.z - box.z) < .65));
        if (!free.length) return [{ kind: 'clip', clip: C('rest.sit_idle'), seconds: 2 }];
        const box = r.pick(free); this.tray=behavior.litter.indexOf(box);
        return [{ kind: 'go', to: box.from, gait: 'walk' }, { kind: 'go', to: box, gait: 'walk', direct: true }, { kind: 'face', yaw: box.yaw },
          { kind: 'clip', clip: C('care.litter_dig') }, { kind: 'clip', clip: C('care.litter_squat'), seconds: r.range(4, 6), satisfy: { litter: .25 } }, { kind: 'clip', clip: C('care.litter_cover') },
          { kind: 'go', to: box.from, gait: 'walk', direct: true }];
      }
      case 'groom': { const order = r.next() < .5 ? ['face', 'flank'] : ['flank', 'face']; return order.map((part): Step => ({ kind: 'clip', clip: C(`care.groom_${part}`), seconds: r.range(4, 8), satisfy: { grooming: .06 } })); }
      case 'explore': return [{ kind: 'go', to: this.#spot(1.5, 5), gait: r.next() < this.traits.playfulness * .4 ? 'trot' : 'walk', layers: [...ears, ...happyTail] }, { kind: 'clip', clip: C('rest.sit_idle'), seconds: r.range(2, 4), layers: ears }];
      case 'window':
      case 'perch': {
        const available = behavior.perches.filter(p => !!p.window === (goal === 'window') && me.canPass(p.from,p) &&
          !world.cats.some(other => other !== this && (
            Math.hypot(other.mover.x - p.x, other.mover.z - p.z) < .55 ||
            other.#plan.some(step => step.kind === 'jump' && Math.hypot(step.to.x - p.from.x, step.to.z - p.from.z) < .55))));
        if (!available.length) return [{ kind: 'clip', clip: C('rest.sit_idle'), seconds: 2 }];
        return this.#perch(goal === 'window' ? available[0]! : r.pick(available), ears);
      }
      case 'play': {
        const plan: Step[] = [];
        for (let i = r.int(2, 4); i > 0; i--) plan.push({ kind: 'clip', clip: r.pick([C('play.pounce'), C('play.bat_left'), C('play.bat_right'), C('play.roll_over')]), layers: [...ears, C('layer.tail_flick')], satisfy: { play: .12 } });
        return plan;
      }
      case 'zoomies': return [{ kind: 'go', to: this.#spot(3, 9), gait: 'gallop', layers: [C('layer.tail_up')], satisfy: { play: .06 } }, { kind: 'go', to: this.#spot(3, 9), gait: 'gallop', satisfy: { play: .06 } }, { kind: 'go', to: this.#spot(1, 4), gait: 'trot', satisfy: { play: .04 } }];
      case 'seekPlayer': {
        const p = world.player ?? me, d = Math.hypot(me.x - p.x, me.z - p.z) || 1, to = { x: p.x + (me.x - p.x) / d * .55, z: p.z + (me.z - p.z) / d * .55 };
        const greet = [C('layer.tail_up')], warm = [C('layer.tail_up'), C('layer.lean_in'), C('layer.purr_breath')];
        return [{ kind: 'go', to: walkable(to.x, to.z) ? to : { x: me.x, z: me.z }, gait: d > 3 ? 'trot' : 'walk', layers: greet }, { kind: 'face', yaw: faceTo(to, p) },
          { kind: 'clip', clip: C('social.tail_up_greeting'), layers: greet }, { kind: 'clip', clip: C('social.head_rub'), layers: warm, satisfy: { social: .15 } },
          { kind: 'clip', clip: C('rest.sit_idle'), seconds: r.range(2, 5), layers: greet, pulse: [C('social.slow_blink')], satisfy: { social: .08 } }];
      }
      case 'avoidPlayer': return world.player ? this.#away(world.player) : [];
      case 'socialize': {
        const friend = this.#companion(world);
        if (!friend) return [];
        const f = friend.mover, d = Math.hypot(me.x - f.x, me.z - f.z) || 1, to = { x: f.x + (me.x - f.x) / d * .45, z: f.z + (me.z - f.z) / d * .45 };
        // An unaccepted approach never awards social credit or plays contact clips.
        if (world.social) {
          const aim = { x: f.x + (me.x - f.x) / d * .85, z: f.z + (me.z - f.z) / d * .85 };
          return d > 1 && walkable(aim.x, aim.z) ? [{ kind: 'go', to: aim, gait: 'walk', layers: happyTail }] : [];
        }
        const plan: Step[] = [{ kind: 'go', to: walkable(to.x, to.z) ? to : { x: me.x, z: me.z }, gait: 'walk', layers: [C('layer.tail_up')] }, { kind: 'face', yaw: faceTo(to, f) },
          { kind: 'clip', clip: C('social.tail_up_greeting'), layers: [C('layer.tail_up')], satisfy: { social: .08 } }];
        if (pairOf(this.id, friend.id) === 'friendly') plan.push({ kind: 'clip', clip: C('social.head_rub'), layers: [C('layer.lean_in'), C('layer.purr_breath')], satisfy: { social: .15 } }, { kind: 'clip', clip: C('care.groom_face'), seconds: 4, pulse: [C('social.slow_blink')], satisfy: { social: .1 } });
        else plan.push({ kind: 'clip', clip: C('rest.sit_idle'), seconds: 2, layers: ears, satisfy: { social: .05 } });
        return plan;
      }
      case 'scratch': return [{ kind: 'go', to: s.scratch, gait: 'walk' }, { kind: 'face', yaw: s.scratch.yaw }, { kind: 'clip', clip: C('care.scratch_post'), seconds: r.range(4, 6) }];
    }
  }
  #run(dt: number, world: World): void {
    const step = this.#plan[0], me = this.mover, fresh = this.#fresh;
    if (!step) { this.action = null; this.layers = []; return; }
    if (fresh) { this.#fresh = false; this.#time = 0; this.actionId++; }
    this.#time += dt;
    const satisfy = (rates?: Satisfy): void => { for (const need in rates) this.needs[need as Need] = Math.max(0, this.needs[need as Need] - rates[need as Need]! * dt); };
    const next = (): void => {
      this.#plan.shift(); this.#fresh = true;
      if (!this.#plan.length) {
        this.#think = 0; this.tray=-1;
        if (this.#answer?.kind==='lap') this.#cooldown.lap=behavior.perk.lapCooldown;
        this.#answer=null;
      }
    };
    switch (step.kind) {
      case 'go':
        if (fresh) { if (!me.goTo(step.to, step.speed ?? behavior.gaitSpeed[step.gait] * this.scale, step.direct)) { this.interrupt([]); return; } this.pulses.push(C('loco.start')); }
        if (me.stalled) {
          if (this.walk) { this.interrupt([]); return; }
          // Never advance into a care clip when its approach failed.
          me.resetProgress();
          const movers = world.cats.map(cat => cat.mover);
          const inside = !walkable(me.x, me.z, me.radius);
          const to = inside ? me.floorExit(movers) : me.escape(movers) ?? this.#spot(.8, 2.5);
          this.interrupt(to ? [{ kind: 'go', to, gait: 'walk', direct: inside }] : [], 'explore');
          this.#committed = !!to;
          this.#think = 3;
          this.action = null; this.layers = [];
          return;
        }
        me.step(dt, this.walk?.outside);
        if (step.direct && this.tray>=0) {
          const lip=behavior.litter[this.tray]!.x-.39;
          me.y=Math.max(0,Math.min(1,(me.x-lip+.13)/.23))*.063;
        }
        this.action = me.speed > .01 ? step.clip ?? null : null; this.layers = step.layers ?? []; satisfy(step.satisfy);
        if (!me.moving) { this.pulses.push(C('loco.stop')); next(); }
        return;
      case 'face': {
        if (fresh) this.#turn = wrap(step.yaw - me.yaw);
        const left = me.turn(step.yaw, dt);
        this.action = Math.abs(this.#turn) > 1.2 ? C(this.#turn > 0 ? 'loco.turn_left' : 'loco.turn_right') : null; this.layers = [];
        if (Math.abs(left) < .05) next();
        return;
      }
      case 'clip': {
        if (fresh && this.#answer) {
          const reply=this.#answer;
          if (step.clip==='cat.perk.catnip_sniff' && !reply.tasted.includes(this.id)) reply.tasted.push(this.id);
          if (step.clip==='cat.perk.catnip_roll') this.#cooldown.nip = behavior.perk.catnipPause;
          if (step.clip==='cat.perk.toy_catch' || step.clip==='cat.perk.feather_catch' ||
              step.clip==='cat.perk.laser_pounce' || step.clip==='cat.perk.feather_bat' || step.clip==='cat.perk.catnip_lick') {
            this.affinity+=(this.cap-this.affinity)*behavior.perk.playBond;
          }
        }
        if (fresh && step.pulse) this.pulses.push(...step.pulse);
        this.action = step.clip; this.layers = step.layers ?? []; satisfy(step.satisfy);
        if (RESTING.has(step.clip)) this.#ambient(dt);
        if (this.#time >= (step.seconds ?? clipSeconds(step.clip))) {
          // Charging on departure collapses scratch utility before a cat can use the post.
          if (step.clip === 'cat.care.scratch_post') this.#cooldown.scratch = 90;
          next();
        }
        return;
      }
      case 'jump': {
        if (fresh) this.#from = { x: me.x, z: me.z, y: me.y };
        const t = Math.min(1, this.#time / clipSeconds(step.clip)), e = t * t * (3 - 2 * t), f = this.#from, to = step.to;
        me.place(f.x + (to.x - f.x) * e, f.z + (to.z - f.z) * e, f.y + (to.y - f.y) * e); this.action = step.clip; this.layers = [];
        if (t >= 1) next();
      }
    }
  }
  /** Small signs of life while resting: yawns, ear and skin twitches, a flicking tail tip. */
  #ambient(dt: number): void {
    const r = this.rng;
    if (r.next() < dt / 40) this.pulses.push(C('rest.yawn'));
    if (r.next() < dt / 12) this.pulses.push(C('layer.ear_twitch'));
    if (r.next() < dt / 30) this.pulses.push(C('layer.skin_twitch'));
    if (Math.sin(this.#time * .7) > .6) this.layers = [...this.layers, C('layer.tail_flick')];
  }
}
