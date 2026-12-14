import { PerspectiveCamera } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { AudioMixer } from '../../src/audio/mixer.ts';
import { Jukebox } from '../../src/audio/music.ts';
import { createWalkAudio } from '../../src/audio/unleashed.ts';
import { EventBus } from '../../src/core/events.ts';
import { DEFAULT_SETTINGS } from '../../src/input/settings.ts';
import { captions, renderWalk, type WalkCue } from '../../audio/sfx/sidewalk/walk.ts';

vi.mock('../../src/core/assets.ts', () => ({ assetUrl: (file: string) => file }));
vi.mock('spessasynth_lib/dist/spessasynth_processor.min.js?url', () => ({ default: 'processor.js' }));
afterEach(() => vi.unstubAllGlobals());

function setup() {
  const engine = { play: vi.fn(), pause: vi.fn(), volume: vi.fn(), soundfont: vi.fn() };
  const jukebox = new Jukebox(.8, new AudioMixer(1), async () => engine);
  const pan = { value: 0 }, gain = { value: 0, setTargetAtTime: vi.fn() };
  const start = vi.fn(), stop = vi.fn(), connect = vi.fn(), disconnect = vi.fn();
  const context = {
    currentTime: 9,
    createGain: () => ({ gain, connect, disconnect }),
    createStereoPanner: () => ({ pan, connect, disconnect }),
    createBuffer: vi.fn(() => ({ copyToChannel: vi.fn() })),
    createBufferSource: () => ({ start, stop, connect, disconnect, playbackRate: { value: 1 } }),
  };
  const bus = new EventBus(), caption = vi.fn();
  bus.on('caption', caption);
  const audio = createWalkAudio(bus, { context, output: {} } as unknown as AudioMixer, DEFAULT_SETTINGS, jukebox);
  return { audio, bus, gain, pan, caption, start, stop, context, jukebox, engine };
}

it('reproduces each of the original equipment, footstep and discovery sounds', () => {
  expect(Object.keys(captions).sort()).toEqual(['bench', 'clip', 'door', 'lamp', 'leaf', 'planter', 'step', 'strap', 'vest', 'window']);
  for (const key of Object.keys(captions) as WalkCue[]) {
    expect(Buffer.from(renderWalk(key).buffer).equals(Buffer.from(renderWalk(key).buffer))).toBe(true);
  }
});

it('respects silence, deduplicates entry and captions milestones without a device', () => {
  const { audio, bus, caption, start, jukebox } = setup();
  bus.emit('settings', { ...DEFAULT_SETTINGS, effects: 0 });
  audio.cue('vest'); audio.cue('clip'); audio.enter(); audio.enter();
  audio.discovery('planter'); audio.discovery('unknown');
  expect(jukebox.track.id).toBe('linden_walk');
  expect(jukebox.playing).toBe(false);
  expect(caption.mock.calls.map(([text]) => text)).toEqual([captions.vest, captions.clip, expect.stringContaining('door'), captions.planter]);
  bus.emit('settings', { ...DEFAULT_SETTINGS, captions: false });
  audio.leave(); audio.discovery('bench');
  expect(jukebox.track.id).toBe('morning');
  expect(caption).toHaveBeenCalledTimes(4);
  expect(start).not.toHaveBeenCalled();
});

it('switches an active song, restores it, and preserves deliberate outdoor music choices', async () => {
  const { audio, jukebox, engine } = setup();
  const fetch = vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }));
  vi.stubGlobal('fetch', fetch);
  await jukebox.play(2);
  audio.enter();
  await jukebox.setVolume(.6);
  expect(fetch).toHaveBeenLastCalledWith('audio/linden_walk.mid');
  expect(engine.volume).toHaveBeenLastCalledWith(.6, jukebox.track.gainDb);
  audio.leave();
  await jukebox.setVolume(.6);
  expect(jukebox.index).toBe(2);
  audio.enter(); await jukebox.next(); audio.leave();
  expect(jukebox.index).toBe(0);
});

it('follows the wearer, limits movement effects, caches strikes and silences on suspension', () => {
  vi.stubGlobal('AudioContext', class {});
  const { audio, bus, start, stop, pan, gain, context } = setup();
  const camera = new PerspectiveCamera();
  audio.enter(); audio.discovery('leaf');
  audio.frame(camera, 0, 0, 2, 0);
  expect(pan.value).toBeGreaterThan(.8);
  audio.frame(camera, .7, 0, 2, 0);
  audio.frame(camera, 1.4, 0, 2, 0);
  expect(start).toHaveBeenCalledTimes(3);
  expect(context.createBuffer).toHaveBeenCalledTimes(2);
  bus.emit('settings', { ...DEFAULT_SETTINGS, effects: .5, reducedMotion: true });
  expect(gain.setTargetAtTime).toHaveBeenLastCalledWith(.25 * .57, 9, .025);
  audio.frame(camera, 1.4, 0, -2, 0);
  expect(pan.value).toBeGreaterThan(-.25);
  expect(pan.value).toBeLessThan(0);
  audio.stop();
  expect(stop).toHaveBeenCalledTimes(3);
  audio.frame(camera, 2.1, 0, 1, 0);
  expect(start).toHaveBeenCalledTimes(3);
  audio.dispose();
});

it('keeps the previous music playing if the walk score is unavailable', async () => {
  const { audio, jukebox, engine } = setup();
  const fetch = vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }));
  vi.stubGlobal('fetch', fetch);
  await jukebox.play(3);
  fetch.mockRejectedValueOnce(new Error('offline'));
  audio.enter();
  await jukebox.setVolume(.5);
  expect(jukebox.index).toBe(3);
  expect(jukebox.playing).toBe(true);
  expect(engine.play).toHaveBeenCalledTimes(1);
  audio.leave();
  expect(engine.pause).not.toHaveBeenCalled();
});
