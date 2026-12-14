import { expect, test } from '@playwright/test';
import { cafeDefaults } from '../../src/core/flags.ts';
import { STARTUP_TIMEOUT } from './config.ts';

const expectCommit = process.env.EXPECT_COMMIT;

// Live runs wait until the CDN serves the deployed commit, for up to 5 minutes.
test.beforeAll(async ({ request, baseURL }) => {
  if (!expectCommit) return;
  test.setTimeout(6 * 60_000);
  const deadline = Date.now() + 5 * 60_000;
  let seen = 'nothing yet';
  while (Date.now() < deadline) {
    const response = await request.get(new URL(`version.json?t=${Date.now()}`, baseURL).href);
    if (response.ok()) {
      const info = (await response.json()) as { commit?: string };
      if (info.commit === expectCommit) return;
      seen = info.commit ?? 'no commit field';
    }
    await new Promise((resolve) => setTimeout(resolve, 15_000));
  }
  throw new Error(`The live site still serves ${seen}, not ${expectCommit}, after 5 minutes.`);
});

test('boots the café with no console errors', async ({ page }, testInfo) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(String(error)));

  await page.goto('./');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
  await expect(page.locator('body')).toHaveAttribute('data-maven-lod', /^[0-3]$/, { timeout: STARTUP_TIMEOUT });
  await expect(page.locator('#find-maven')).toHaveText('Maven');
  await expect(page.locator('body')).toHaveAttribute('data-bake', /^[a-f0-9]{12}$/);
  const released = cafeDefaults.includes('lifebreather');
  await expect(page.locator('body')).toHaveAttribute('data-bake-resolution', released ? '1024' : '2048');
  if (released) {
    await expect(page.locator('body')).toHaveAttribute('data-cats', 'mochi,waffles,pepper,biscuit,clementine,juniper,pixel,duchess');
    const resources = await page.evaluate(() => performance.getEntriesByType('resource').map(e => e.name));
    expect(resources.filter(url => /(?:sidewalk|perks)\.glb/.test(url))).toEqual([]);
  }
  await expect(page.locator('body')).toHaveAttribute('data-live-version', /^(ok|newer)$/);
  await expect(page.locator('#build-stamp')).toHaveText(/\S+ · \S+/);
  await expect(page.locator('#music-pill')).toContainText('Morning Light');
  // The pill starts the synth on a real gesture; the worklet, bank and cue must load without errors.
  await page.locator('#music-pill [data-toggle]').click();
  await expect(page.locator('#music-pill [data-toggle]')).toHaveAttribute('aria-label', 'Pause music');
  await page.waitForTimeout(1500);

  await page.screenshot({ path: testInfo.outputPath('cafe.png') });
  expect(problems).toEqual([]);
});

test.describe('site files', () => {
  test.skip(({ isMobile }) => isMobile, 'These checks need no browser emulation.');

  test('serves version.json under the base path', async ({ request, baseURL }) => {
    const response = await request.get(new URL('version.json', baseURL).href);
    expect(response.ok()).toBe(true);
    const info = (await response.json()) as Record<string, unknown>;
    expect(info).toMatchObject({ version: expect.any(String), commit: expect.any(String), channel: expect.any(String) });
    if (expectCommit) expect(info.commit).toBe(expectCommit);
  });

  test('unknown paths are 404s, as on Pages', async ({ request, baseURL }) => {
    const response = await request.get(new URL('no-such-room/', baseURL).href);
    expect(response.status()).toBe(404);
  });
});

test('existing cats links still open the full cast', async ({ page }, testInfo) => {
  const problems: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
  page.on('pageerror', (error) => problems.push(String(error)));
  await page.goto('./?flags=cats');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
  await expect(page.locator('body')).toHaveAttribute('data-cats', 'mochi,waffles,pepper,biscuit,clementine,juniper,pixel,duchess');
  await page.screenshot({ path: testInfo.outputPath('cafe-cast.png') });
  expect(problems).toEqual([]);
});
