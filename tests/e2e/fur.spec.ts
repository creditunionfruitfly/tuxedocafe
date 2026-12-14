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

test('Juniper keeps both irises on fallback and the inspection controls can pose a blink', async ({page,isMobile}, info) => {
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'&&/shader|WebGL/i.test(m.text()))errors.push(m.text());});
  await page.route('**/juniper/eye-*.ktx2*',route=>route.abort());
  const fallback = page.waitForResponse(r=>r.url().includes('/juniper/eye.png')&&r.ok());
  await page.goto('./?lookdev=cat&cat=juniper&view=eyes&play=0&tier='+(isMobile?'low':'desktop'));
  await fallback;
  await expect(page.locator('body')).toHaveAttribute('data-ready','true',{timeout:60000});
  const animation=page.getByLabel('Animation',{exact:true});
  await expect(animation.locator('option')).toHaveCount(90);
  await page.screenshot({path:info.outputPath('juniper-fallback.jpg')});
  await animation.selectOption('blink');
  await expect(page.locator('body')).toHaveAttribute('data-clip','blink');
  await page.getByLabel('Detail',{exact:true}).selectOption('turntable');
  await page.getByLabel('Turntable degrees').fill('90');
  await animation.selectOption('cat.loco.walk');
  await page.getByRole('button',{name:'Play',exact:true}).click();
  await expect(page.getByRole('button',{name:'Pause',exact:true})).toBeVisible();
  expect(errors).toEqual([]);
});
