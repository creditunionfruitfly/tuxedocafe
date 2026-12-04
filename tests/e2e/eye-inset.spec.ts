import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import type { portraits } from './eye-portraits.ts';

test('resident eye sockets preserve POV and geometry', async ({ page, baseURL }, info) => {
  test.skip(info.project.name !== 'desktop' || !baseURL?.startsWith('http://127.0.0.1:4173/'), 'Local lookdev only');
  // Load the same modules and asset manifest without exposing a test hook in the game.
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false, hmr: false } });
  try {
    await server.listen();
    const url = server.resolvedUrls!.local[0]!;
    await page.route(url + 'portrait.html', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
    await page.goto(url + 'portrait.html');
    const { rows, image } = await page.evaluate(async path => {
      const module = await import(path) as { portraits: typeof portraits };
      return module.portraits();
    }, url + 'tests/e2e/eye-portraits.ts');
    const body = Buffer.from(image.split(',')[1]!, 'base64');
    await info.attach('Resident eye placement', { body, contentType: 'image/jpeg' });
    expect(rows).toHaveLength(8);
    for (const { id, error, inset, stats } of rows) {
      expect(error, id).toBeLessThan(1e-7);
      expect(inset[0], id).toBeCloseTo(inset[1]!, 6);
      expect(inset[0], id).toBeGreaterThan(0);
      expect(inset[0], id).toBeLessThanOrEqual(3);
      expect(stats[0], id).toEqual(stats[1]);
      expect(stats[2], id).toEqual(stats[3]);
    }
  } finally {
    await server.close();
  }
});
