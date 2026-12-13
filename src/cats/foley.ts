import catalog from '../../data/animation-catalog.json' with { type: 'json' };
import behavior from '../../data/behavior.json' with { type: 'json' };
import manifest from '../../audio/sfx/cat/manifest.json' with { type: 'json' };
import type { EventBus } from '../core/events.ts';
import type { Rng } from '../core/rng.ts';
import { clipSeconds, type Brain } from './brain.ts';

export interface CatSound { id: string; event: string; gain: number; stop: boolean }
const voices = new Map([
  ['clementine', 'cat.clementine.mew'], ['juniper', 'cat.juniper.chat'],
  ['pixel', 'cat.pixel.meow'], ['duchess', 'cat.duchess.meow'],
]);
const sounds = new Map(manifest.sounds.flatMap(sound => sound.events.map(event => [event, sound] as const)));
const markers = new Map<string, { t: number; event: string }[]>();
const release = new Map<string,number>();
for (const clip of [...catalog.clips,...catalog.socialClips]) {
  const cues = clip.events?.filter(e => e.name.startsWith('sfx:'));
  if (cues?.length) markers.set(clip.name, cues.map(cue => ({ t: cue.t, event: cue.name.slice(4) })));
  const end = clip.events?.find(e => e.name === 'release');
  if (end) release.set(clip.name,end.t);
}
const strike = markers.get('cat.react.swat')!;
markers.set('cat.play.bat_left', strike);
markers.set('cat.play.bat_right', strike);
const yawn = markers.get('cat.rest.yawn')![0]!;
const breath = clipSeconds('cat.layer.purr_breath');

/** Observe the fixed step after both movement and touch. Never advance a behavior RNG. */
export class CatFoley {
  readonly #bus: EventBus;
  readonly #tracks = new Map<Brain, Track>();
  constructor(bus: EventBus) { this.#bus = bus; }
  /** After the mixer silences the scene, restore active loops without replaying earlier clip markers. */
  reset(): void { this.#tracks.clear(); }
  step(dt: number, residents: readonly { brain: Brain }[]): void {
    for (const { brain } of residents) {
      let track = this.#tracks.get(brain);
      if (!track) {
        track = new Track(this.#bus, brain);
        this.#tracks.set(brain, track);
      }
      track.step(dt, brain);
    }
  }
}

class Track {
  readonly #bus: EventBus;
  readonly #id: string;
  readonly #rng: Rng;
  #loop = ''; #gain = 0;
  #action: string | null = null;
  #actionId = -1; #age = 0;
  #engaged = false; #warning = false; #eating = false;
  #stroke = 0; #yawn = Infinity; #run = 0; #voice = 0; #demand = 0;
  #partner: Brain | null = null;
  readonly #paired = new Set<string>();
  #running = false; #stride = 0;

  constructor(bus: EventBus, brain: Brain) {
    this.#bus = bus; this.#id = brain.id; this.#rng = brain.rng.fork('foley');
    this.#engaged = brain.engaged; this.#warning = brain.meter >= .6; this.#eating = brain.goal === 'eat';
  }
  #emit(event: string, gain = 1, stop = false): void {
    if (this.#partner && !stop && !sounds.get(event)?.loop) this.#paired.add(event);
    this.#bus.emit('cat:sound', { id: this.#id, event, gain, stop });
  }
  #sustain(event: string, gain: number): void {
    if (event === this.#loop && gain === this.#gain) return;
    if (this.#loop && this.#loop !== event) this.#emit(this.#loop, 0, true);
    if (event) this.#emit(event, gain);
    this.#loop = event; this.#gain = gain;
  }
  #meow(fallback: string): void {
    if (this.#voice > 0) return;
    const event = voices.get(this.#id) ?? fallback;
    this.#emit(event);
    this.#voice = sounds.get(event)!.seconds;
  }

  step(dt: number, b: Brain): void {
    const clip = b.action, age = b.actionSeconds + 1e-8;
    const changed = this.#actionId !== b.actionId || this.#action !== clip;
    // Ignore markers before the first audible frame (title screen or a paused session).
    const prev = changed ? age <= dt + 1e-8 ? -1 : age - dt : this.#age;
    if (this.#partner !== b.partner) {
      for (const event of this.#paired) this.#emit(event, 0, true);
      this.#paired.clear();
      this.#partner = b.partner;
    }
    if (changed && b.partner && clip === 'cat.react.hiss') this.#emit('cat.warn.growl');
    const cues = clip ? markers.get(clip) : undefined;
    let loop = '', gain = 1;
    if (changed && this.#action) {
      const before = markers.get(this.#action);
      if (before) for (const old of before) if ((old.event === 'cat.scratch' || old.event === 'cat.litter.cover' ||
          old.event === 'cat.litter.dig' || (old.event === 'cat.juniper.water' && b.id === 'juniper')) &&
          this.#age >= old.t && this.#age < old.t + sounds.get(old.event)!.seconds) this.#emit(old.event, 0, true);
    }
    if (cues && clip) for (const {event, t} of cues) {
      const end = release.get(clip);
      if (end !== undefined && (!b.partner || age >= end)) continue;
      if ((event === 'cat.rub' || event === 'cat.groom') && b.partner && !b.contact) continue;
      // Independent self-grooming continues across a face/flank transition.
      if (!b.partner && event === 'cat.groom' && this.#loop === event) loop = event;
      if (age < t) continue;
      if (sounds.get(event)?.loop) loop = event;
      else if (prev < t) {
        const landingEcho = clip === 'cat.move.land' && this.#action?.startsWith('cat.move.jump_down');
        if (b.partner && (event === 'cat.greet' || event === 'cat.reply')) this.#meow(event);
        else if (!landingEcho && (event !== 'cat.juniper.water' || b.id === 'juniper')) this.#emit(event);
      }
    }
    if (b.pulses.includes('cat.rest.yawn')) this.#yawn = yawn.t;
    if (this.#yawn !== Infinity && (this.#yawn -= dt) <= 1e-8) {
      if (!b.blink.sleeping && !b.mover.moving && !loop) this.#emit(yawn.event);
      this.#yawn = Infinity;
    }

    const warning = b.meter >= .6;
    if (warning && !this.#warning && b.engaged) this.#emit('cat.warn.growl');
    this.#stroke = b.strokeQuality ? this.#stroke + dt : 0;
    if (b.strokeQuality || (!b.engaged && b.layers.includes('cat.layer.purr_breath'))) loop = 'cat.purr.soft';
    if (loop === 'cat.purr.soft') {
      if (warning) loop = '';
      else if (b.id === 'clementine') loop = 'cat.clementine.purr';
      else if (b.strokeQuality > .5 && this.#stroke >= breath) loop = 'cat.purr.deep';
      gain = b.strokeQuality ? .3 + .7 * b.strokeQuality : .7;
    }
    this.#sustain(loop, gain);

    this.#voice -= dt; this.#demand -= dt;
    if (b.engaged && !this.#engaged && !warning) this.#meow('cat.reply');
    const eating = b.goal === 'eat';
    if (eating && !this.#eating && b.mover.moving && this.#demand <= 0 && this.#rng.next() < b.traits.chattiness) {
      this.#meow('cat.food.demand');
      this.#demand = behavior.encounter.cooldown;
    }
    if (b.goal === 'window' && b.mover.y > 0 && (clip === 'cat.rest.loaf' || clip === 'cat.rest.sit_idle') &&
        prev < 0) this.#emit('cat.watch.chatter');

    // Occasional incidental sounds only after the relevant activity actually took place.
    if (changed && !clip && this.#action === 'cat.care.drink_lap' &&
        this.#age >= clipSeconds(this.#action) && this.#rng.next() < .5) this.#emit('cat.headshake');
    if (changed && this.#action === 'cat.care.litter_cover' && this.#age >= clipSeconds(this.#action) &&
        this.#rng.next() < .2) this.#emit('cat.sneeze');

    const m = b.mover, threshold = catalog.gaitThresholdsMps.trotMax * b.scale;
    const gallop = (b.goal === 'zoomies' || !!b.partner) && !clip && m.speed > threshold &&
      Math.hypot(m.x - m.previousX, m.z - m.previousZ) > threshold * dt;
    // Confirm a quarter stride so a single corrective step cannot start a sprint recording.
    this.#stride = gallop ? this.#stride + dt : 0;
    this.#run -= dt;
    if (this.#stride >= clipSeconds('cat.loco.gallop') / 4 && this.#run <= 0) {
      this.#emit('cat.zoomies');
      this.#running = true;
      this.#run = sounds.get('cat.zoomies')!.seconds;
    } else if (this.#running && !gallop) {
      this.#emit('cat.zoomies', 0, true);
      this.#running = false;
    }

    this.#age = age; this.#action = clip; this.#actionId = b.actionId;
    this.#warning = warning; this.#engaged = b.engaged; this.#eating = eating;
  }
}
