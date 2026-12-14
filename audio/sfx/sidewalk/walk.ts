import { createRng } from '../../../src/core/rng.ts';

export const captions = {
  vest: 'Fabric rustles and the vest snaps shut', clip: 'The lead clicks into place',
  step: 'Soft footsteps on the pavement', strap: 'The woven straps rustle',
  planter: 'Leaves brush together', leaf: 'A dry leaf skitters past',
  bench: 'The wooden bench creaks', window: 'A faint chime behind the glass',
  lamp: 'A flutter beside the lamp', door: 'The café door chimes',
};
export type WalkCue = keyof typeof captions;
export const rate = 24000;
const lengths = { vest: .56, clip: .33, step: .27, strap: .23, planter: .92, leaf: .58, bench: .43, window: .9, lamp: .46, door: 1.1 };

/** Hand-authored foley only. The resident's vocalizations and paws belong to CatPlayer. */
export function renderWalk(key: WalkCue) {
  const pcm = new Float32Array(Math.round(lengths[key] * rate)), rng = createRng('walk:' + key);
  const burst = (at: number, duration: number, frequency: number, level: number, grain = 0) => {
    const start = Math.round(at * rate), n = Math.min(pcm.length - start, Math.round(duration * rate));
    let low = 0, high = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate, phase = 2 * Math.PI * frequency * t;
      const env = Math.min(1, i / (grain ? n * .16 : 42), (n - i - 1) / 100) * Math.exp(-4 * i / n);
      let sample: number;
      if (grain) {
        low += grain * (rng.range(-1, 1) - low);
        high += .22 * grain * (low - high);
        sample = low - high;
      } else {
        sample = Math.sin(phase) + .25 * Math.sin(2.37 * phase) * Math.exp(-t * 15);
      }
      pcm[start + i] = pcm[start + i]! + level * env * sample;
    }
  };
  const brush = (at: number, seconds: number, level: number, brightness: number) =>
    burst(at, seconds, 0, level, brightness);
  switch (key) {
    case 'vest':
      brush(0, .37, .18, .45); brush(.14, .31, .17, .57);
      burst(.34, .09, 613, .065); burst(.357, .13, 421, .1); break;
    case 'clip':
      burst(0, .08, 983, .075); brush(.036, .084, .23, .6);
      burst(.068, .24, 1901, .072); burst(.074, .14, 2670, .032); break;
    case 'step':
      burst(0, .13, 98, .068); brush(0, .12, .2, .19);
      brush(.073, .16, .09, .42); burst(.084, .16, 71, .044); break;
    case 'strap':
      brush(0, .16, .064, .51); brush(.076, .13, .075, .32); break;
    case 'planter':
    case 'leaf':
      for (let i = 0; i < (key === 'leaf' ? 9 : 20); i++)
        brush(rng.range(0, lengths[key] - .17), rng.range(.04, .19), rng.range(.06, .14), rng.range(.36, .7));
      break;
    case 'door':
      burst(0, 1.04, 1236, .054); burst(.093, .9, 1641, .028); break;
    case 'window':
      burst(0, .74, 587, .043); burst(.12, .72, 880, .028); break;
    case 'bench':
      for (let i = 0; i < 6; i++) burst(i * .044, .14, 208 + i * 12, .031);
      brush(.06, .32, .13, .25); break;
    case 'lamp':
      for (let i = 0; i < 8; i++) brush(i * .048, .066, .11, .48);
  }
  for (let i = 0; i < pcm.length; i++) pcm[i] = pcm[i]! * 1.6;
  return pcm;
}
