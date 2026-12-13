import { expect, test, type Page } from '@playwright/test';
import { STARTUP_TIMEOUT } from './config.ts';
import controls from '../../data/interaction.json' with { type: 'json' };

async function faceDoor(page:Page, touch:boolean) {
  const {width,height}=page.viewportSize()!;
  for(let i=0;i<4;i++){
    await page.mouse.move(width*.26,height*.45); await page.mouse.down({button:'right'});
    await page.mouse.move(width*.26+Math.PI/(4*controls.lookMouseRadPerPx),height*.45);
    await page.mouse.up({button:'right'});
  }
  await expect.poll(async()=>Math.abs(Number((await page.locator('body').getAttribute('data-look'))?.split(',')[0]))).toBeGreaterThan(3.1);
  if(touch)await page.touchscreen.tap(width/2,height/2);else await page.mouse.click(width/2,height/2);
}
test('courtyard streams on demand, recovers from a failed load and returns through the door',async({page,isMobile},info)=>{
  test.setTimeout(150000);
  let loads=0;
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error' && /WebGL|shader/i.test(m.text()))errors.push(m.text());});
  await page.route('**/env_sidewalk.glb*',route=>++loads===1?route.abort():route.continue());
  await page.goto('./?flags=lifebreather&tier=low&time=15:00');
  const body=page.locator('body'),door=page.locator('#radial-menu[data-target=door]');
  await expect(body).toHaveAttribute('data-ready','true',{timeout:STARTUP_TIMEOUT});
  await page.locator('#start').click();
  await page.locator('#patron-name').fill('Fern');
  await page.getByRole('button',{name:'Make yourself at home'}).click();
  await expect(body).toHaveAttribute('data-player',/2.20/);
  expect(loads).toBe(0);
  const cast=await body.getAttribute('data-cats');
  expect(cast?.split(',')).toHaveLength(8);
  await faceDoor(page,isMobile);
  await door.getByText('Cancel').click();
  expect(loads).toBe(0);
  const {width,height}=page.viewportSize()!;
  const tap=()=>isMobile?page.touchscreen.tap(width/2,height/2):page.mouse.click(width/2,height/2);
  await tap();await door.getByText('Go outside').click();
  await expect(page.locator('#notice')).toContainText('couldn’t load',{timeout:15000});
  for(let i=0;i<2;i++){
    if(i)await faceDoor(page,isMobile);else await tap();
    await door.getByText('Go outside').click();
    await expect(body).toHaveAttribute('data-location','downtown',{timeout:25000});
    await expect(body).toHaveAttribute('data-player',/1.36/);
    await expect(body).toHaveAttribute('data-local-hour','15.000');
    const x=await body.getAttribute('data-traffic');
    await expect.poll(()=>body.getAttribute('data-traffic')).not.toBe(x);
    if(!i)await page.screenshot({path:info.outputPath('courtyard.png')});
    await faceDoor(page,isMobile);
    await door.getByText('Go inside').click();
    await expect(body).toHaveAttribute('data-location','cafe');
    await expect(body).toHaveAttribute('data-player',/2.20/);
    await expect(body).toHaveAttribute('data-cats',cast!);
  }
  expect(errors).toEqual([]);
});
