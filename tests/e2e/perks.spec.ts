import { expect, test } from '@playwright/test';
import { STARTUP_TIMEOUT } from './config.ts';

test('five rotating perk rigs preview their grips without a purchase', async({page,isMobile},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto('./?lookdev=perks',{waitUntil:'domcontentloaded'});
  const studio=page.locator('#perk-studio');
  await expect(studio).toBeVisible({timeout:STARTUP_TIMEOUT});
  for(const label of ['Coffee','Catnip','Laser','Feather','Harness']){
    const choice=studio.getByRole('button',{name:label,exact:true});
    if(isMobile)await choice.tap();else await choice.click();
    await expect(studio).toHaveAttribute('data-perk',label.toLowerCase());
    if(label==='Harness')await studio.locator('select').selectOption('kitten');
    await studio.getByText('Show grip').click();
    await expect(studio.locator('.grip')).toHaveAttribute('aria-pressed','true');
    await page.screenshot({path:info.outputPath(label+'.png')});
    await studio.getByText('Hide grip').click();
  }
  await studio.getByText('Pause').click();
  await expect(studio.getByText('Rotate')).toBeVisible();
  expect(errors).toEqual([]);
});
