import { expect, test, type Page } from '@playwright/test';
import { PerspectiveCamera, Vector3 } from 'three';
import { STARTUP_TIMEOUT } from './config.ts';

// On the social replay Mochi yields to Pepper before choosing a spot for her nap.
function mochiPoint(page: Page, afterYield = false): { x: number; y: number } {
  const { width, height } = page.viewportSize()!, camera = new PerspectiveCamera(61, width / height, .04, 60);
  camera.position.set(0, 1.6, 2.2); camera.rotation.x = -.08; camera.updateMatrixWorld();
  const spot = afterYield ? new Vector3(1.071, .18, -1.409) : new Vector3(.6, .18, -1.5);
  const point = spot.project(camera);
  return { x: (point.x + 1) * width / 2, y: (1 - point.y) * height / 2 };
}

test('watch a resident from their menu, stay parked, and leave even when they fall asleep', async ({ page, isMobile }, info) => {
  test.slow();
  // Hold simulation time through setup and the first cat-view screenshot. Keep
  // real animation callbacks running so software WebGL can finish its handoff.
  // Otherwise Mochi can finish settling to sleep while Playwright is clicking.
  await page.addInitScript(() => {
    const requestFrame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => requestFrame(() => callback(Number(document.documentElement.dataset.catClock ?? 1000)));
  });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(`./?tier=${isMobile ? 'low' : 'desktop'}&flags=cats`);
  const body = page.locator('body'), center = page.locator('#radial-menu .radial-center'), lids = page.locator('#cat-eyelids');
  const exit = page.getByRole('button', { name: 'Exit cat mode' }), status = page.locator('#cat-view-status');
  await expect(body).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
  await page.locator('#start').click(); await page.locator('#welcome-continue').click();await page.locator('#patron-name').fill('River');
  await page.getByRole('button', { name: 'Make yourself at home' }).click();
  // One fixed-step batch initializes the patron state without advancing the nap.
  await page.evaluate(() => { document.documentElement.dataset.catClock = '1100'; });
  await expect(body).toHaveAttribute('data-player', '0.00,2.20');
  const patronDraws = Number(await body.getAttribute('data-draw-calls'));
  const beforeLook = (await body.getAttribute('data-look'))!;
  let point = mochiPoint(page);
  const selectCat = async (): Promise<void> => {
    if (isMobile) await page.touchscreen.tap(point.x, point.y); else await page.mouse.click(point.x, point.y);
    await expect(center).toHaveAccessibleName('See through Mochi’s eyes');
    if (isMobile) await center.tap(); else await center.click();
  };
  await selectCat();
  await expect(body).toHaveAttribute('data-cat-view', 'mochi'); await expect(page.locator('#radial-menu')).toBeHidden();
  await expect(lids).toBeVisible(); await expect(exit).toBeFocused();
  const closure = (): Promise<number> => lids.evaluate(node => Number(node.style.getPropertyValue('--closed')));
  await expect(body).toHaveAttribute('data-cat-view-ready', 'true', { timeout: 20_000 });
  await expect.poll(closure).toBe(0);
  const viewDraws = Number(await body.getAttribute('data-draw-calls'));
  await page.screenshot({ path: info.outputPath('cat-view-open.png') });
  await page.keyboard.down('w'); await page.keyboard.press('ArrowRight'); await page.mouse.wheel(0, -200);
  // Drive the same bounded fixed-step batches on a GPU and software WebGL.
  // Stop on the actual intermediate frame, then continue the resident's nap.
  const advance = (untilClosed: boolean) => lids.evaluate(async (node, full) => {
    const clock = document.documentElement.dataset;
    for (let tick = 0; tick < 25 * 30; tick += 5) {
      clock.catClock = String(Number(clock.catClock) + 5 * 1000 / 30);
      await new Promise(requestAnimationFrame);
      const value = Number(node.style.getPropertyValue('--closed'));
      if (full ? value === 1 : value > .2 && value < .8) return true;
    }
    return false;
  }, untilClosed);
  expect(await advance(false)).toBe(true);
  await page.keyboard.up('w');
  await page.screenshot({ path: info.outputPath('cat-view-mid-blink.png') });
  expect(await advance(true)).toBe(true);
  await expect(status).toHaveText('Mochi is asleep', { timeout: 25_000 });
  await expect.poll(closure).toBeCloseTo(1);
  await page.screenshot({ path: info.outputPath('cat-view-asleep.png') });
  // The alternate view adds no pass and must stay within the patron draw count.
  expect(viewDraws).toBeLessThanOrEqual(isMobile ? 80 : patronDraws);
  await info.attach('cat-view-render-metrics', { contentType: 'application/json', body: JSON.stringify({ patronDraws, viewDraws, softwareFrameMs: await body.getAttribute('data-frame-ms') }) });
  if (isMobile) await exit.tap(); else await exit.click();
  await expect(lids).toBeHidden(); await expect(body).toHaveAttribute('data-player', '0.00,2.20'); await expect(body).toHaveAttribute('data-look', beforeLook);

  const closeSettings = async (): Promise<void> => {
    const dialog = page.locator('#settings-dialog');
    await dialog.evaluate(node => {
      delete node.dataset.closed;
      node.addEventListener('close', () => { node.dataset.closed = 'true'; }, { once: true });
    });
    await page.locator('#close-settings').click();
    await expect(dialog).toHaveAttribute('data-closed', 'true');
  };
  await page.locator('.top-settings').click(); await page.getByLabel('Reduced motion').check(); await closeSettings();
  point = mochiPoint(page, (await body.getAttribute('data-flags'))?.split(',').includes('lifebreather'));
  if (isMobile) await selectCat(); else await page.mouse.click(point.x, point.y, { button: 'right' });
  await expect(body).toHaveAttribute('data-cat-view', 'mochi');
  expect(await lids.evaluate(node => getComputedStyle(node, '::before').transform)).toBe('none');
  await expect.poll(closure).toBeCloseTo(1);
  if (isMobile) {
    await page.evaluate(async () => { screen.orientation.unlock?.(); if (document.fullscreenElement) await document.exitFullscreen(); });
    const size = page.viewportSize()!; await page.setViewportSize({ width: size.height, height: size.width });
    await expect(page.locator('#rotate')).toBeVisible(); await exit.tap(); await page.setViewportSize(size);
  } else await page.keyboard.press('Escape');
  await expect(exit).toBeHidden(); await expect(body).toHaveAttribute('data-look', beforeLook);

  await page.locator('.top-settings').click(); await page.getByLabel('Enable cat mode').uncheck(); await closeSettings();
  if (isMobile) await page.touchscreen.tap(point.x, point.y); else await page.mouse.click(point.x, point.y, { button: 'right' });
  await expect(center).toBeHidden(); await expect(exit).toBeHidden(); expect(errors).toEqual([]);
});
