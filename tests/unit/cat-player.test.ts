import { afterEach, expect, it, vi } from 'vitest';
import manifest from '../../audio/sfx/cat/manifest.json' with { type: 'json' };
import { AudioMixer } from '../../src/audio/mixer.ts';
import { CatPlayer } from '../../src/audio/cat-player.ts';

vi.mock('../../src/core/assets.ts', () => ({ optionalAssetUrl: (file: string) => file }));
afterEach(() => vi.unstubAllGlobals());

const cue = { id: 'waffles', event: 'cat.greet', gain: 1, stop: false };
const purr = { ...cue, event: 'cat.purr.soft' };
const node = () => ({ connect: vi.fn(), disconnect: vi.fn() });
function fixture(desktop = false, rejectOpus = false) {
  const gain = () => ({ ...node(), gain: { value: 0, setTargetAtTime(value: number) { this.value = value; } } });
  const panner = { ...node(), positionX: { value: 0 }, positionY: { value: 0 }, positionZ: { value: 0 }, panningModel: '' };
  const createGain = vi.fn(gain);
  const createBufferSource = vi.fn(() => Object.assign(new EventTarget(), node(), { playbackRate: { value: 1 }, start: vi.fn(), stop: vi.fn() }));
  const fetch = vi.fn(async (file: string) => ({ ok: true, arrayBuffer: async () => file }));
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('AudioContext', class {
    currentTime = 1;
    createGain = createGain;
    createBufferSource = createBufferSource;
    createPanner = () => panner;
    async decodeAudioData(file: string) {
      if (rejectOpus && file.endsWith('webm')) throw new Error('Unsupported');
      return { duration: 12, file };
    }
  });
  const mixer = new AudioMixer(.8);
  const player = new CatPlayer(mixer, desktop, .7);
  return { mixer, player, fetch, panner, createBufferSource, createGain };
}

it.each([[false, 'equalpower', false, 'webm'], [true, 'HRTF', true, 'm4a']] as const)(
  'tracks moving heads on desktop=%s and decodes the supported format', async (desktop, model, fallback, codec) => {
    const { player, fetch, panner, mixer, createGain } = fixture(desktop, fallback);
    expect(await player.codec).toBe(codec);
    const source = await player.play({ ...cue, event: 'cat.swat' }, 1);
    expect(fetch).toHaveBeenCalledTimes(fallback ? 2 : 1);
    expect(fetch).toHaveBeenLastCalledWith('audio/sfx/cat/sfx_cat_swat_01.' + codec);
    expect(source?.playbackRate.value).toBe(1);
    expect(player.tracking(cue.id)).toBe(true);
    player.position(cue.id, -2, 1, -3);
    expect(panner.panningModel).toBe(model);
    expect(panner.positionX.value).toBe(-2);
    player.position(cue.id, 2, 1, -5);
    expect(panner.positionX.value).toBe(2);
    expect(panner.positionZ.value).toBe(-5);
    source?.dispatchEvent(new Event('ended'));
    expect(player.tracking(cue.id)).toBe(false);
    player.setVolume(.5);
    expect(createGain.mock.results[0]!.value.gain.value).toBe(.25);
    expect(mixer.output.gain.value).toBeCloseTo(.64);
  });

it('varies reproducibly without consecutive repeats, respecting personal voices and shared pitch', async () => {
  async function run() {
    const { player } = fixture(), draws = [];
    let previous: AudioBuffer | null = null;
    for (let i = 0; i < 20; i++) {
      const source = (await player.play(cue))!;
      expect(source.buffer).not.toBe(previous);
      expect(source.playbackRate.value).toBeGreaterThanOrEqual(.92 * .96);
      expect(source.playbackRate.value).toBeLessThanOrEqual(.92 * 1.04);
      previous = source.buffer;
      draws.push([previous, source.playbackRate.value]);
    }
    const own = await player.play({ ...cue, id: 'clementine', event: 'cat.clementine.mew' });
    expect(own!.playbackRate.value).toBeLessThanOrEqual(1.04);
    return draws;
  }
  expect(await run()).toEqual(await run());
});

it('uses decoded loop points and ducks until the final purr stops, with no restarts on gain changes', async () => {
  const { player, mixer, createBufferSource, createGain } = fixture();
  const source = await player.play(purr), sound = manifest.sounds[0]!;
  expect(source).toMatchObject({ loop: true, loopStart: sound.loopStart, loopEnd: sound.loopEnd });
  const level = createGain.mock.results.at(-1)!.value.gain.value;
  expect(await player.play({ ...purr, gain: .4 })).toBe(source);
  expect(createBufferSource).toHaveBeenCalledTimes(1);
  expect(createGain.mock.results.at(-1)!.value.gain.value).toBeCloseTo(level * .4);
  expect(mixer.music.gain.value).toBeCloseTo(.71);
  player.setVolume(0);
  expect(mixer.music.gain.value).toBe(1);
  player.setVolume(1);
  await player.play({ ...purr, id: 'mochi' });
  await player.play({ ...purr, stop: true });
  expect(source!.stop).toHaveBeenCalled();
  expect(mixer.music.gain.value).toBeCloseTo(.71);
  player.stopAll();
  expect(mixer.music.gain.value).toBe(1);
});

it('cancels pending cues on exit or interruption and stays silent on missing takes', async () => {
  const { player, fetch, createBufferSource } = fixture();
  const pending = player.play(purr);
  await player.play({ ...purr, stop: true });
  expect(await pending).toBeNull();
  const newCue = player.play(cue);
  player.stopAll();
  expect(await newCue).toBeNull();
  fetch.mockRejectedValueOnce(new Error('Offline'));
  expect(await player.play({ ...cue, event: 'cat.sleep' })).toBeNull();
  expect(createBufferSource).not.toHaveBeenCalled();
  expect(player.tracking(purr.id)).toBe(false);
});
