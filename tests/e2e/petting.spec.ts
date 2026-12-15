import { expect, test } from '@playwright/test';
import { PerspectiveCamera, Vector3 } from 'three';
import { STARTUP_TIMEOUT } from './config.ts';

test('the menu brings a distant willing resident within reach for held and mirrored touch', async ({ page, isMobile }, info) => {
  // Freeze through profile setup so Mochi can decide before starting her first encounter.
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
  await page.goto('./?tier=' + (isMobile ? 'low' : 'desktop'));
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
  await page.locator('#start').click(); await page.locator('#welcome-continue').click();await page.locator('#patron-name').fill('River');
  await page.getByRole('button', { name: 'Make yourself at home' }).click();
  if (isMobile) {
    await page.locator('.top-settings').tap();
    await page.locator('[name=leftHanded]').check();
    await page.locator('[name=holdToggle]').check();
    await page.locator('#close-settings').tap();
  }
  // Mochi starts 3.75 m from the patron, well beyond the 1.65 m object reach.
  const { width, height } = page.viewportSize()!;
  const camera = new PerspectiveCamera(61, width / height, .04, 60);
  camera.position.set(0, 1.6, 2.2); camera.rotation.x = -.08; camera.updateMatrixWorld();
  const p = new Vector3(.6, .18, -1.5).project(camera);
  const tap = isMobile ? page.touchscreen.tap.bind(page.touchscreen) : page.mouse.click.bind(page.mouse);
  await tap((p.x + 1) * width / 2, (1 - p.y) * height / 2);
  const menu = page.locator('#radial-menu');
  await expect(menu).toHaveAttribute('aria-label', 'Mochi');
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
  await expect(body).toHaveAttribute('data-player', '0.00,2.20');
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
  await page.locator('#preview').click();
  const studio = page.getByRole('dialog', { name: 'Perk preview' });
  await expect(studio).toBeVisible({ timeout: 15_000 });
  await studio.getByText('Show grip').click();
  await expect(studio.getByText('Hide grip')).toBeVisible();
  await studio.getByText('Done').click();
  await expect(studio).toHaveCount(0);
  await expect(menu).toBeHidden();
  expect(errors).toEqual([]);
});
