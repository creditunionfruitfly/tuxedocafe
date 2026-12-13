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
