import {test,expect,type Page} from '@playwright/test';
import {freshVisit} from '../../src/save/visit.ts';
import {STARTUP_TIMEOUT} from './config.ts';

async function seed(page:Page,paid=false){
  const {channel}=await (await page.request.get('./version.json')).json();
  const key='tuxedocafe:'+channel+':visit',visit=freshVisit();
  visit.profile={name:'Fern',pronouns:'',skin:'#c78554',sleeve:'#458c80'};
  Object.assign(visit.settings,{leftHanded:true,holdToggle:true,captions:true,reducedMotion:true,effects:0});
  Object.assign(visit.ledger,{cash:8,credited:true,dismissed:true});
  if(paid)visit.ledger.session={kind:'harness',resident:'biscuit',paid:true,discoveries:[]};
  await page.addInitScript(({key,visit})=>{
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(visit));
  },{key,visit});
  return key;
}
test('paid outing resumes at the entrance, returns safely and offers a free preview on a small balance',async({page,isMobile},info)=>{
  test.slow();
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  const key=await seed(page,true),body=page.locator('body');
  await page.goto('./?tier=low&time=18:00');
  for(let pass=0;pass<2;pass++){
    if(pass)await page.reload();
    await page.locator('#start').click({timeout:STARTUP_TIMEOUT});
    await expect(body).toHaveAttribute('data-walk','exploring',{timeout:30000});
    await expect(body).toHaveAttribute('data-walker','biscuit');
    await expect(page.locator('#balance')).toHaveText('C$8');
    await expect(body).toHaveClass(/left-handed/);
    if(isMobile)await page.getByText('Crouch',{exact:true}).tap();else await page.keyboard.press('c');
    await page.getByText('Stand',{exact:true}).waitFor();
    await page.getByText('Reassure',{exact:true}).click();
    await page.getByText('Invite attention').click();
  }
  await page.screenshot({path:info.outputPath('courtyard.jpg')});
  await page.getByText('Head back inside').click();
  await expect(body).toHaveAttribute('data-location','cafe',{timeout:18000});
  expect(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)!).ledger.session,key)).toBeNull();
  await page.locator('#open-perks').click();await page.locator('[data-perk=harness]').click();
  await expect(page.locator('[data-walker]')).toHaveCount(8);
  await expect(page.locator('[data-state=indoor]')).toHaveCount(4);
  await expect(page.locator('#purchase')).toBeDisabled();
  await expect(page.locator('.walk-details')).toContainText('C$12 more');
  await page.locator('#preview').click();
  await expect(page.locator('#perk-studio')).toHaveAttribute('data-perk','harness',{timeout:15000});
  await page.locator('#perk-studio .done').click();
  await expect(page.locator('#balance')).toHaveText('C$8');
  expect(errors).toEqual([]);
});
test('isolated studio handles cancellation, load failure and a successful automatic fitting without touching the visit',async({page,isMobile},info)=>{
  test.slow();
  const key=await seed(page),body=page.locator('body');
  await page.goto('./?lookdev=harness&tier=low&time=12:00');
  const invite=page.locator('#purchase');
  await invite.waitFor({timeout:STARTUP_TIMEOUT});
  await page.locator('[data-walker=pepper]').click();await expect(invite).toBeDisabled();
  await page.locator('[data-walker=juniper]').click();await invite.click();
  await page.locator('#walking').getByText('Cancel').click();
  await expect(page.locator('#balance')).toHaveText('C$100');
  await page.route('**/env_sidewalk.glb*',route=>route.abort(),{times:1});
  await page.locator('#go-walk').click();await invite.click();
  await expect(page.locator('#notice')).toContainText('couldn’t load',{timeout:20000});
  await page.locator('#go-walk').click();
  await page.locator('[data-walker=waffles]').click();
  await invite.evaluate((button:HTMLButtonElement)=>{button.click();button.click();});
  await expect(body).toHaveAttribute('data-walk','fitting',{timeout:30000});
  await page.screenshot({path:info.outputPath('fitting.jpg')});
  await expect(body).toHaveAttribute('data-walk','exploring',{timeout:50000});
  await expect(page.locator('#balance')).toHaveText('C$80');
  const end=page.getByText('Head back inside');
  if(isMobile)await end.tap();else await page.keyboard.press('Escape');
  await expect(body).toHaveAttribute('data-location','cafe',{timeout:18000});
  expect(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)!).ledger.cash,key)).toBe(8);
});
