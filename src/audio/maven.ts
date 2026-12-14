import cues from '../../audio/sfx/maven/cues.json' with { type: 'json' };
import { optionalAssetUrl } from '../core/assets.ts';
import type { EventBus } from '../core/events.ts';
import { createRng } from '../core/rng.ts';
import type { Settings } from '../input/settings.ts';
import type { AudioMixer } from './mixer.ts';

async function loadVoice(ctx: AudioContext): Promise<AudioBuffer | undefined> {
  for (const ext of ['webm', 'm4a']) {
    const url = optionalAssetUrl('audio/maven/voice.' + ext);
    if (!url) continue;
    try {
      const response = await fetch(url);
      if (response.ok) return await ctx.decodeAudioData(await response.arrayBuffer());
    } catch { /* Some devices only decode AAC. */ }
  }
}

/** React once per dialogue beat. Neutral is quiet, and captions work without a device. */
export function mavenVoice(bus: EventBus, mixer: AudioMixer, settings: Pick<Settings, 'effects' | 'captions'>) {
  const rng = createRng('maven:reactions'), previous = new Map<string, number>();
  let bank: ReturnType<typeof loadVoice> | undefined;
  let effects: GainNode | undefined, active: AudioBufferSourceNode | undefined;
  let generation = 0, next = 0, disposed = false;
  const unlisten = bus.on('settings', value => {
    settings = value;
    effects?.gain.setTargetAtTime(value.effects ** 2, mixer.context.currentTime, .03);
  });

  function stop() {
    generation++;
    if (!active || !effects) return;
    const now = mixer.context.currentTime;
    effects.gain.setTargetAtTime(0, now, .006);
    active.stop(now + .04);
    active = undefined;
  }

  async function react(mood: string) {
    const cue = cues.gestures.find(item => item.moods.includes(mood));
    const start = performance.now();
    if (!cue || disposed || start < next) return;
    next = start + cues.minimumGapMs;
    const token = ++generation;
    if (settings.captions) bus.emit('caption', cue.caption);
    if (!settings.effects) return;
    try {
      const ctx = mixer.context;
      bank ??= loadVoice(ctx);
      const audio = await bank;
      if (!audio) { bank = undefined; return; }
      // Do not answer a stale line if fetching was slow or the visit was suspended.
      if (token !== generation || !settings.effects || performance.now() - start > 750) return;
      if (!effects) {
        effects = ctx.createGain();
        effects.connect(mixer.output);
      }
      effects.gain.setValueAtTime(settings.effects ** 2, ctx.currentTime);
      const last = previous.get(cue.id);
      let take = rng.int(0, cue.takes - (last === undefined ? 1 : 2));
      if (last !== undefined && take >= last) take++;
      previous.set(cue.id, take);
      const source = ctx.createBufferSource();
      source.buffer = audio;
      source.connect(effects);
      source.onended = () => {
        source.disconnect();
        if (active === source) active = undefined;
      };
      source.start(0, (cue.first + take) * cues.slotSeconds, cues.slotSeconds);
      active = source;
    } catch { /* Missing audio must never interrupt a purchase. */ }
  }

  return {
    react, stop,
    dispose() {
      disposed = true;
      stop();
      unlisten();
      effects?.disconnect();
      bank = undefined;
    },
  };
}
