import { Vector3, type PerspectiveCamera } from 'three';
import { captions, rate, renderWalk, type WalkCue } from '../../audio/sfx/sidewalk/walk.ts';
import type { EventBus } from '../core/events.ts';
import type { Settings } from '../input/settings.ts';
import type { AudioMixer } from './mixer.ts';
import type { Jukebox } from './music.ts';

/** Shoe strikes follow distance travelled. Equipment and discoveries share a
 * single moving emitter at the vest, even while the player turns around. */
export function createWalkAudio(bus: EventBus, mixer: AudioMixer, settings: Settings, jukebox: Jukebox) {
  const cache = new Map<WalkCue, AudioBuffer>(), active = new Set<AudioBufferSourceNode>();
  const point = new Vector3(), walk = jukebox.tracks.findIndex(track => track.id === 'linden_walk');
  let output: GainNode | undefined, nearCat: StereoPannerNode | undefined, previous = -1;
  let pan = 0;
  let x = NaN, z = 0, cx = 0, cz = 0, step = 0, strap = 0, heel = false, nextCaption = 0;
  let volume = settings.effects, reduced = settings.reducedMotion, enabled = settings.captions;
  const level = () => volume ** 2 * (reduced ? .57 : 1);
  const unsubscribe = bus.on('settings', value => {
    volume = value.effects; reduced = value.reducedMotion; enabled = value.captions;
    output?.gain.setTargetAtTime(level(), mixer.context.currentTime, .025);
  });

  function caption(text: string, ambient = false) {
    if (!enabled) return;
    const now = performance.now();
    if (ambient && now < nextCaption) return;
    nextCaption = now + (ambient ? 9500 : 2600);
    bus.emit('caption', text);
  }
  function play(key: WalkCue, local = false) {
    caption(captions[key], key === 'step' || key === 'strap');
    if (!volume || active.size >= 4 || typeof AudioContext === 'undefined') return;
    try {
      const ctx = mixer.context;
      if (!output) {
        output = ctx.createGain(); output.gain.value = level(); output.connect(mixer.output);
        nearCat = ctx.createStereoPanner(); nearCat.pan.value = pan; nearCat.connect(output);
      }
      let buffer = cache.get(key);
      if (!buffer) {
        const pcm = renderWalk(key);
        buffer = ctx.createBuffer(1, pcm.length, rate);
        buffer.copyToChannel(pcm, 0); cache.set(key, buffer);
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      if (key === 'step') { heel = !heel; source.playbackRate.value = heel ? .95 : 1.06; }
      if (!local && nearCat) nearCat.pan.value = pan;
      source.connect(local ? output : nearCat!);
      source.onended = () => { active.delete(source); source.disconnect(); };
      source.start(); active.add(source);
    } catch { /* A silent device never interrupts the walk. */ }
  }
  function stop() {
    for (const source of active) { source.stop(); source.disconnect(); }
    active.clear(); x = NaN; step = strap = nextCaption = 0;
  }
  return {
    cue(key: 'vest' | 'clip') { play(key, true); },
    enter() {
      if (previous >= 0) return;
      previous = jukebox.index;
      jukebox.select(walk);
      caption('The door chimes · Leaves stir above the street');
    },
    frame(camera: PerspectiveCamera, px: number, pz: number, catX: number, catZ: number) {
      if (previous < 0) return;
      point.set(catX, .28, catZ).applyMatrix4(camera.matrixWorldInverse);
      pan = (reduced ? .24 : .86) * point.x / Math.max(1, point.length());
      if (nearCat && active.size) nearCat.pan.value = pan;
      if (Number.isFinite(x)) {
        const distance = Math.hypot(px - x, pz - z), drift = Math.hypot(catX - cx, catZ - cz);
        if (distance < 1) step += distance;
        if (drift < 1) strap += drift;
        if (step >= .68) { step %= .68; play('step', true); }
        if (strap >= 1.42) { strap %= 1.42; if (!reduced) play('strap'); }
      }
      x = px; z = pz; cx = catX; cz = catZ;
    },
    discovery(id: string) {
      if (previous >= 0 && Object.hasOwn(captions, id)) play(id as WalkCue);
    },
    leave() {
      if (previous < 0) return;
      stop();
      if (jukebox.index === walk) jukebox.select(previous);
      previous = -1;
      caption('The café door chimes');
    },
    stop,
    dispose() { stop(); unsubscribe(); cache.clear(); nearCat?.disconnect(); output?.disconnect(); },
  };
}
