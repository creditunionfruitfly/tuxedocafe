/* global window */
// Serve baseline/candidate on separate Vite ports. Raw captures belong in /tmp.
// FUR_TIERS, FUR_IDS and FUR_VIEWS narrow a run without changing its framing.
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [port = '4183', output = '/tmp/fur-review', mode = 'all'] = process.argv.slice(2);
const tiers = (process.env.FUR_TIERS || 'desktop,high,phone,mobile-high,low').split(',');
const residents = (process.env.FUR_IDS || 'mochi,waffles,pepper,biscuit,clementine,juniper,pixel,duchess').split(',');
const views = mode === 'macro' ? ['chest', 'cheek', 'flank', 'tail']
  : (process.env.FUR_VIEWS || 'front,side,rear,three').split(',');
const entry = '<style>*{margin:0}canvas{width:100vw;height:100vh;display:block}</style>'
  + '<canvas></canvas><script type="module" src="./tools/engine/fur-review/stage.js"></script>';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});
const results = [];
const saveMetrics = () => writeFile(path.join(output, 'metrics.json'), JSON.stringify(results, null, 2));
const saveImage = (name, bytes) => writeFile(path.join(output, name), Buffer.from(bytes, 'base64'));

try {
  for (const tier of tiers) {
    const page = await browser.newPage({ viewport: { width: 960, height: 720 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.route('**/fur-review?*', route => route.fulfill({ body: entry, contentType: 'text/html' }));
    // Vite cannot serve the transcoder through a dependency symlink outside its root.
    await page.route(/basis_transcoder\.(wasm|js)$/, route => route.fulfill({
      path: path.resolve('node_modules/three/examples/jsm/libs/basis',
        path.basename(new URL(route.request().url()).pathname)),
      contentType: route.request().url().endsWith('.js') ? 'application/javascript' : 'application/wasm',
    }));
    await page.goto(`http://127.0.0.1:${port}/tuxedocafe/fur-review?tier=${tier}`);
    await page.waitForFunction(() => window.ready, undefined, { timeout: 120000 });

    const measuredViews = ['shots', 'macro', 'timing'].includes(mode) ? [] : ['standard', 'wide'];
    for (const view of measuredViews) {
      for (const castMode of ['room', 'residents']) {
        const metrics = await page.evaluate(options => window.measure(options), { view, castMode });
        results.push({ tier, view, castMode, ...metrics, errors: [...errors] });
        await saveMetrics();
        if (mode === 'all') {
          await page.screenshot({ path: path.join(output, `${tier}-${view}-${castMode}.png`) });
        }
      }
    }

    if (['all', 'shots', 'macro'].includes(mode) && ['desktop', 'phone', 'low'].includes(tier)) {
      for (const id of residents) {
        for (const view of views) {
          const region = mode === 'macro' ? view : undefined;
          const bytes = await page.evaluate(options => window.draw(options), {
            id, view: mode === 'macro' ? 'side' : view, region,
          });
          await saveImage(`${tier}-${id}-${view}.png`, bytes);
          if (id === 'duchess' && (view === 'side' || mode === 'macro')) {
            const bare = await page.evaluate(region => window.draw({
              id: 'duchess', view: 'side', cards: false, region,
            }), region);
            await saveImage(`${tier}-duchess-${view}-cardless.png`, bare);
          }
        }
      }
    }
    if (mode === 'timing') {
      const timing = await page.evaluate(() => window.timeFrames());
      results.push({ tier, timing, errors });
    }
    if (errors.length) throw new Error(errors.join('\n'));
    await page.close();
    await saveMetrics();
  }
} finally {
  await browser.close();
}
console.log(results.map(({ tier, view, castMode, calls, triangles, glError, errors }) => ({
  tier, view, castMode, calls, triangles, glError, errors,
})));
