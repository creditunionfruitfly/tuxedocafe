/* global window */
// Matched face captures through the existing production-material review stage.
import { chromium } from '@playwright/test';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';

const [models, output, tiers = 'desktop,phone,low', port = '4194'] = process.argv.slice(2);
if (!models || !output) throw new Error('Expected MODELS OUTPUT [TIERS] [PORT]');
const residents = ['mochi', 'waffles', 'pepper', 'biscuit', 'clementine', 'juniper', 'pixel', 'duchess'];
const entry = '<style>*{margin:0}canvas{width:100vw;height:100vh;display:block}</style>'
  + '<canvas></canvas><script type="module" src="./tools/engine/mesh-review/stage.js"></script>';
const expressions = JSON.parse(await readFile('public/assets/art/cats/cat_expressions.json', 'utf8')).expressions;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const report = [];
await mkdir(output, { recursive: true });
try {
  for (const tier of tiers.split(',')) {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.route(/cat_master_lod[012]\.glb/, route => route.fulfill({
      path: path.join(models, path.basename(new URL(route.request().url()).pathname)), contentType: 'model/gltf-binary',
    }));
    await page.route('**/mesh-review?*', route => route.fulfill({ body: entry, contentType: 'text/html' }));
    // Transform the served module so Vite's resolved imports remain intact.
    await page.route('**/tools/engine/mesh-review/stage.js', async route => {
      const response = await route.fetch();
      const body = (await response.text()).replace('Vector3(0, -.009, .070)', 'Vector3(0, .005, .070)')
        .replace('close ? 39 : 49', 'close ? 30 : 49');
      await route.fulfill({ response, body });
    });
    await page.route(/textures\/[a-z]+\/phase-lod[012]\.bin$/, async route => {
      const suffix = new URL(route.request().url()).pathname.split('/textures/')[1];
      const file = path.join(models, 'phase', suffix);
      try { await route.fulfill({ body: await readFile(file), contentType: 'application/octet-stream' }); }
      catch { await route.continue(); }
    });
    await page.route(/basis_transcoder\.(wasm|js)$/, route => route.fulfill({
      path: path.resolve('node_modules/three/examples/jsm/libs/basis', path.basename(new URL(route.request().url()).pathname)),
      contentType: route.request().url().endsWith('.js') ? 'application/javascript' : 'application/wasm',
    }));
    await page.goto(`http://127.0.0.1:${port}/tuxedocafe/mesh-review?tier=${tier}`);
    await page.waitForFunction(() => window.ready, undefined, { timeout: 120000 });
    for (const id of residents) {
      const variants = [['front', 'muzzle-front', undefined], ['three', 'muzzle-three', undefined], ['side', 'muzzle-side', undefined]];
      for (const name of ['blink', 'snarl', 'whiskers_forward']) {
        const { curves } = expressions.find(expression => expression.name === name);
        const [peak] = Object.values(curves)[0].reduce((a, b) => a[1] >= b[1] ? a : b);
        const morphs = Object.fromEntries(Object.entries(curves).map(([key, keys]) => [key, keys.find(([time]) => time === peak)[1]]));
        variants.push([name, 'muzzle-three', morphs]);
      }
      variants.push(['groom', 'muzzle-three', undefined]);
      variants.push(['drink', 'muzzle-three', undefined]);
      for (const [name, view, morphs] of variants) {
        const bytes = await page.evaluate(options => window.draw(options), { id, view, headLocal: true, morphs,
          ...(name === 'groom' ? { pose: 'cat.care.groom_face', phase: .43 } : {}),
          ...(name === 'drink' ? { pose: 'cat.care.drink_lap', phase: .53 } : {}),
        });
        await writeFile(path.join(output, `${tier}-${id}-${name}.jpg`), Buffer.from(bytes, 'base64'));
      }
    }
    report.push(await page.evaluate(({ tier, errors }) => ({ tier, errors,
      glError: window.meshReview.display.renderer.getContext().getError(),
      render: window.meshReview.display.renderer.info.render,
    }), { tier, errors }));
    if (errors.length || report.at(-1).glError) throw new Error(JSON.stringify(report.at(-1)));
    await page.close();
  }
} finally { await browser.close(); }
await writeFile(path.join(output, 'metrics.json'), JSON.stringify(report, null, 2) + '\n');
console.log(report);
