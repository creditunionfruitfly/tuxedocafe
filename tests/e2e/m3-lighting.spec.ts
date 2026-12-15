import { expect, test } from '@playwright/test';
import budgets from '../../data/render-budgets.json' with { type: 'json' };
import { TIER_CONFIG, type Tier } from '../../src/core/tiers.ts';
import { STARTUP_TIMEOUT } from './config.ts';

for (const tier of Object.keys(TIER_CONFIG) as Tier[]) {
  test(`${tier} café lighting loads the full cast without shader errors`, async ({ page, isMobile }, info) => {
    const mobileTier = !TIER_CONFIG[tier].desktop;
    test.skip(isMobile !== mobileTier);
    const errors: string[] = [], bake: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('request', request => { if (/(cafe-daylight\.json|entry\.png)/.test(request.url())) bake.push(request.url()); });
    await page.goto(`./?tier=${tier}&flags=lifebreather`);
    await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
    await expect(page.locator('body')).toHaveAttribute('data-cats', 'mochi,waffles,pepper,biscuit,clementine,juniper,pixel,duchess');
    await expect(page.locator('body')).toHaveAttribute('data-lighting', tier === 'ultra' ? 'raycast' : 'baked');
    await expect(page.locator('body')).toHaveAttribute('data-cat-shadows', tier === 'ultra' ? 'shadow-map' : tier === 'low' ? 'off' : 'posed-atlas');
    const frame = await page.locator('body').evaluate(body => ({
      draws: Number(body.dataset.drawCalls), triangles: Number(body.dataset.triangles),
    }));
    expect(frame.draws).toBeGreaterThan(0);
    expect(frame.draws).toBeLessThanOrEqual(mobileTier ? 80 : tier === 'ultra' ? budgets.fullFrame.drawCalls : 300);
    expect(frame.triangles).toBeGreaterThan(0);
    expect(frame.triangles).toBeLessThanOrEqual(tier === 'ultra' ? budgets.fullFrame.submittedTriangles : 300_000);
    if (tier === 'ultra') {
      expect(bake).toEqual([]);
      expect(Number(await page.locator('body').getAttribute('data-gi-probes'))).toBeGreaterThan(0);
      expect(Number(await page.locator('body').getAttribute('data-gi-ms'))).toBeGreaterThan(0);
    } else expect(bake.map(url => new URL(url).pathname.split('.').at(-1)).sort()).toEqual(['json', 'png']);
    expect(errors).toEqual([]);
    await info.attach('lighting-metrics', { body: JSON.stringify(await page.locator('body').evaluate(body => ({ ...body.dataset }))), contentType: 'application/json' });
    await page.screenshot({ path: info.outputPath(`${tier}-full-cast.png`) });
  });
}

test('Ultra worker failure restores the playable baked café and posed shadows', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await page.addInitScript(() => {
    const RealWorker = window.Worker;
    window.Worker = class extends RealWorker {
      constructor(url: string | URL, options?: WorkerOptions) {
        if (String(url).includes('worker-') || String(url).includes('/gi/worker')) throw new Error('Expected lighting worker failure');
        super(url, options);
      }
    };
  });
  await page.goto('./?tier=ultra&flags=lifebreather');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
  await expect(page.locator('body')).toHaveAttribute('data-lighting', 'baked-fallback');
  await expect(page.locator('body')).toHaveAttribute('data-cat-shadows', 'posed-atlas');
  await expect(page.locator('#start')).toBeEnabled();
});

test('Desktop Ultra can be selected in Settings and persists without a tier query', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await page.goto('./?tier=low');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
  await page.locator('.top-settings').click();
  await page.getByLabel('Visual quality').selectOption('ultra');
  await expect(page).toHaveURL(/tier=ultra/);
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
  await expect(page.locator('body')).toHaveAttribute('data-lighting', 'raycast');
  await page.goto('./');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
  await expect(page.locator('body')).toHaveAttribute('data-tier', 'ultra');
  await expect(page.locator('body')).toHaveAttribute('data-lighting', 'raycast');
  await page.locator('.top-settings').click();
  await expect(page.getByLabel('Visual quality')).toHaveValue('ultra');
});

test('Ultra keeps the residents lit when detailed coats stream in', async ({ page, isMobile }, info) => {
  test.skip(isMobile);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(() => {
    // Hold the entry poses while allowing asynchronous texture uploads and renders.
    const frame = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => frame(() => callback(Number(document.documentElement.dataset.catClock ?? 1000)));
    const original = WebGL2RenderingContext.prototype.shaderSource;
    WebGL2RenderingContext.prototype.shaderSource = function (shader, source) {
      if (source.includes('uniform sampler2D furFlowMap')) {
        document.documentElement.dataset.coatLighting = source.includes('cafeIndirect(') ? 'indirect' : 'missing';
      }
      original.call(this, shader, source);
    };
  });
  await page.goto('./?tier=ultra&time=12:00&weather=clear');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
  await expect(page.locator('body')).toHaveAttribute('data-lighting', 'raycast');
  await page.locator('#start').click();
  await page.locator('#welcome-continue').click();
  await page.locator('#patron-name').fill('River');
  await page.getByRole('button', { name: 'Make yourself at home' }).click();
  await page.evaluate(() => { document.documentElement.dataset.catClock = '1100'; });
  await expect(page.locator('body')).toHaveAttribute('data-player', '0.00,2.20');
  await expect(page.locator('html')).toHaveAttribute('data-coat-lighting', 'indirect', { timeout: 20_000 });
  // Sample the tabby's torso between the chair and counter in the fixed noon view.
  const shot = await page.screenshot({ path: info.outputPath('ultra-streamed-coats.png') });
  const lit = await page.evaluate(async encoded => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(encoded), c => c.charCodeAt(0))]));
    const canvas = document.createElement('canvas'), context = canvas.getContext('2d')!;
    context.drawImage(bitmap, 489, 518, 10, 9, 0, 0, 10, 9);
    bitmap.close();
    const pixels = context.getImageData(0, 0, 10, 9).data;
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i]! > 12 && pixels[i]! < 110) count++;
    return count;
  }, shot.toString('base64'));
  expect(lit).toBeGreaterThan(45);
});
