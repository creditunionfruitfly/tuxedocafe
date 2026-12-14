import { afterEach, expect, it, vi } from 'vitest';
import cues from '../../audio/sfx/maven/cues.json' with { type: 'json' };
import phrases from '../../audio/sfx/maven/phrases.json' with { type: 'json' };
import { renderVoice, voiceRate } from '../../audio/sfx/maven/render.ts';
import { mavenVoice } from '../../src/audio/maven.ts';
import type { AudioMixer } from '../../src/audio/mixer.ts';
import { EventBus } from '../../src/core/events.ts';
import type { Settings } from '../../src/input/settings.ts';

vi.mock('../../src/core/assets.ts', () => ({ optionalAssetUrl: (path: string) => 'test/' + path }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('packs 12 distinct, softly leveled takes with padding at every boundary', () => {
  let index = 0;
  const lengths = new Set<number>();
  for (const cue of cues.gestures) {
    const id = cue.id as keyof typeof phrases;
    expect(cue.takes).toBe(3);
    expect(cue.first).toBe(index);
    expect(phrases[id]).toHaveLength(cue.takes);
    for (let i = 0; i < cue.takes; i++) {
      const sound = renderVoice(id,i);
      expect(sound[0]).toBeCloseTo(0);
      expect(sound.at(-1)).toBeCloseTo(0);
      expect(sound.length / voiceRate).toBeLessThan(cues.slotSeconds - .06);
      const peak = sound.reduce((p,x) => Math.max(p,Math.abs(x)),0);
      expect(peak).toBeGreaterThan(.08);
      expect(peak).toBeLessThan(.28);
      lengths.add(sound.length);
      index++;
    }
  }
  expect(lengths.size).toBe(12);
});

function setup(effects = .5) {
  const start = vi.fn(), stop = vi.fn(), setTargetAtTime = vi.fn(), setValueAtTime = vi.fn();
  const connect = vi.fn(), disconnect = vi.fn();
  const output = {};
  const context = {
    currentTime: 4,
    createBufferSource: () => ({ start, stop, connect, disconnect }),
    createGain: () => ({ gain: { setTargetAtTime, setValueAtTime }, connect, disconnect }),
    decodeAudioData: vi.fn().mockResolvedValue({ duration: 9 }),
  };
  const fetch = vi.fn().mockResolvedValue({ok:true, arrayBuffer: async () => new ArrayBuffer(1)});
  vi.stubGlobal('fetch', fetch);
  const clock = vi.spyOn(performance, 'now').mockReturnValue(5);
  const bus = new EventBus(), caption = vi.fn();
  bus.on('caption', caption);
  const voice = mavenVoice(bus, { context, output } as unknown as AudioMixer, { captions:true, effects });
  return { start, stop, context, output, connect, setValueAtTime, setTargetAtTime, fetch, clock, bus, caption, voice };
}

it('keeps captions available with effects disabled and the device offline', async () => {
  const { bus, voice, caption, clock, fetch } = setup(0);
  await voice.react('neutral');
  await voice.react('laughing');
  await voice.react('apologetic');
  expect(caption.mock.calls).toEqual([['Maven laughs softly']]);
  clock.mockReturnValue(5000);
  bus.emit('settings', { captions:false, effects:0 } as Settings);
  await voice.react('concerned');
  expect(caption).toHaveBeenCalledTimes(1);
  expect(fetch).not.toHaveBeenCalled();
});

it('falls back to AAC, follows effects and master gain, rotates takes and stops on suspension', async () => {
  const { voice, start, stop, context, bus, connect, output, setValueAtTime, setTargetAtTime, fetch, clock } = setup();
  context.decodeAudioData.mockRejectedValueOnce(Error('Opus unavailable'));
  expect(fetch).not.toHaveBeenCalled();
  await voice.react('welcoming');
  expect(fetch.mock.calls.map(call => call[0])).toEqual(['test/audio/maven/voice.webm','test/audio/maven/voice.m4a']);
  expect(setValueAtTime).toHaveBeenCalledWith(.25,4);
  expect(connect).toHaveBeenCalledWith(output);
  bus.emit('settings', { captions:false, effects:.2 } as Settings);
  expect(setTargetAtTime).toHaveBeenCalledWith(.2**2,4,.03);
  clock.mockReturnValue(3400);
  await voice.react('cheerful');
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(start).toHaveBeenCalledTimes(2);
  expect(start.mock.calls[0]![1]).not.toBe(start.mock.calls[1]![1]);
  voice.dispose();
  expect(stop).toHaveBeenCalled();
  clock.mockReturnValue(6800);
  await voice.react('laughing');
  expect(start).toHaveBeenCalledTimes(2);
});

it('never plays a reaction that finished loading after the visit ended', async () => {
  const { voice, start } = setup();
  const pending = voice.react('surprised');
  voice.stop();
  await pending;
  expect(start).not.toHaveBeenCalled();
});
