/* global document, Image, requestAnimationFrame */
// Run after npm run build. Capture the shipped lookdev entry and its own orbit controls.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import cast from '../../../data/cats.json' with { type: 'json' };

const out = process.argv[2] ?? 'review/m3-fur';
await mkdir(out, { recursive: true });
const server = await preview({ preview: { host: '127.0.0.1', port: 0, strictPort: false, open: false } });
let browser;
try {
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const width = 640, height = 480;
  const angles = [0, 40, 90, 145];
  const rows = [];
  for (const { id, name } of cast.cats) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    const url = new URL(server.resolvedUrls.local[0]);
    url.search = new URLSearchParams({ lookdev: 'cat', cat: id, view: 'face', tier: 'desktop' });
    await page.goto(url.href);
    await page.waitForSelector('body[data-ready="true"]', { timeout: 90000 });
    const frames = [];
    let previous = 0;
    for (const degrees of angles) {
      if (degrees !== previous) {
        await page.mouse.move(width / 2, height / 2);
        await page.mouse.down();
        await page.mouse.move(width / 2 - (degrees - previous) * height / 360, height / 2, { steps: 3 });
        await page.mouse.up();
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      }
      frames.push(await page.locator('#view').screenshot({ type: 'jpeg', quality: 94,
        style: '#lookdev-status, #brand, footer { visibility: hidden; }' }).then(buffer => buffer.toString('base64')));
      previous = degrees;
    }
    if (errors.length) throw new Error(id + ' lookdev: ' + errors.join('\n'));
    rows.push({ name, frames });
    await page.close();
  }
  const sheet = await browser.newPage();
  const jpg = await sheet.evaluate(async ({ rows, angles }) => {
    const w = 320, h = 240, pad = 8, label = 112, heading = 42;
    const canvas = document.createElement('canvas');
    canvas.width = label + (w + pad) * angles.length;
    canvas.height = heading + (h + pad) * rows.length;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#17221e';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = '18px system-ui';
    ctx.fillStyle = '#f4f4eb';
    for (const [i, view] of ['Face', 'Three-quarter', 'Profile', 'Rear three-quarter'].entries()) {
      ctx.fillText(view, label + i * (w + pad), 27);
    }
    for (const [row, { name, frames }] of rows.entries()) {
      const y = heading + row * (h + pad);
      ctx.fillText(name, 12, y + h / 2);
      for (const [col, frame] of frames.entries()) {
        const img = new Image();
        img.src = 'data:image/jpeg;base64,' + frame;
        await img.decode();
        ctx.drawImage(img, label + col * (w + pad), y, w, h);
      }
    }
    return canvas.toDataURL('image/jpeg', .92).split(',')[1];
  }, { rows, angles });
  await writeFile(path.join(out, 'lookdev.jpg'), Buffer.from(jpg, 'base64'));
} finally {
  await browser?.close();
  await server.close();
}
