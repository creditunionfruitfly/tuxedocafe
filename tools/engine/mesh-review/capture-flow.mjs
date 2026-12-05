// node tools/engine/mesh-review/capture-flow.mjs BASELINE_GLB_DIR CANDIDATE_GLB_DIR OUTPUT_DIR
import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';
const run = promisify(execFile);
const [baseline, candidate, output] = process.argv.slice(2);
const ids = ['mochi', 'waffles', 'pepper', 'biscuit', 'clementine', 'juniper', 'pixel', 'duchess'];
const before = new Map(), maps = new Map();
const report = {};

function angle(left, right) {
  if (!left || !right) return undefined;
  const dot = left.reduce((sum, value, i) => sum + value * right[i], 0);
  return 180 / Math.PI * Math.acos(Math.min(1, Math.max(-1, dot)));
}

function compare(old, current, property) {
  const angles = [], outliers = [];
  for (const [i, sample] of current.entries()) {
    const degrees = angle(old[i][property], sample[property]);
    if (degrees === undefined) continue;
    angles.push(degrees);
    if (degrees > 90) outliers.push({
      restPosition: old[i].rest, degrees,
      faceNormalChangeDegrees: angle(old[i].normal, sample.normal),
      skinnedVectorChangeDegrees: angle(old[i].skinned, sample.skinned),
    });
  }
  angles.sort((a, b) => a - b);
  return {
    comparable: angles.length, medianDegrees: angles[Math.floor(angles.length * .5)],
    p95Degrees: angles[Math.floor(angles.length * .95)], maxDegrees: angles.at(-1), outliers,
  };
}

await mkdir(output, { recursive: true });
for (const id of ids) {
  if (id === 'pepper') continue; // Pepper's archive has no resident flow bitmap.
  const asset = path.resolve('public/assets/art/cats/textures', id, 'flow-1024.ktx2');
  const { stdout } = await run(process.env.KTX_PATH ?? 'ktx', ['extract', '--raw', '--transcode', 'rgba8', asset, '-'],
    { encoding: 'buffer', maxBuffer: 6 * 1024 * 1024 });
  if (stdout.length !== 1024 * 1024 * 4) throw new Error('Invalid flow dimensions for ' + id);
  maps.set(id, stdout);
}
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const [version, models] of [['before', baseline], ['after', candidate]]) {
    const page = await browser.newPage({ viewport: { width: 680, height: 480 }, deviceScaleFactor: 1 });
    await page.route(/cat_master_lod[012]\.glb/, route => route.fulfill({
      path: path.join(models, path.basename(new URL(route.request().url()).pathname)), contentType: 'model/gltf-binary'
    }));
    await page.route('**/__mesh-review-flow/*', route => {
      const id = path.basename(new URL(route.request().url()).pathname);
      return maps.has(id) ? route.fulfill({ body: maps.get(id), contentType: 'application/octet-stream' }) : route.fulfill({ status: 204 });
    });
    await page.route(/basis_transcoder\.(wasm|js)$/, route => route.fulfill({
      path: path.resolve('node_modules/three/examples/jsm/libs/basis', path.basename(new URL(route.request().url()).pathname)),
      contentType: route.request().url().endsWith('.wasm') ? 'application/wasm' : 'application/javascript',
    }));
    await page.route('**/mesh-review?*', route => route.fulfill({ contentType: 'text/html',
      body: '<style>*{margin:0}canvas{width:100vw;height:100vh;display:block}</style><canvas></canvas><script type="module" src="./tools/engine/mesh-review/stage.js"></script>' }));
    await page.goto('http://127.0.0.1:4182/tuxedocafe/mesh-review?tier=desktop');
    await page.waitForFunction(() => globalThis.ready, undefined, { timeout: 120000 });
    for (const id of ids) {
      const shot = await page.evaluate(async options => {
        const { captureFlow } = await import('./tools/engine/mesh-review/flow.js');
        return captureFlow(options);
      }, { id, anchors: before.get(id)?.anchors });
      await writeFile(path.join(output, version + '-' + id + '.jpg'), Buffer.from(shot.image, 'base64'));
      if (version === 'before') {
        before.set(id, shot);
        continue;
      }
      const old = before.get(id).samples;
      report[id] = {
        source: shot.source, anchors: shot.anchors.length,
        shaded: compare(old, shot.samples, 'shaded'), planar: compare(old, shot.samples, 'planar'),
      };
    }
    await page.close();
  }
} finally { await browser.close(); }
await writeFile(path.join(output, 'angles.json'), JSON.stringify(report, null, 2) + '\n');
