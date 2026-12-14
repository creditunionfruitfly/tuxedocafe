import { expect, test, type Page } from '@playwright/test';
import { freshVisit } from '../../src/save/visit.ts';
import { STARTUP_TIMEOUT } from './config.ts';

async function visit(page:Page,cash:number,mirror=false){
  const {channel}=await (await page.request.get('./version.json')).json() as {channel:string};
  const save=freshVisit();
  save.profile={name:'Pat',pronouns:'',skin:'#c49971',sleeve:'#69a7c6'};
  Object.assign(save.ledger,{cash,credited:true,dismissed:true});
  Object.assign(save.settings,{leftHanded:mirror,reducedMotion:mirror,effects:0});
  await page.addInitScript(({key,state})=>localStorage.setItem(key,JSON.stringify(state)),{key:'tuxedocafe:'+channel+':visit',state:save});
  await page.goto('./?flags=maven&tier=low&time=12:00');
  await page.locator('#start').click({timeout:STARTUP_TIMEOUT});
  await expect(page.locator('#balance')).toHaveText('C$'+cash);
}

test('Maven’s pie, contextual dialogue and all four purchases use the café wallet',async({page,isMobile},info)=>{
  test.slow();
  page.setDefaultTimeout(15000);
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await visit(page,38,isMobile);
  const body=page.locator('body'),pie=page.locator('#radial-menu[data-target=maven]'),chat=page.locator('.maven-chat'),balance=page.locator('#balance');
  const approach=async()=>{
    await page.locator('#find-maven').click();
    await expect(pie.getByText('Small talk')).toBeVisible({timeout:30000});
  };
  await approach();
  await expect(pie.getByRole('button')).toHaveText(['Small talk','Buy a perk','Leave']);
  await pie.getByText('Leave').click();
  const {width,height}=page.viewportSize()!;
  if(isMobile)await page.touchscreen.tap(width/2,height/2);else await page.mouse.click(width/2,height/2);
  await expect(pie.getByText('Small talk')).toBeVisible();
  if(isMobile)await pie.getByText('Small talk').tap();else await page.keyboard.press('1');
  await expect(chat).toBeVisible();
  await expect(chat.locator('.maven-face')).toHaveAttribute('data-mood',/\w+/);
  const first=await chat.locator('p').innerText();
  await page.screenshot({path:info.outputPath('conversation.png')});
  await chat.getByRole('button').first().click();
  await expect(chat.locator('p')).not.toHaveText(first);
  await page.keyboard.press('Escape');
  await expect(chat).toBeHidden();
  async function order(id:string){
    await approach();
    await pie.getByText('Buy a perk').click();
    await chat.locator('[data-perk='+id+']').click();
    await expect(page.locator('.maven-note')).toBeVisible();
  }
  await order('coffee');await page.locator('.shop .close').click();await expect(balance).toHaveText('C$38');
  for(const [id,left] of [['coffee',33],['catnip',25],['laser',15],['feather',0]] as const){
    await order(id);
    const buy=page.locator('#purchase');
    await expect(buy).toBeEnabled();
    await buy.evaluate((b:HTMLButtonElement)=>{b.click();b.click();});
    if(id==='catnip'){
      await expect(balance).toHaveText('C$33');
      await expect.poll(async()=>Number((await body.getAttribute('data-look'))?.split(',')[1])).toBeLessThan(-.45);
      let attempt=0;
      await expect.poll(async()=>{
        const x=[.5,.56,.44,.6][attempt++%4]!;
        if(isMobile)await page.touchscreen.tap(width*x,height*.75);else await page.mouse.click(width*x,height*.75);
        return body.getAttribute('data-activity');
      },{timeout:10000,intervals:[350]}).toBe(id);
    }
    await expect(body).toHaveAttribute('data-activity',id);
    await expect(balance).toHaveText('C$'+left);
    await page.locator('#stop-activity').click();
    await expect(body).not.toHaveAttribute('data-activity',id);
    if(id==='laser'){
      // The previous activity must end with a physical catch, even on cancellation.
      await expect.poll(async()=>{
        await order('feather');
        const ready=await page.locator('#purchase').isEnabled();
        await page.keyboard.press('Escape');
        return ready;
      },{timeout:60000,intervals:[1500,3000]}).toBe(true);
    }
  }
  await order('coffee');await expect(page.locator('#purchase')).toBeDisabled();
  await expect(page.locator('.maven-note .maven-face')).toHaveAttribute('data-mood','concerned');
  await page.keyboard.press('Escape');await expect(balance).toHaveText('C$0');
  expect(errors).toEqual([]);
});

test('a missing staff model leaves the café and its usual shopping route playable',async({page})=>{
  await page.route('**/maven_lod*.glb*',r=>r.abort());
  await visit(page,10);
  await expect(page.locator('body')).toHaveAttribute('data-maven','unavailable');
  await page.locator('#open-perks').click();
  await page.locator('[data-perk=coffee]').click();
  await expect(page.locator('#purchase')).toBeEnabled();
});

test('the walk plays and pauses in profile on the Low rig',async({page},info)=>{
  await page.goto('./?lookdev=maven&tier=low&view=motions&clip=walk&angle=90&play=0');
  await expect(page.locator('body')).toHaveAttribute('data-maven','walk',{timeout:STARTUP_TIMEOUT});
  const studio=page.locator('#fitting');
  await expect(studio.locator('output')).toContainText('90°');
  const canvas=page.locator('#view');
  await studio.getByRole('button',{name:'Play',exact:true}).click();
  const start=await canvas.screenshot();
  await expect.poll(async()=>(await canvas.screenshot()).equals(start)).toBe(false);
  await studio.getByRole('button',{name:'Pause',exact:true}).click();
  const paused=await canvas.screenshot({path:info.outputPath('walk-profile.png')});
  expect((await canvas.screenshot()).equals(paused)).toBe(true);
});

test('profile and overhead inspection preserve the paused face when the tab changes',async({page,isMobile})=>{
  test.skip(isMobile,'The same studio controls run in both layouts.');
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto('./?lookdev=maven&tier=low&view=face&play=0&mood=cheerful');
  await expect(page.locator('body')).toHaveAttribute('data-ready','true',{timeout:STARTUP_TIMEOUT});
  const studio=page.locator('#fitting');
  await studio.getByRole('button',{name:'Profile',exact:true}).click();
  await expect(studio.locator('output')).toContainText('90°');
  await studio.getByRole('button',{name:'Above',exact:true}).click();
  await expect(studio.locator('output')).toContainText('elevation 55° · 0°');
  await page.keyboard.press('h');
  const shot=()=>page.locator('#view').screenshot();
  const portrait=await shot();
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  expect((await shot()).equals(portrait)).toBe(true);
  await page.keyboard.press('h');
  await studio.getByRole('button',{name:'Spin',exact:true}).click();
  await expect(studio.locator('output')).not.toContainText('· 0°');
  expect(errors).toEqual([]);
});
