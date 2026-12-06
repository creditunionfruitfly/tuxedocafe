import { expect, test } from '@playwright/test';
import { STARTUP_TIMEOUT } from './config.ts';

test.use({ timezoneId: 'America/New_York' });
const scenarios = [
  ['06:30', 'clear', 'sun', '0.000'],
  ['12:00', 'clear', 'sun', '0.000'],
  ['12:00', 'overcast', 'sun', '1.000'],
  ['17:30', 'clear', 'sun', '0.000'],
  ['00:00', 'clear', 'moon', '0.000'],
] as const;

test('actual café window previews cover sunrise, noon, clouds, sunset and moonlight', async ({ page, isMobile }, info) => {
  test.skip(isMobile);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  for (const [time, weather, celestial, cover] of scenarios) {
    await page.goto(`./?lookdev=cafe&view=window&tier=low&time=${time}&weather=${weather}`);
    await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
    await expect(page.locator('body')).toHaveAttribute('data-local-hour', (Number(time.slice(0, 2)) + Number(time.slice(3)) / 60).toFixed(3));
    await expect(page.locator('body')).toHaveAttribute('data-cloud-cover', cover);
    await expect(page.locator('body')).toHaveAttribute('data-celestial-light', celestial);
    await page.screenshot({ path: info.outputPath(`window-${time.replace(':', '')}-${weather}.png`) });
  }
  expect(errors).toEqual([]);
});

test('main café clock crosses a local minute and catches up after wake', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await page.clock.setFixedTime(new Date('2026-12-05T11:59:58-05:00'));
  await page.goto('./?tier=low&weather=clear');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
  await expect(page.locator('body')).toHaveAttribute('data-local-hour', '11.999');
  // Timers and animation continue normally; only Date is controlled.
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:02-05:00'));
  await expect(page.locator('body')).toHaveAttribute('data-local-hour', '12.001', { timeout: 5000 });
  await page.clock.setFixedTime(new Date('2026-12-06T00:00:02-05:00'));
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await expect(page.locator('body')).toHaveAttribute('data-local-hour', '0.001');
  await expect(page.locator('body')).toHaveAttribute('data-celestial-light', 'moon');
});

test('Ultra title clock refreshes runtime GI across the noon bucket', async ({ page, isMobile }) => {
  test.skip(isMobile);
  await page.clock.setFixedTime(new Date('2026-12-05T11:59:58-05:00'));
  await page.goto('./?tier=ultra&weather=clear');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
  await expect(page.locator('body')).toHaveAttribute('data-lighting', 'raycast');
  expect(Number(await page.locator('body').getAttribute('data-gi-updates'))).toBe(1);
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:02-05:00'));
  await expect(page.locator('body')).toHaveAttribute('data-local-hour', '12.001', { timeout: 5000 });
  await expect.poll(async () => Number(await page.locator('body').getAttribute('data-gi-updates')), { timeout: STARTUP_TIMEOUT }).toBeGreaterThanOrEqual(2);
  await expect(page.locator('body')).toHaveAttribute('data-gi-state', 'ready');
});
