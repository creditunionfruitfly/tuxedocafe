// Offline browser mix, with no device output or microphone access.
// Run after Playwright Chromium installation with node tools/audio/check-street.mjs.
import { strict as assert } from 'node:assert';
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { build } from 'vite';

const result = await build({
  configFile: false, logLevel: 'error',
  build: { write: false, lib: { entry: 'src/audio/street.ts', name: 'Linden', formats: ['iife'] } },
});
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.addScriptTag({ content: result[0].output[0].code });
  const report = await page.evaluate(async save => {
    const rate = 48000, context = new globalThis.OfflineAudioContext(2, rate * 8, rate);
    const api = globalThis.Linden.createStreetSound({ context, output: context.destination });
    const camera = { position: { x:0, z:-7 }, matrixWorldInverse: { elements:[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,-1,7,1] } };
    const car = { node: { position: { x:-4, z:-11 } } };
    const place = (x,volume=1) => { car.node.position.x=x; api.update(camera,[car],volume); };
    api.enter(1); place(-4);
    const changes = [
      [1.5, () => place(4)], [2.5, () => place(4,0)], [3, () => place(4)],
      [3.5, () => api.mute(true)], [4, () => api.mute(false)],
      [4.5, () => api.leave()], [6.5, () => { api.enter(1); place(0); }], [7.2, () => api.dispose()],
    ];
    const waits = changes.map(([time, fn]) => context.suspend(time).then(() => { fn(); return context.resume(); }));
    const output = await context.startRendering();
    await Promise.all(waits);
    const channels = [output.getChannelData(0), output.getChannelData(1)];
    const rms = (from,to) => channels.map(data => {
      let sum = 0;
      for(let i = Math.round(from*rate); i < Math.round(to*rate); i++) sum += data[i] ** 2;
      return Math.sqrt(sum / ((to-from)*rate));
    });
    let peak = 0, bytes = '';
    for(let i=0;i<output.length;i++) for(const data of channels) {
      peak = Math.max(peak,Math.abs(data[i]));
      if(save){ const sample=Math.round(data[i]*32767); bytes+=String.fromCharCode(sample&255,(sample>>8)&255); }
    }
    return { left:rms(1,1.45),right:rms(2,2.4),zero:rms(2.8,2.98),mute:rms(3.82,3.98),
      inside:rms(6.1,6.4),reenter:rms(6.53,6.89),disposed:rms(7.5,7.95),peak,pcm:save?btoa(bytes):null };
  }, Boolean(process.env.STREET_PCM));
  const {pcm, ...metrics} = report;
  if (pcm) writeFileSync(process.env.STREET_PCM,Buffer.from(pcm,'base64'));
  console.log(metrics);
  assert(metrics.left[0] > metrics.left[1]*1.3 && metrics.right[1] > metrics.right[0]*1.3);
  for(const key of ['zero','mute','inside','disposed']) assert(Math.max(...metrics[key]) < .00001, key);
  assert(metrics.peak < .3 && Math.min(...metrics.reenter) > .004);
} finally { await browser.close(); }
