import { expect,test } from '@playwright/test';
import { STARTUP_TIMEOUT } from './config.ts';

test('one coffee purchase and a free reading session use the continuous seated camera',async({page,isMobile},info)=>{
  // On software WebGL the fixed-step cap may stretch the first lift beyond 30 wall seconds.
  test.slow();
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',m=>{if(m.type()==='error'&&/WebGL|shader/i.test(m.text()))errors.push(m.text());});
  const choose=async(selector:string)=>isMobile?page.locator(selector).tap():page.locator(selector).click();
  const body=page.locator('body'),cash=page.locator('#balance');
  await page.goto('./?tier=phone&flags=tranquility&time=13:00');
  await expect(body).toHaveAttribute('data-ready','true',{timeout:STARTUP_TIMEOUT});
  await choose('#start');await choose('#welcome-continue');await page.locator('#patron-name').fill('Maple');
  await page.getByRole('button',{name:'Make yourself at home'}).click();
  await choose('#dismiss-guide');await expect(cash).toHaveText('C$5');
  for(const activity of ['coffee','reading']){
    await choose('#open-perks');
    if(activity==='coffee'){
      await choose('[data-perk=coffee]');
      await expect(page.locator('.receipt')).toContainText('C$0 left');
      await expect(cash).toHaveText('C$5');
      await choose('#purchase');
    }else await choose('#read');
    await expect(page.locator('dialog.shop')).toBeHidden();
    await expect(body).toHaveAttribute('data-activity',activity);
    await expect(page.locator('#stop-activity')).toHaveText('Stand');
    await expect(body).toHaveAttribute('data-seat-phase',activity==='coffee'?'lifted':'reading',{timeout:60_000});
    await expect(body).toHaveAttribute('data-optics','seated');
    const metrics=await body.evaluate(({dataset:d})=>({draws:Number(d.drawCalls),triangles:Number(d.triangles),softwareFrameMs:d.frameMs}));
    await info.attach(activity+'-metrics',{body:JSON.stringify(metrics),contentType:'application/json'});
    expect(metrics.draws).toBeGreaterThan(0);expect(metrics.draws).toBeLessThanOrEqual(80);
    expect(metrics.triangles).toBeLessThanOrEqual(900000);
    await page.screenshot({path:info.outputPath(activity+'.png')});
    await choose('#stop-activity');
    await expect(body).toHaveAttribute('data-optics','off');
    await expect(page.locator('#cat-eyelids')).toBeHidden();
    await expect(cash).toBeVisible();await expect(cash).toHaveText('C$0');
  }
  expect(errors).toEqual([]);
});
