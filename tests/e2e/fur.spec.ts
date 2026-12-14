import { test, expect } from '@playwright/test';

test('Mochi compiles the fur finish and survives missing optional maps', async ({ page, isMobile }) => {
  let fallback = false;
  const aborted = new Set<string>();
  const errors: string[] = [];
  const received = new Set<string>();
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
   const expectedFailure = fallback && message.text().includes('Failed to load resource');
   if (message.type() === 'error' && !expectedFailure) errors.push(message.text());
  });
  page.on('response', response => {
   if (response.ok() && response.url().includes('/textures/mochi/')) {
    received.add(new URL(response.url()).pathname.split('/').at(-1)!);
   }
  });
  const tier = isMobile ? 'low' : 'desktop';
  await page.goto(`./?lookdev=cat&cat=mochi&tier=${tier}`);
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 120000 });
  await expect(page.locator('#lookdev-status')).toContainText('Mochi');
  const furAssets = ['flow-1024.ktx2', 'coat-1024.ktx2', 'strand-256.ktx2'];
  for (const asset of furAssets) expect(received.has(asset)).toBe(true);
  fallback = true;
  await page.route(/\/textures\/mochi\/(?:flow|coat|strand)[^/]*\.(?:ktx2|png|jpg)(?:\?.*)?$/, route => {
   aborted.add(new URL(route.request().url()).pathname.split('/').at(-1)!);
   return route.abort();
  });
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 120000 });
  await expect(page.locator('#lookdev-status')).toContainText('Mochi');
  for (const asset of furAssets) expect(aborted.has(asset)).toBe(true);
  expect(errors).toEqual([]);
});
