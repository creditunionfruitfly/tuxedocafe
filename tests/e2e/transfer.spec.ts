import {expect,test} from '@playwright/test';
import {STARTUP_TIMEOUT} from './config.ts';

test('illustrated welcome retains naming choices and supports keyboard, touch and missing art',async({page,isMobile},info)=>{
  test.slow();
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('./?tier='+(isMobile?'low':'desktop'));
  await page.locator('#start').click({timeout:STARTUP_TIMEOUT});
  const next = page.getByRole('button',{name:'Continue',exact:true});
  await expect(next).toBeFocused();
  await expect(page.locator('#illustrated-welcome img')).toBeVisible();
  await page.screenshot({path:info.outputPath('welcome.png')});
  if(isMobile)await next.tap();else await page.keyboard.press('Enter');
  const name = page.locator('#patron-name');
  await name.fill('Ari');
  await page.locator('#pronouns').selectOption('name only');
  if(isMobile)await page.locator('#creator-back').tap();else await page.goBack();
  await next.click();
  await expect(name).toHaveValue('Ari');
  await expect(page.locator('#pronouns')).toHaveValue('name only');
  if (isMobile) {
    await page.route('**/welcome.webp*',route=>route.abort());
    await page.reload();
    await page.locator('#start').click({timeout:STARTUP_TIMEOUT});
    await expect(page.locator('#welcome-fallback')).toBeVisible();
    await next.tap();
    await expect(name).toBeVisible();
  }
});

test('portable visits require confirmation, survive reload and offer recovery',async({page})=>{
  test.slow();
  await page.goto('./?tier=low');
  await page.locator('#start').click({timeout:STARTUP_TIMEOUT});
  await page.locator('#welcome-continue').click();
  await page.locator('#patron-name').fill('Ari');
  await page.locator('#patron-form .primary').click();
  await page.locator('.top-settings').click();
  await page.locator('#export-visit').click();
  const area = page.getByLabel('Visit JSON');
  const old = await area.inputValue();
  expect(old).not.toContain('__tuxStorageRevision');
  const incoming = JSON.parse(old);
  incoming.visit.profile.name = 'June';
  incoming.visit.ledger.cash = 36;
  await page.locator('#import-visit').click();
  await area.fill('{');
  await page.locator('#preview-visit').click();
  const replace = page.locator('#replace-visit');
  await expect(replace).toBeHidden();
  await page.getByLabel('Visit file').setInputFiles({name:'visit.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(incoming))});
  await expect(page.locator('#transfer [role=status]')).toContainText('June · C$36');
  await area.fill(old);
  await expect(replace).toBeHidden();
  await area.fill(JSON.stringify(incoming));
  await page.locator('#preview-visit').click();
  await replace.click();
  await expect(page.locator('#returning')).toContainText('June',{timeout:STARTUP_TIMEOUT});
  await page.locator('#start').click({timeout:STARTUP_TIMEOUT});
  await expect(page.locator('#balance')).toHaveText('C$36');
  await page.locator('.top-settings').click();
  await page.locator('#import-visit').click();
  await page.locator('#recover-visit').click();
  await expect(page.locator('#transfer [role=status]')).toContainText('Ari · C$5');
  await replace.click();
  await expect(page.locator('#returning')).toContainText('Ari',{timeout:STARTUP_TIMEOUT});
});
