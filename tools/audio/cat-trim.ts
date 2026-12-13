export const rate = 48000;

/** Mono 48 kHz PCM. FFmpeg trims LAME gapless metadata before this stage. */
export function trimCat(pcm: Float32Array, loop: boolean, seconds: number) {
  let peak = 0;
  for (const x of pcm) peak = Math.max(peak, Math.abs(x));
  if (!(peak > .00001)) throw Error('Missing or silent cat recording');
  const active = (x: number) => Math.abs(x) > peak * (loop ? .002 : .012);
  const start = Math.max(0, pcm.findIndex(active) - (loop ? 0 : rate / 100));
  const end = Math.min(pcm.length, pcm.findLastIndex(active) + (loop ? 1 : rate / 12));
  const data = pcm.slice(start, loop ? Math.min(end, start + seconds * rate) : end);
  if (data.length < rate * .04) throw Error('Recording too short');
  if (!loop) {
    // Smooth the cut at both ends. Keep the pre-roll and transient intact.
    for (let i = 0; i < 96; i++) data[i] = data[i]! * i / 96;
    for (let i = 0; i < 480; i++) data[data.length - 1 - i] = data[data.length - 1 - i]! * i / 480;
    return { samples: data, loopStart: 0, loopEnd: null };
  }
  const fade = rate / 50, length = data.length - fade;
  if (length < (seconds - .25) * rate) throw Error('Short loop or excessive padding');
  // Overlap the last 20 ms with the first 20 ms. Guard samples on both sides
  // keep codec priming, ringing, and trailing silence outside the play region.
  for (let i = 0; i < fade; i++) {
    const t = i / (fade - 1);
    data[i] = data[length + i]! * Math.cos(t * Math.PI / 2) + data[i]! * Math.sin(t * Math.PI / 2);
  }
  const pad = rate / 20, samples = new Float32Array(length + 2 * pad);
  samples.set(data.subarray(length - pad, length));
  samples.set(data.subarray(0, length), pad);
  samples.set(data.subarray(0, pad), length + pad);
  return { samples, loopStart: pad / rate, loopEnd: (length + pad) / rate };
}
