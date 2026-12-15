import { expect, test } from '@playwright/test';
import { STARTUP_TIMEOUT } from './config.ts';

test('audition all take buttons, decode real Opus and move the emitter', async ({ page, isMobile }, info) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('./?listen=cat&tier=' + (isMobile ? 'low' : 'desktop'));
  await expect(page.locator('[data-take]')).toHaveCount(63);
  await expect(page.locator('.catalog article')).toHaveCount(31);
  await page.getByRole('button', { name: 'Play all' }).click();
  await expect(page.getByRole('status')).toContainText('1/63 · Soft purring');
  await expect(page.locator('#codec')).toHaveText('Opus');
  await page.getByRole('radio', { name: 'Left' }).check();
  await page.getByRole('radio', { name: 'Far' }).check();
  await expect(page.getByRole('radio', { name: 'Far' })).toBeChecked();
  await page.screenshot({ path: info.outputPath('cat-listen.png') });
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Stopped');
  await page.getByRole('button', { name: 'Play Duchess meows, take 2' }).click();
  await expect(page.getByRole('status')).toContainText('Duchess meows · Take 2');
  await expect(page.getByRole('status')).toHaveText('Ready to listen');
  expect(errors).toEqual([]);
});

test('first visit starts positional resident audio only after a gesture', async ({ page, isMobile }) => {
  const requests: string[] = [];
  page.on('request', request => {
    if (request.url().includes('audio/sfx/cat/')) requests.push(request.url());
  });
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer?.numberOfChannels === 1 && this.context.state === 'running') {
        document.documentElement.dataset.residentAudio = 'playing';
      }
      start.apply(this, args);
    };
    const createPanner = AudioContext.prototype.createPanner;
    AudioContext.prototype.createPanner = function () {
      const node = createPanner.call(this);
      const observe = () => {
        if (Math.hypot(node.positionX.value, node.positionY.value, node.positionZ.value) > 0) {
          document.documentElement.dataset.panning = node.panningModel;
        } else requestAnimationFrame(observe);
      };
      requestAnimationFrame(observe);
      return node;
    };
  });
  await page.goto('./?flags=cats&tier=' + (isMobile ? 'low' : 'desktop'));
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
  expect(requests).toEqual([]);
  await page.locator('#start').click();
  await page.locator('#welcome-continue').click();await page.locator('#patron-name').fill('River');
  await page.getByRole('button', { name: 'Make yourself at home' }).click();
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-resident-audio', 'playing', { timeout: 30000 });
  await expect(html).toHaveAttribute('data-panning', isMobile ? 'equalpower' : 'HRTF');
  expect(requests.length).toBeGreaterThan(1);
});
