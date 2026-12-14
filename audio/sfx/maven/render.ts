import { createRng } from '../../../src/core/rng.ts';
import phrases from './phrases.json' with { type: 'json' };

export const voiceRate = 24000;
const turn = 2 * Math.PI;

// Hand-authored knots specify time (ms), pitch (Hz), amplitude, jaw opening and air.
export function renderVoice(gesture: keyof typeof phrases, take: number) {
  const path = phrases[gesture][take]!;
  const random = createRng('maven:' + gesture + take);
  const out = new Float32Array(path.at(-1)![0]! * voiceRate / 1000 + 2400);
  const smile = gesture === 'laugh' ? 1 : gesture === 'hum' ? .45 : 0;
  let phase = 0, drift = 0, shimmer = 1, peak = 0, power = 0, max = 0, k = 1;
  const window = .4 * voiceRate;
  const tract = [177, 249, 311, 439].map(width => {
    const r = Math.exp(-Math.PI * width / voiceRate);
    return { r, a: 0, b: 0, y: 0, z: 0 };
  });
  for (let i = 0; i < out.length; i++) {
    const ms = Math.min(path.at(-1)![0]!, i * 1000 / voiceRate);
    if (ms > path[k]![0]!) k++;
    const from = path[k-1]!, to = path[k]!;
    const u = (ms - from[0]!) / (to[0]! - from[0]!);
    const w = u * .7 + u * u * (3 - 2*u) * .3;
    const mix = (j: number) => from[j]! + w * (to[j]! - from[j]!);
    const pitch = mix(1) * 1.07, gain = mix(2), jaw = mix(3), air = mix(4) ** 1.25;
    phase += pitch * (1 + drift + .009 * Math.sin(ms * .031)) / voiceRate;
    if (phase >= 1) {
      phase--;
      drift = random.range(-.012, .012);
      shimmer = random.range(.92, 1.08);
    }

    // Derivative of a glottal pulse. Aspiration grows while the folds separate.
    const open = .48 + .03 * air, close = .27 + .1 * air;
    const pulse = phase < open ? Math.sin(Math.PI * phase / open)
      : phase < open + close ? -open/close * Math.sin(Math.PI * (phase-open) / close) : 0;
    const wind = random.range(-1, 1) * (.42 + .58 * Math.sin(Math.PI * phase));
    let x = shimmer * pulse * (1-air) + wind * air * 1.94;
    if (i % 24 === 0) {
      // Keep the nose dark and closed in a hum. Smiling raises the second formant.
      const hz = [287 + jaw*474, 1090 + jaw*551 + smile*310, 2610 + jaw*244 + smile*186, 3910];
      for (let j = 0; j < tract.length; j++) {
        const pole = tract[j]!;
        pole.a = 2 * pole.r * Math.cos(turn * hz[j]! / voiceRate);
        pole.b = 1 + pole.r ** 2 - pole.a;
      }
    }
    for (let j = 0; j < 4; j++) {
      const pole = tract[j]!;
      if (j === 1) x += wind * air * (.4 + jaw * .115);
      x = pole.b * x + pole.a * pole.y - pole.r ** 2 * pole.z;
      pole.z = pole.y;
      pole.y = x;
    }
    // Two short early reflections in the café, with a 100 ms tail.
    const room = (out[i-739] ?? 0) * .12 + (out[i-1151] ?? 0) * .09;
    out[i] = ((x + wind * air * .022) * gain + room) * Math.min(1, (out.length - 1 - i) / 480);
    peak = Math.max(peak, Math.abs(out[i]!));
    power += out[i]! ** 2 - (out[i-window] ?? 0) ** 2;
    max = Math.max(max, power);
  }
  const level = Math.min(.27/peak, .063 / Math.sqrt(max/window));
  for (let i = 0; i < out.length; i++) out[i] = out[i]! * level;
  return out;
}
