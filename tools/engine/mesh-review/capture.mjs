/* global window */
// Run in the repository root while Vite serves localhost:4182.
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [models, out, tier = 'desktop', subset] = process.argv.slice(2);
if (!models || !out) throw new Error('Expected SNAPSHOT_GLB_DIR OUTPUT_DIR [desktop|phone|low] [limbs|mouth|expressions]');
const poses = {
  rest: ['rest', 0],
  idle: ['cat.loco.idle', .5],
  walk: ['cat.loco.walk', .34],
  sit: ['cat.rest.sit_idle', .5],
  crouch: ['cat.care.eat_crouch', .46],
  leap: ['cat.move.jump_up_low', .55],
  land: ['cat.move.land', .34],
  drink: ['cat.care.drink_lap', .53],
  groom: ['cat.care.groom_face', .43],
  flank: ['cat.care.groom_flank', .42],
};
const fullBody = ['front', 'side', 'rear'];
const muzzle = ['muzzle-front', 'muzzle-side'];
const residents = ['mochi', 'waffles', 'pepper', 'biscuit', 'clementine', 'juniper', 'pixel', 'duchess'];
const entry = '<style>*{margin:0}canvas{width:100vw;height:100vh;display:block}</style>' +
  '<canvas></canvas><script type="module" src="./tools/engine/mesh-review/stage.js"></script>';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--no-sandbox'],
});
try {
  const page = await browser.newPage({ viewport: { width: 560, height: 420 }, deviceScaleFactor: 1 });
  let error;
  page.on('pageerror', e => { error = e; console.error(e); });
  page.on('response', response => {
    if (response.status() >= 400) console.error(response.status(), response.url());
  });
  // Freeze only the runtime mesh. Both revisions share the actual café, clips, lighting, maps and render path.
  await page.route(/cat_master_lod[012]\.glb/, route => route.fulfill({
    path: path.join(models, path.basename(new URL(route.request().url()).pathname)),
    contentType: 'model/gltf-binary',
  }));
  await page.route('**/mesh-review?*', route => route.fulfill({ body: entry, contentType: 'text/html' }));
  // Vite restricts @fs paths for a node_modules symlink outside the workspace.
  await page.route(/basis_transcoder\.(wasm|js)$/, route => route.fulfill({
    path: path.resolve('node_modules/three/examples/jsm/libs/basis', path.basename(new URL(route.request().url()).pathname)),
    contentType: route.request().url().endsWith('.js') ? 'application/javascript' : 'application/wasm',
  }));
  await page.goto('http://127.0.0.1:4182/tuxedocafe/mesh-review?tier=' + tier);
  await page.waitForFunction(() => window.ready, undefined, { timeout: 120000 }).catch(e => { throw error || e; });

  async function snap(name, options) {
    const bytes = await page.evaluate(o => window.draw(o), options);
    await writeFile(path.join(out, name + '.jpg'), Buffer.from(bytes, 'base64'));
  }
  if (subset === 'expressions') {
    const { expressions } = JSON.parse(await readFile('public/assets/art/cats/cat_expressions.json', 'utf8'));
    for (const name of ['blink', 'whiskers_forward', 'snarl']) {
      const { curves } = expressions.find(expression => expression.name === name);
      // These synchronized authored curves all have a key at the peak of the first channel.
      const [peak] = Object.values(curves)[0].reduce((a, b) => a[1] >= b[1] ? a : b);
      const morphs = Object.fromEntries(Object.entries(curves).map(([key, keys]) => [
        key, keys.find(([time]) => time === peak)[1],
      ]));
      for (const id of residents) await snap(id + '-expression-' + name, {
        id, morphs, mode: 'coat', view: 'muzzle-three', headLocal: true,
      });
    }
  } else if (subset === 'mouth') {
    for (const label of ['rest', 'drink', 'groom', 'flank']) {
      const [pose, phase] = poses[label];
      for (const mode of ['coat', 'clay']) {
        for (const view of muzzle) {
          await snap([label, view, mode, 'headlocal'].join('-'), { pose, phase, mode, view, headLocal: true, distance: .115 });
        }
      }
    }
  } else if (subset === 'limbs') {
    for (const label of ['rest', 'walk', 'sit', 'crouch', 'leap', 'land']) {
      const [pose, phase] = poses[label];
      for (const view of fullBody) await snap([label, view, 'clay'].join('-'), { pose, phase, view, mode: 'clay' });
    }
  } else {
    if (tier === 'desktop') {
      for (const [label, [pose, phase]] of Object.entries(poses)) {
        let views = fullBody;
        if (label === 'rest') views = [...fullBody, ...muzzle];
        if (['drink', 'groom', 'flank'].includes(label)) views = muzzle;
        for (const mode of ['clay', 'coat', 'wire', 'grid']) {
          for (const view of views) await snap([label, view, mode].join('-'), { pose, phase, view, mode });
        }
      }
      for (let i = 0; i < 32; i++) {
        const t = i / 12;
        await snap('motion-' + String(i).padStart(2, '0'), {
          view: 'three', mode: 'coat', pose: 'cat.loco.walk', phase: (t / .8) % 1,
          blend: {
            pose: 'cat.rest.sit_down',
            phase: Math.min(.97, Math.max(0, (t - .9) / 1.3)),
            weight: Math.min(1, Math.max(0, (t - .9) / .25)),
          },
        });
      }
    }
    for (const id of residents) {
      for (const view of ['side', 'muzzle-three']) await snap(id + '-' + view, { id, pose: 'cat.loco.walk', phase: .34, view });
    }
    for (const distance of [.65, 1.2, 2.1]) {
      await snap('distance-' + distance, { view: 'three', distance, pose: 'cat.loco.walk', phase: .34 });
    }
  }
} finally {
  await browser.close();
}
