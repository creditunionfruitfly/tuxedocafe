import { expect, test } from '@playwright/test';
import { STARTUP_TIMEOUT } from './config.ts';

test('resolves tier AA and enables scene optics on Mobile High and desktop tiers', async ({ page, isMobile }, testInfo) => {
  const problems: string[] = [];
  page.on('console', msg => {
    if (msg.type() === 'error' || /WebGL: INVALID|Framebuffer is incomplete/i.test(msg.text())) problems.push(msg.text());
  });
  page.on('pageerror', error => problems.push(String(error)));
  const tiers = isMobile ? [['mobile-high', 2, true], ['phone', 2, false], ['low', 1, false]] as const
    : [['desktop', 8, true], ['high', 8, true]] as const;
  for (const [tier, requested, optics] of tiers) {
    await page.goto(`./?lookdev=cafe&tier=${tier}`);
    const body = page.locator('body');
    await expect(body).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
    await expect(body).toHaveAttribute('data-tier', tier);
    await expect(body).toHaveAttribute('data-aa-requested', String(requested));
    await expect(body).toHaveAttribute('data-optics', optics ? 'depth-and-highlight' : 'off');
    const native = Number(await body.getAttribute('data-aa-native'));
    expect(native).toBeLessThanOrEqual(requested);
    const mode = requested === 1 ? 'single-sample' : native === requested ? 'native' : 'supersample';
    await expect(body).toHaveAttribute('data-aa-resolve', mode);
    expect(Number(await body.getAttribute('data-aa-density'))).toBeGreaterThanOrEqual(requested);
    if (isMobile) expect(Number(await body.getAttribute('data-draw-calls'))).toBeLessThanOrEqual(80);
    await page.screenshot({ path: testInfo.outputPath(`cafe-${tier}.png`) });
  }
  expect(problems).toEqual([]);
});

test('Mobile High is available in Settings and persists across visits', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Mobile quality settings');
  const body = page.locator('body');
  const quality = page.getByLabel('Visual quality');
  await page.goto('./?tier=phone');
  await expect(body).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
  const mediumBuffer = await body.getAttribute('data-scene-buffer');
  expect(mediumBuffer).toMatch(/^\d+x\d+$/);

  await page.locator('.top-settings').click();
  await quality.selectOption({ label: 'Mobile high' });
  await expect(page).toHaveURL(/tier=mobile-high/);
  await expect(body).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
  await expect(body).toHaveAttribute('data-optics', 'depth-and-highlight');
  await expect(body).toHaveAttribute('data-scene-buffer', mediumBuffer!);

  await page.goto('./');
  await expect(body).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
  await expect(body).toHaveAttribute('data-tier', 'mobile-high');
  await page.locator('.top-settings').click();
  await expect(quality).toHaveValue('mobile-high');
  await quality.selectOption({ label: 'Mobile medium' });
  await expect(page).toHaveURL(/tier=phone/);
  await expect(body).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
  await expect(body).toHaveAttribute('data-optics', 'off');
});

test('Low starts and resizes with matching scene and output buffers', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Low landscape viewport on a phone');
  await page.goto('./?tier=low');
  const body = page.locator('body'), canvas = page.locator('canvas#view');
  await expect(body).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });

  const checkBuffers = async (): Promise<void> => {
    await expect(body).toHaveAttribute('data-aa-requested', '1');
    await expect(body).toHaveAttribute('data-aa-native', '0');
    await expect(body).toHaveAttribute('data-aa-resolve', 'single-sample');
    const [width, height] = await canvas.evaluate(view => {
      const ratio = Math.min(devicePixelRatio, 1.5) * .85;
      return [Math.floor(view.clientWidth * ratio), Math.floor(view.clientHeight * ratio)];
    });
    await expect(canvas).toHaveAttribute('width', String(width));
    await expect(canvas).toHaveAttribute('height', String(height));
    await expect(body).toHaveAttribute('data-scene-buffer', `${width}x${height}`);
  };

  await checkBuffers();
  await page.setViewportSize({ width: 844, height: 390 });
  await checkBuffers();
});
