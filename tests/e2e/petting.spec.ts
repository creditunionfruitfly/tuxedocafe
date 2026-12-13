import { expect, test } from '@playwright/test';
import { STARTUP_TIMEOUT } from './config.ts';

test('guided contact needs a hold, follows the mirrored hand and releases immediately', async ({ page, isMobile }, info) => {
  // Leave the first offer to the resident. Freeze the seeded cast during profile
  // setup so the same willing resident is still in reach on slow software GL.
  await page.addInitScript(() => {
    const frame = window.requestAnimationFrame.bind(window);
    let time = 1000;
    window.requestAnimationFrame = callback => frame(() => {
      if (document.documentElement.dataset.playGuide) time += 100;
      callback(time);
    });
  });
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('./?flags=lifebreather&tier=' + (isMobile ? 'low' : 'desktop'));
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
  await page.locator('#start').click(); await page.locator('#patron-name').fill('River');
  await page.getByRole('button', { name: 'Make yourself at home' }).click();
  if (isMobile) {
    await page.locator('.top-settings').tap();
    await page.locator('[name=leftHanded]').check();
    await page.locator('[name=holdToggle]').check();
    await page.locator('#close-settings').tap();
  }
  // Right-drag down and right to the near-side resting place at (1.15, 1.47).
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width * .25, height * .22); await page.mouse.down({ button: 'right' });
  await page.mouse.move(width * .25 + 335, height * .22 + 243); await page.mouse.up({ button: 'right' });
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  if (isMobile) await page.touchscreen.tap(width / 2, height / 2);
  else await page.mouse.click(width / 2, height / 2);
  const menu = page.locator('#radial-menu');
  await expect(menu).toHaveAttribute('aria-label', 'Waffles');
  await page.evaluate(() => { document.documentElement.dataset.playGuide = 'yes'; });
  await menu.locator('[data-id=pet]').click();
  await menu.locator('[data-id=face]').click();
  const cheek = menu.locator('[data-id=cheeks]');
  await expect(cheek).toHaveAttribute('aria-disabled', 'false', { timeout: 15_000 });
  if (isMobile) await cheek.tap();
  else {
    await cheek.click();
    await expect(body).toHaveAttribute('data-touch-zone', '');
    await cheek.hover(); await page.mouse.down();
  }
  await expect(body).toHaveAttribute('data-touch-zone', 'cheeks', { timeout: 15_000 });
  await page.screenshot({ path: info.outputPath('rub-cheek.png') });
  const head = await menu.locator('[data-id=head]').boundingBox(), leave = await page.locator('#leave').boundingBox();
  expect(head!.y + head!.height).toBeLessThan(leave!.y);
  const counts = await body.evaluate(node => [node.dataset.drawCalls, node.dataset.triangles]);
  await info.attach('contact-counts', { body: JSON.stringify(counts), contentType: 'application/json' });
  if (isMobile) await cheek.tap(); else await page.mouse.up();
  await expect(body).toHaveAttribute('data-touch-zone', '');
  await expect(cheek).toHaveAttribute('aria-pressed', 'false');
  await menu.locator('[data-id=pet]').click();
  await menu.locator('[data-id=back]').click();
  await menu.locator('[data-id=perks]').click();
  await menu.locator('[data-id="perk:Coffee"]').click();
  const studio = page.getByRole('dialog', { name: 'Perk preview' });
  await expect(studio).toBeVisible({ timeout: 15_000 });
  await studio.getByText('Show grip').click();
  await expect(studio.getByText('Hide grip')).toBeVisible();
  await studio.getByText('Done').click();
  await expect(studio).toHaveCount(0);
  await expect(menu).toBeHidden();
  expect(errors).toEqual([]);
});
