import { expect,test,type Page } from '@playwright/test';
import { STARTUP_TIMEOUT } from './config.ts';

test.use({actionTimeout:12000});
// Exercise an existing profile at the last deployed schema without a privileged in-game test mode.
async function returning(page:Page){
  const {channel}=await (await page.request.get('./version.json')).json() as {channel:string};
  await page.addInitScript(key=>{
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({
      schemaVersion:5,waterDone:true,settings:{},profile:{name:'Cam',pronouns:'',skin:'#c49971',sleeve:'#69a7c6'}
    }));
  },'tuxedocafe:'+channel+':visit');
  await page.goto('./?tier=low&time=12:00');
  await expect(page.locator('body')).toHaveAttribute('data-ready','true',{timeout:STARTUP_TIMEOUT});
  await page.locator('#start').click();
  await expect(page.locator('#balance')).toHaveText('C$5');
}
test('paid station lessons, real-time bin, Perks and saved balance',async({page,isMobile},info)=>{
  test.slow();
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  const epoch=Date.UTC(2026,11,14,12);
  await page.clock.setFixedTime(epoch);
  await returning(page);
  const wallet=page.locator('#balance'),body=page.locator('body');
  const find=async(kind:string,action:string)=>{
    await page.locator('#find-'+kind).click();
    await expect.poll(async()=>Number((await body.getAttribute('data-look'))?.split(',')[1]),{timeout:20000}).toBeLessThan(-.4);
    const {width,height}=page.viewportSize()!;
    if(isMobile)await page.touchscreen.tap(width/2,height/2);else await page.mouse.click(width/2,height/2);
    await page.locator('#radial-menu').getByRole('button',{name:action,exact:true}).click({timeout:10000});
  };
  await expect(page.locator('#task-copy')).toContainText('kibble');
  await page.locator('#dismiss-guide').click();
  await expect(wallet).toBeVisible();
  await page.locator('#residents').click();await expect(page.locator('.journal strong')).toHaveCount(8);
  await page.locator('.shop .close').click();
  await page.locator('#open-perks').click();await page.locator('[data-perk=feather]').click();
  await expect(page.locator('#purchase')).toBeDisabled();
  await page.locator('.shop .close').click();
  await find('food','Fill');
  await page.screenshot({path:info.outputPath('kibble.png')});
  await page.getByRole('button',{name:'Tilt bag'}).click();
  await expect(wallet).toHaveText('C$7',{timeout:20000});
  await page.locator('#find-litter').click();
  await expect(body).toHaveAttribute('data-look',/^-1\.5\d+,-1\./,{timeout:30000});
  const {width,height}=page.viewportSize()!;
  const center=async()=>{if(isMobile)await page.touchscreen.tap(width/2,height/2);else await page.mouse.click(width/2,height/2);};
  await center();await page.locator('#radial-menu [data-id=clean]').click();
  await page.screenshot({path:info.outputPath('litter.png')});
  for(let i=0;i<3;i++)await page.getByRole('button',{name:'Scoop next clump'}).click();
  await page.getByRole('button',{name:'Tip into bin'}).click();
  await page.getByRole('button',{name:'Rake across'}).click();
  await expect(wallet).toHaveText('C$10',{timeout:15000});
  await page.locator('#find-bin').click();
  await expect(body).toHaveAttribute('data-look',/^0\.\d+,-0\./,{timeout:40000});
  await center();await page.locator('#radial-menu [data-id=empty-trash]').click();
  await expect(wallet).toHaveText('C$10');
  // Each rental below uses the same wallet. Collect three separate real-hour payouts.
  for (const hour of [1,2,3]) {
    await page.clock.setFixedTime(epoch+hour*3600000);
    await expect(page.locator('#find-bin')).toContainText('C$10 · Ready');
    await center();await page.locator('#radial-menu [data-id=empty-trash]').click();
    await expect(wallet).toHaveText('C$'+(10+hour*10));
  }
  await page.reload();await page.locator('#start').click({timeout:STARTUP_TIMEOUT});
  await expect(wallet).toHaveText('C$40');
  await page.locator('#open-perks').click();await page.locator('[data-perk=catnip]').click();
  await page.locator('#purchase').click();
  await expect(wallet).toHaveText('C$40');
  if(isMobile)await page.touchscreen.tap(width*.5,height*.86);else await page.mouse.click(width*.5,height*.86);
  await expect(body).toHaveAttribute('data-activity','catnip');
  await page.locator('#stop-activity').click();await expect(wallet).toHaveText('C$32');
  await page.locator('#open-perks').click();await page.locator('[data-perk=laser]').click();await page.locator('#purchase').click();
  await expect(body).toHaveAttribute('data-activity','laser');
  await page.mouse.move(width*.6,height*.69);
  await page.screenshot({path:info.outputPath('laser.png')});
  await page.locator('#stop-activity').click();await expect(wallet).toHaveText('C$22');
  await page.reload();await page.locator('#start').click({timeout:STARTUP_TIMEOUT});
  await page.locator('#open-perks').click();await page.locator('[data-perk=feather]').click();await page.locator('#purchase').click();
  await expect(body).toHaveAttribute('data-activity','feather');
  await page.screenshot({path:info.outputPath('feather.png')});
  await page.locator('#stop-activity').click();await expect(wallet).toHaveText('C$7');
  expect(errors).toEqual([]);
});
