import manifest from '../../audio/sfx/cat/manifest.json' with { type: 'json' };
import cast from '../../data/cats.json' with { type: 'json' };
import type { CatSound } from '../cats/foley.ts';
import { optionalAssetUrl } from '../core/assets.ts';
import { createRng } from '../core/rng.ts';
import type { AudioMixer } from './mixer.ts';

type Codec = 'webm' | 'm4a';
type Sound = typeof manifest.sounds[number] & { gainDb?: number };
const sounds = new Map(manifest.sounds.flatMap(sound => sound.events.map(event => [event, sound] as const)));
const pitches = new Map(cast.cats.map(cat => [cat.id, cat.voicePitch]));
const keyOf = (sound: CatSound): string => sound.id + '/' + sound.event;
const filename = (stem: string, take: number): string => stem + '_' + String(take).padStart(2, '0');

interface Voice {
  id: string;
  purr: boolean;
  level: number;
  variation: number;
  source?: AudioBufferSourceNode;
  gain?: GainNode;
}

/** Each resident shares one emitter across its simultaneous sounds. The default
 * listener stays at the origin, looking down -Z. The game supplies view-space metres. */
export class CatPlayer {
  readonly codec: Promise<Codec>;
  readonly #mixer: AudioMixer;
  readonly #context: AudioContext;
  readonly #effects: GainNode;
  readonly #desktop: boolean;
  readonly #buffers = new Map<string, Promise<AudioBuffer | null>>();
  readonly #panners = new Map<string, PannerNode>();
  readonly #playing = new Map<string, Voice>();
  readonly #active = new Map<string, number>();
  #muted: boolean;
  readonly #rng = createRng('cafe:cat-sfx');
  readonly #last = new Map<string, number>();

  constructor(mixer: AudioMixer, desktop: boolean, effectsVolume: number, codec?: Codec) {
    this.#desktop = desktop;
    this.#mixer = mixer;
    this.#context = mixer.context;
    this.#effects = this.#context.createGain();
    this.#effects.gain.value = effectsVolume ** 2;
    this.#muted = !effectsVolume;
    this.#effects.connect(mixer.output);
    // The shortest real take doubles as a decode probe for older Safari.
    this.codec = codec ? Promise.resolve(codec) :
      this.#load('sfx_cat_swat_01.webm').then(buffer => buffer ? 'webm' : 'm4a');
  }

  #load(file: string): Promise<AudioBuffer | null> {
    let buffer = this.#buffers.get(file);
    if (!buffer) {
      const url = optionalAssetUrl('audio/sfx/cat/' + file);
      if (!url) return Promise.resolve(null);
      buffer = fetch(url).then(async response => response.ok
        ? this.#context.decodeAudioData(await response.arrayBuffer()) : null).catch(() => null);
      this.#buffers.set(file, buffer);
      void buffer.then(decoded => { if (!decoded) this.#buffers.delete(file); });
    }
    return buffer;
  }

  #emitter(id: string): PannerNode {
    let emitter = this.#panners.get(id);
    if (!emitter) {
      emitter = this.#context.createPanner();
      emitter.panningModel = this.#desktop ? 'HRTF' : 'equalpower';
      emitter.refDistance = 1.25;
      emitter.rolloffFactor = .9;
      emitter.connect(this.#effects);
      this.#panners.set(id, emitter);
    }
    return emitter;
  }

  position(id: string, x: number, y: number, z: number): void {
    const panner = this.#emitter(id);
    panner.positionX.value = x;
    panner.positionY.value = y;
    panner.positionZ.value = z;
  }

  tracking(id: string): boolean { return this.#active.has(id); }

  setVolume(value: number): void {
    this.#effects.gain.setTargetAtTime(value ** 2, this.#context.currentTime, .03);
    this.#muted = !value;
    this.#duck();
  }

  #duck(): void {
    for (const voice of this.#playing.values()) {
      if (voice.source && voice.purr && voice.level > 0 && !this.#muted) {
        this.#mixer.duckMusic(true);
        return;
      }
    }
    this.#mixer.duckMusic(false);
  }

  #choose(sound: Sound): number {
    const last = this.#last.get(sound.stem);
    if (sound.takes === 1) return 1;
    let take = this.#rng.int(1, sound.takes - (last ? 1 : 0));
    if (last && take >= last) take++;
    this.#last.set(sound.stem, take);
    return take;
  }

  #forget(key: string, voice: Voice): void {
    if (this.#playing.get(key) !== voice) return;
    this.#playing.delete(key);
    const remaining = this.#active.get(voice.id)! - 1;
    if (remaining) this.#active.set(voice.id, remaining);
    else this.#active.delete(voice.id);
    if (voice.purr) this.#duck();
  }

  #release(key: string, voice: Voice): void {
    this.#forget(key, voice);
    if (voice.source && voice.gain) {
      const now = this.#context.currentTime, fade = voice.source.loop ? .035 : .008;
      voice.gain.gain.setTargetAtTime(0, now, fade);
      voice.source.stop(now + 6 * fade);
    }
  }

  stopAll(): void {
    for (const [key, voice] of this.#playing) this.#release(key, voice);
  }

  /** An explicit take auditions the unvaried recording on the listen page. */
  async play(cue: CatSound, take?: number): Promise<AudioBufferSourceNode | null> {
    const sound: Sound | undefined = sounds.get(cue.event);
    if (!sound || (take !== undefined && (take < 1 || take > sound.takes))) return null;
    const key = keyOf(cue), previous = this.#playing.get(key);
    if (previous && sound.loop && !cue.stop && take === undefined) {
      previous.level = cue.gain * previous.variation;
      previous.gain?.gain.setTargetAtTime(previous.level, this.#context.currentTime, .04);
      if (previous.purr) this.#duck();
      return previous.source ?? null;
    }
    if (previous) this.#release(key, previous);
    if (cue.stop) return null;

    const file = filename(sound.stem, take ?? this.#choose(sound));
    const personal = cue.event.startsWith('cat.' + cue.id + '.');
    const pitch = personal ? 1 : pitches.get(cue.id) ?? 1;
    const rate = take ? 1 : pitch * this.#rng.range(.96, 1.04);
    const variation = take ? 1 : 10 ** (((sound.gainDb ?? 0) + this.#rng.range(-1.5, 1.5)) / 20);
    const voice: Voice = { id: cue.id, purr: cue.event.includes('purr'), level: cue.gain * variation, variation };
    // Reserve before fetching. A stop or replacement while decoding cancels the start.
    this.#playing.set(key, voice);
    this.#active.set(cue.id, (this.#active.get(cue.id) ?? 0) + 1);
    const buffer = await this.#load(file + '.' + await this.codec);
    if (this.#playing.get(key) !== voice) return null;
    if (!buffer) { this.#forget(key, voice); return null; }

    const source = voice.source = this.#context.createBufferSource();
    const gain = voice.gain = this.#context.createGain();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    source.loop = sound.loop;
    if (sound.loop) {
      source.loopStart = sound.loopStart;
      source.loopEnd = Math.min(sound.loopEnd ?? buffer.duration, buffer.duration);
    }
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(voice.level, this.#context.currentTime, sound.loop ? .045 : .002);
    source.connect(gain);
    gain.connect(this.#emitter(cue.id));
    source.addEventListener('ended', () => {
      source.disconnect();
      gain.disconnect();
      this.#forget(key, voice);
    }, { once: true });
    source.start(0, source.loopStart);
    if (voice.purr) this.#duck();
    return source;
  }
}
