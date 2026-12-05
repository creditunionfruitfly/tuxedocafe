import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import type { measureFurField } from './fur-field.ts';

test('rendered hairs turn with flow, strengthen with length and reflect the light direction', async ({ page, baseURL }, info) => {
  test.skip(info.project.name !== 'desktop' || !baseURL?.startsWith('http://127.0.0.1:4173/'), 'Local shader controls');
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false, hmr: false } });
  try {
    await server.listen();
    const url = server.resolvedUrls!.local[0]!;
    await page.route(url + 'fur-field.html', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
    await page.goto(url + 'fur-field.html');
    const stats = await page.evaluate(async path => {
      const module = await import(path) as { measureFurField: typeof measureFurField };
      return module.measureFurField();
    }, url + 'tests/e2e/fur-field.ts');
    await info.attach('Shader field measurements', { body: JSON.stringify(stats, null, 2), contentType: 'application/json' });
    expect(stats.glError).toBe(0);
    expect(stats.zero.x + stats.zero.y).toBeLessThan(.02);
    expect(stats.short.x).toBeGreaterThan(stats.zero.x + .1);
    expect(stats.long.x).toBeGreaterThan(stats.short.x * 1.6);
    expect(stats.long.x).toBeGreaterThan(stats.long.y * 4);
    expect(stats.turned.y).toBeGreaterThan(stats.turned.x * 4);
    expect(stats.turnedMesh.y).toBeGreaterThan(stats.turnedMesh.x * 4);
    expect(stats.leather.mean).toBeCloseTo(stats.zero.mean, 2);
    expect(stats.leather.x + stats.leather.y).toBeLessThan(.02);
    expect(stats.sheenAcross.mean).toBeGreaterThan(stats.sheenAlong.mean + 2);
  } finally {
    await server.close();
  }
});
