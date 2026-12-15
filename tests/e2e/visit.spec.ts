import { expect,test,type Page,type Response,type TestInfo } from '@playwright/test';
import { PerspectiveCamera,Vector3 } from 'three';
import { validateGlbTriangleBudget } from '../../tools/art/gltf.ts';
import { NEAR_CAT_TRIANGLE_CAPS } from '../../tools/art/triangle-budgets.ts';
import { STARTUP_TIMEOUT } from './config.ts';
import controls from '../../data/interaction.json' with { type: 'json' };
test.use({actionTimeout:10_000});
async function enter(page:Page,info?:TestInfo):Promise<void>{
 await page.goto('./?tier=low');await expect(page.locator('body')).toHaveAttribute('data-ready','true',{timeout:STARTUP_TIMEOUT});await page.locator('#start').click();await page.locator('#welcome-continue').click();await page.locator('#patron-name').fill('River');if(info)await page.screenshot({path:info.outputPath('patron-creation.png')});await page.getByRole('button',{name:'Make yourself at home'}).click();await expect(page.locator('body')).toHaveAttribute('data-phase','play');await expect(page.locator('body')).toHaveAttribute('data-player',/\d/);
}
async function screenPoint(page:Page,x:number,y:number,z:number):Promise<{x:number;y:number}>{
 const size=page.viewportSize()!,position=(await page.locator('body').getAttribute('data-player'))!.split(',').map(Number),look=(await page.locator('body').getAttribute('data-look'))!.split(',').map(Number);
 const camera=new PerspectiveCamera(61,size.width/size.height,.04,60);camera.position.set(position[0]!,1.6,position[1]!);camera.rotation.set(look[1]!,look[0]!,0,'YXZ');camera.position.add(new Vector3(0,0,-look[2]!).applyEuler(camera.rotation));camera.updateMatrixWorld();const point=new Vector3(x,y,z).project(camera);return{x:(point.x+1)*size.width/2,y:(1-point.y)*size.height/2};
}
async function lookAt(page:Page,_isMobile:boolean,x:number,y:number,z:number):Promise<void>{
 const position=(await page.locator('body').getAttribute('data-player'))!.split(',').map(Number),look=(await page.locator('body').getAttribute('data-look'))!.split(',').map(Number);
 const yaw=Math.atan2(position[0]!-x,position[1]!-z),pitch=Math.atan2(y-1.6,Math.hypot(position[0]!-x,position[1]!-z));// Touch has no fine aim (one finger turns at a rate, two fingers walk), so every project aims with a right-drag.
 const rate=controls.lookMouseRadPerPx;let dx=-Math.atan2(Math.sin(yaw-look[0]!),Math.cos(yaw-look[0]!))/rate,dy=-(pitch-look[1]!)/rate;
 const size=page.viewportSize()!,start={x:size.width*.65,y:size.height*.45};
 while(Math.abs(dx)>.5||Math.abs(dy)>.5){const mx=Math.max(-160,Math.min(160,dx)),my=Math.max(-100,Math.min(100,dy));
  await page.mouse.move(start.x,start.y);await page.mouse.down({button:'right'});await page.mouse.move(start.x+mx,start.y+my);await page.mouse.up({button:'right'});dx-=mx;dy-=my;
 }
 // The first drag can settle pitch before the final yaw reaches the render stamp.
 await expect.poll(async()=>{
  const [actualYaw,actualPitch]=(await page.locator('body').getAttribute('data-look'))!.split(',').map(Number),angle=actualYaw!-yaw;
  return Math.max(Math.abs(Math.atan2(Math.sin(angle),Math.cos(angle))),Math.abs(actualPitch!-pitch));
 }).toBeLessThan(.01);
}
async function tapPoint(page:Page,isMobile:boolean,x:number,y:number,z:number):Promise<void>{await lookAt(page,isMobile,x,y,z);const point=await screenPoint(page,x,y,z);if(isMobile)await page.touchscreen.tap(point.x,point.y);else await page.mouse.click(point.x,point.y);}
// Press, drag to an offset and keep holding: a radial drag turns for as long as it is held.
async function hold(page:Page,isMobile:boolean,from:{x:number;y:number},to:{x:number;y:number},during:()=>Promise<void>):Promise<void>{
 if(isMobile){const session=await page.context().newCDPSession(page);await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[from]});for(const t of [.5,1])await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:from.x+(to.x-from.x)*t,y:from.y+(to.y-from.y)*t}]});await during();await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await session.detach();}
 else{await page.mouse.move(from.x,from.y);await page.mouse.down();await page.mouse.move(to.x,to.y,{steps:4});await during();await page.mouse.up();}
}
async function walkedTo(page:Page,x:number,z:number):Promise<void>{await expect.poll(async()=>{const p=(await page.locator('body').getAttribute('data-player'))!.split(',').map(Number);return Math.hypot(p[0]!-x,p[1]!-z);},{timeout:30_000}).toBeLessThan(.15);}
async function jump(page:Page,isMobile:boolean,x:number,z:number):Promise<void>{
 await lookAt(page,isMobile,x,0,z);const point=await screenPoint(page,x,0,z);if(isMobile){const session=await page.context().newCDPSession(page);const timestamp=Date.now()/1000-.2;for(const [type,offset] of [['touchStart',0],['touchEnd',.04],['touchStart',.12],['touchEnd',.16]] as const)await session.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[point],timestamp:timestamp+offset});await session.detach();}else await page.mouse.dblclick(point.x,point.y,{delay:60});
 await expect.poll(async()=>{const p=(await page.locator('body').getAttribute('data-player'))!.split(',').map(Number);return Math.hypot(p[0]!-x,p[1]!-z);}).toBeLessThan(.12);
}
test('first visit, accessibility and profile survive a reload',async({page},info)=>{
 await enter(page,info);await page.locator('.top-settings').click();
 await expect(page.getByLabel('Master volume')).toHaveValue('1');
 await page.locator('input[name="leftHanded"]').check();await page.locator('input[name="holdToggle"]').check();await page.locator('input[name="reducedMotion"]').check();await page.locator('#close-settings').click();await expect(page.locator('body')).toHaveClass(/left-handed/);await page.reload();
 await expect(page.locator('body')).toHaveAttribute('data-ready','true',{timeout:STARTUP_TIMEOUT});
 await expect(page.locator('#start')).toHaveText('Continue your visit');await expect(page.locator('#returning')).toContainText('River');await page.locator('#start').click();await page.screenshot({path:info.outputPath('first-visit.png')});
});
test('time slider updates the café in place, persists, and device-clock reset clears a review override',async({page,isMobile},info)=>{
 await page.goto('./?tier=low&time=00:30&weather=clear&flags=cats');
 await expect(page.locator('body')).toHaveAttribute('data-ready','true',{timeout:STARTUP_TIMEOUT});
 await page.locator('.top-settings').click();
 const slider=page.getByRole('slider',{name:'Time of day'});
 await expect(slider).toHaveValue('1110');await expect(page.locator('#time-readout')).toContainText('Manual time');
 await page.getByRole('button',{name:'Use device time'}).click();
 const resetUrl=new URL(page.url());expect(resetUrl.searchParams.get('time')).toBeNull();
 expect(resetUrl.searchParams.get('weather')).toBe('clear');expect(resetUrl.searchParams.get('tier')).toBe('low');expect(resetUrl.searchParams.get('flags')).toBe('cats');
 await expect(page.locator('#time-readout')).toContainText('Device time');
 await slider.focus();await page.keyboard.press('Home');await expect(slider).toHaveAttribute('aria-valuetext',/6:00/);
 await expect(page.locator('body')).toHaveAttribute('data-local-hour','6.000');
 await page.keyboard.press('ArrowRight');await expect(page.locator('body')).toHaveAttribute('data-local-hour','6.017');
 await page.keyboard.press('End');
 await expect(slider).toHaveValue('1439');await expect(slider).toHaveAttribute('aria-valuetext',/5:59/);
 await expect(page.locator('#time-readout')).toContainText('Manual time');
 await expect(page.locator('body')).toHaveAttribute('data-local-hour','5.983');
 if(isMobile){const box=(await slider.boundingBox())!;await page.touchscreen.tap(box.x+box.width*.3,box.y+box.height/2);await expect(slider).not.toHaveValue('1439');await slider.focus();await page.keyboard.press('End');await expect(page.locator('body')).toHaveAttribute('data-local-hour','5.983');}
 await page.screenshot({path:info.outputPath(`time-settings-${isMobile?'phone':'desktop'}.png`)});
 await page.reload();await expect(page.locator('body')).toHaveAttribute('data-ready','true',{timeout:STARTUP_TIMEOUT});
 await expect(page.locator('body')).toHaveAttribute('data-local-hour','5.983');
 await page.locator('.top-settings').click();await expect(slider).toHaveValue('1439');
 await page.getByRole('button',{name:'Use device time'}).click();
 const expected=await page.evaluate(()=>{const now=new Date();return now.getHours()+now.getMinutes()/60;});
 await expect.poll(async()=>Number(await page.locator('body').getAttribute('data-local-hour'))).toBeGreaterThan(expected-.04);
 await expect.poll(async()=>Number(await page.locator('body').getAttribute('data-local-hour'))).toBeLessThan(expected+.04);
 await expect(page.locator('#time-readout')).toContainText('Device time');
 expect(new URL(page.url()).searchParams.get('weather')).toBe('clear');
 await page.reload();await expect(page.locator('body')).toHaveAttribute('data-ready','true',{timeout:STARTUP_TIMEOUT});
 await page.locator('.top-settings').click();await expect(page.locator('#time-readout')).toContainText('Device time');
 await page.locator('#close-settings').click();await page.locator('#start').click();await page.locator('#welcome-continue').click();await page.locator('#patron-name').fill('River');await page.getByRole('button',{name:'Make yourself at home'}).click();
 await expect(page.locator('body')).toHaveAttribute('data-phase','play');await page.locator('.top-settings').click();
 await slider.focus();await page.keyboard.press('Home');await expect(page.locator('body')).toHaveAttribute('data-local-hour','6.000');
 await page.locator('#close-settings').click();await expect(page.locator('body')).toHaveAttribute('data-phase','play');
});
test('walk, proxy hover action and room collision stay playable',async({page,isMobile},info)=>{
 await enter(page);await expect(page.locator('body')).toHaveAttribute('data-player',/\d/);const before=await page.locator('body').getAttribute('data-player');
 if(!isMobile){await page.bringToFront();await page.keyboard.down('w');await expect(page.locator('body')).not.toHaveAttribute('data-player',before!);await page.keyboard.up('w');
  const keyLook=await page.locator('body').getAttribute('data-look');await page.keyboard.down('ArrowLeft');await expect(page.locator('body')).not.toHaveAttribute('data-look',keyLook!);await page.keyboard.up('ArrowLeft');}
 else {await tapPoint(page,isMobile,0,0,.8);await walkedTo(page,0,.8);}
 const lookBefore=await page.locator('body').getAttribute('data-look');
 if(!isMobile){await page.mouse.move(600,300);await page.mouse.down({button:'right'});await page.mouse.move(660,320);await page.mouse.up({button:'right'});await page.mouse.wheel(0,-60);await expect(page.locator('body')).not.toHaveAttribute('data-look',lookBefore!);}
 // A held two-finger drag is a walking stick: dragging up walks forward without turning.
 else{const walkFrom=await page.locator('body').getAttribute('data-player'),cdp=await page.context().newCDPSession(page);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:400,y:200},{x:460,y:200}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:400,y:120},{x:460,y:120}]});await expect(page.locator('body')).not.toHaveAttribute('data-player',walkFrom!);await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();expect(await page.locator('body').getAttribute('data-look')).toBe(lookBefore);}
 await page.screenshot({path:info.outputPath('cafe-play.png')});
 await info.attach('render-metrics',{body:JSON.stringify(await page.locator('body').evaluate(body=>({tier:body.dataset.tier,drawCalls:body.dataset.drawCalls,triangles:body.dataset.triangles,softwareFrameMs:body.dataset.frameMs}))),contentType:'application/json'});
 expect(Number(await page.locator('body').getAttribute('data-draw-calls'))).toBeLessThanOrEqual(80);
});
async function pieAction(page:Page, isMobile:boolean, label:string, info?:TestInfo):Promise<void>{
 const pie=page.locator('#radial-menu[data-target]'), button=pie.getByRole('button',{name:label,exact:true});
 await expect(button).toBeVisible();
 await expect(pie.getByRole('button',{name:'Cancel',exact:true})).toBeVisible();
 await expect(button).toHaveCSS('border-radius','50%');
 await expect(button).toBeInViewport({ratio:1});
 if(info)await page.screenshot({path:info.outputPath('pie-'+label.replace(' ','-')+'.png')});
 if(isMobile)await button.tap();else await button.click();
 await expect(pie).toHaveCount(0);
}
test('water chore requires approaching, carrying to the tap, filling and returning',async({page,isMobile},info)=>{
 test.slow(); // Live phone-landscape runs take ~1.6 min, past the 90 s default (pages run 38954271674).
 await enter(page);await tapPoint(page,isMobile,1.4,.13,-.7);await expect(page.locator('#radial-menu [data-id]')).toBeHidden();await expect(page.locator('#notice')).toContainText('Move closer');await expect(page.locator('body')).toHaveAttribute('data-carry','');
 await jump(page,isMobile,1.4,.5);await tapPoint(page,isMobile,1.4,.13,-.7);await pieAction(page,isMobile,'Pick up',info);await expect(page.locator('body')).toHaveAttribute('data-carry','water-bowl');
 await jump(page,isMobile,2.4,-.5);await tapPoint(page,isMobile,-2.15,1.24,-4.45);await expect(page.locator('#radial-menu [data-id]')).toBeHidden();await expect(page.locator('#water-progress')).toBeHidden();
 await jump(page,isMobile,-1.55,-2.8);await expect(page.locator('body')).toHaveAttribute('data-carry','water-bowl');await tapPoint(page,isMobile,-2.15,1.24,-4.45);await pieAction(page,isMobile,'Fill',info);
 await expect(page.locator('#task-copy')).toContainText('Bring the bowl back',{timeout:15000});await jump(page,isMobile,1.4,.5);await tapPoint(page,isMobile,1.4,0,-.7);await pieAction(page,isMobile,'Place',info);
 await expect(page.locator('#chore-card')).toHaveClass(/complete/);await expect(page.locator('body')).toHaveAttribute('data-carry','');await page.screenshot({path:info.outputPath('water-complete.png')});
});
test('a held radial drag turns to the enclosed entry and looks up, and floor taps walk the room',async({page,isMobile},info)=>{
 test.slow();await enter(page);const look=async(i:number)=>Number((await page.locator('body').getAttribute('data-look'))!.split(',')[i]);const start={x:420,y:200};
 // Turning right from the spawn yaw (0) wraps through ±π: facing the entry wall behind the patron.
 await hold(page,isMobile,start,{x:start.x+100,y:start.y},async()=>{await expect.poll(async()=>{const yaw=await look(0);return Math.abs(Math.atan2(Math.sin(yaw-Math.PI),Math.cos(yaw-Math.PI)));},{intervals:[50],timeout:20_000}).toBeLessThan(.4);});
 await page.screenshot({path:info.outputPath('entry-wall.png')});
 await hold(page,isMobile,start,{x:start.x,y:start.y-100},async()=>{await expect.poll(()=>look(1),{intervals:[50],timeout:20_000}).toBeGreaterThan(.6);});
 // Tap-to-walk reaches the far corner in two taps; the second floor point is about 9.5 m from the eye.
 await tapPoint(page,isMobile,4.4,0,2.5);await walkedTo(page,4.4,2.5);await tapPoint(page,isMobile,-3.5,0,-2.6);await walkedTo(page,-3.5,-2.6);
 await page.screenshot({path:info.outputPath('far-corner.png')});
});
test('portrait pauses behind the landscape guide',async({page})=>{await page.goto('./?tier=low');await page.setViewportSize({width:390,height:844});await expect(page.locator('#rotate')).toBeVisible();await page.setViewportSize({width:844,height:390});await expect(page.locator('#rotate')).toBeHidden();});

test('placed props can be picked up again and carry survives settings without remote drops',async({page,isMobile})=>{
 test.slow();await enter(page);await jump(page,isMobile,1.4,.5);await tapPoint(page,isMobile,1.4,.13,-.7);await pieAction(page,isMobile,'Pick up');await expect(page.locator('body')).toHaveAttribute('data-carry','water-bowl');
 await tapPoint(page,isMobile,2.4,0,-.4);
 if(!isMobile)await page.mouse.move(20,20); // Moving before the pie opens must not move the drop point.
 await pieAction(page,isMobile,'Place');await expect(page.locator('body')).toHaveAttribute('data-carry','');
 await tapPoint(page,isMobile,2.4,.13,-.4);await pieAction(page,isMobile,'Pick up');await expect(page.locator('body')).toHaveAttribute('data-carry','water-bowl');
 await page.locator('.top-settings').click();await page.locator('#close-settings').click();await expect(page.locator('body')).toHaveAttribute('data-carry','water-bowl');
 await tapPoint(page,isMobile,-3.2,0,1.8);await expect(page.locator('#radial-menu [data-id]')).toBeHidden();await walkedTo(page,-3.2,1.8);await expect(page.locator('body')).toHaveAttribute('data-carry','water-bowl');
 await tapPoint(page,isMobile,2.4,0,.4);await walkedTo(page,2.4,.4);await expect(page.locator('body')).toHaveAttribute('data-carry','water-bowl');
 await tapPoint(page,isMobile,2.4,0,-.4);await pieAction(page,isMobile,'Place');await expect(page.locator('body')).toHaveAttribute('data-carry','');
});
test('object pie mirrors for left-handed play and waits for a choice after hover or long press',async({page,isMobile},info)=>{
 test.slow();await enter(page);await page.locator('.top-settings').click();
 await page.locator('input[name="leftHanded"]').check();await page.locator('input[name="holdToggle"]').check();
 await page.locator('#close-settings').click();await jump(page,isMobile,1.4,.5);
 await lookAt(page,isMobile,1.4,.13,-.7);
 const point=await screenPoint(page,1.4,.13,-.7),pie=page.locator('#radial-menu[data-target="water-bowl"]');
 const pickup=pie.getByRole('button',{name:'Pick up'});
 if(isMobile)await hold(page,true,point,point,async()=>{await expect(pickup).toBeVisible();});
 else await page.mouse.move(point.x,point.y);
 await expect(pickup).toBeVisible();
 await expect(page.locator('body')).toHaveAttribute('data-carry','');
 const fill=await pie.getByRole('button',{name:'Fill'}).boundingBox();
 expect(fill!.x+fill!.width).toBeLessThan(point.x);
 if(!isMobile){
  const food=await screenPoint(page,1.9,.13,-.7);
  await page.mouse.move(food.x,food.y);
  await expect(page.locator('#radial-menu')).toHaveAttribute('data-target','food-bowl');
  await page.mouse.move(point.x,point.y);await expect(pickup).toBeVisible();
 }
 await pieAction(page,isMobile,'Cancel',info);
 await expect(page.locator('body')).toHaveAttribute('data-carry','');
 await tapPoint(page,isMobile,1.4,.13,-.7);
 await expect(pickup).toHaveAttribute('aria-keyshortcuts','1');
 await page.keyboard.press('Escape');await expect(pickup).toBeHidden();
 await tapPoint(page,isMobile,1.4,.13,-.7);await expect(pickup).toBeVisible();
 await page.keyboard.press('1');
 await expect(page.locator('body')).toHaveAttribute('data-carry','water-bowl');
 await expect(pickup).toBeHidden();
});
test('lookdev loads the actual 65-bone capsule rig',async({page,isMobile},info)=>{await page.goto(`./?lookdev=cat&tier=${isMobile?'low':'desktop'}`);await expect(page.locator('body')).toHaveAttribute('data-ready','true',{timeout:STARTUP_TIMEOUT});await expect(page.locator('body')).toHaveAttribute('data-bones','65');await expect(page.locator('#lookdev-status')).toContainText('capsule rig diagnostic');await page.screenshot({path:info.outputPath('capsule-lookdev.png')});});
const furAssets = (lod: string) => ['coat-1024.ktx2', 'flow-1024.ktx2', 'strand-256.ktx2', `phase-${lod}.bin`];
test('Juniper lookdev loads the coat and both irises on the master rig', async ({ page, isMobile }, info) => {
 const errors: string[] = [], textures = new Set<string>();
 page.on('console', message => { if (message.type() === 'error' || message.text().includes('compressed textures could not load')) errors.push(message.text()); });
 page.on('pageerror', error => errors.push(error.message));
 page.on('response', response => {
  const path = new URL(response.url()).pathname;
  if (response.ok() && path.includes('/textures/juniper/')) textures.add(path.split('/').at(-1)!);
 });
 await page.goto(`./?lookdev=cat&cat=juniper&view=face&tier=${isMobile ? 'low' : 'desktop'}`);
 await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
 await expect(page.locator('body')).toHaveAttribute('data-bones', '65');
 await expect(page.locator('#lookdev-status')).toContainText('Juniper');
 const size = isMobile ? 1024 : 2048;
 expect(textures).toEqual(new Set([`body-${size}.ktx2`, `normal-${size}.ktx2`, 'eye-left-512.ktx2', 'eye-right-512.ktx2', ...furAssets(isMobile ? 'lod2' : 'lod0')]));
 expect(errors).toEqual([]);
 await page.screenshot({ path: info.outputPath('juniper-face.png') });
});
test('Settings About shows the build and feedback opens a metadata-prefilled draft',async({page})=>{
 await page.goto('./?tier=low');await expect(page.locator('body')).toHaveAttribute('data-ready','true',{timeout:STARTUP_TIMEOUT});await page.locator('.top-settings').click();
 const stamp=await page.locator('#build-stamp').textContent();await expect(page.locator('#about-build')).toContainText(stamp!);await expect(page.locator('#about-flags')).toContainText('Enabled flags:');
 await page.locator('#feedback').evaluate(link=>link.addEventListener('click',event=>event.preventDefault(),{once:true}));await page.locator('#feedback').click();
 const draft=new URL((await page.locator('#feedback').getAttribute('href'))!);expect(draft.searchParams.get('template')).toBe('playtest.yml');expect(draft.searchParams.get('build')).toContain(stamp!.split(' · ')[0]!);expect(draft.searchParams.get('channel')).toBe(stamp!.split(' · ')[1]);expect(draft.searchParams.get('tier')).toBe('low');expect(draft.searchParams.get('browser')).toMatch(/Mozilla/);expect(draft.searchParams.get('device')).toContain('viewport');
});
test('automatic tier boot settles before a patron can begin a draft',async({page,baseURL})=>{
 await page.goto('./');await expect(page.locator('#start')).toBeEnabled({timeout:STARTUP_TIMEOUT});await expect(page.locator('#start')).toHaveAttribute('aria-busy','false');await expect(page.locator('body')).toHaveAttribute('data-ready','true');await expect(page.locator('body')).toHaveAttribute('data-gpu-ready','true');
 expect(page.url()).toBe(new URL('./',baseURL).href);
 await page.locator('#start').click();await page.locator('#welcome-continue').click();await page.locator('#patron-name').fill('Avery');const settledURL=page.url();
 // The benchmark resolves after two seconds; a draft must survive beyond that boundary.
 await page.waitForTimeout(2300);expect(page.url()).toBe(settledURL);await expect(page.locator('body')).toHaveAttribute('data-phase','create');await expect(page.locator('#patron-name')).toHaveValue('Avery');
});

test('Pixel loads the glossy black coat and copper iris on every master LOD', async ({ page, isMobile }, info) => {
 await page.route('**/assets/art/cats/**', route => route.continue());
 const errors: string[] = [], textures = new Set<string>();
 const models: Response[] = [];
 page.on('console', message => {
  if (message.type() === 'error' || message.text().includes('compressed textures could not load')) errors.push(message.text());
 });
 page.on('pageerror', error => errors.push(error.message));
 page.on('response', response => {
  const path = new URL(response.url()).pathname;
  if (response.ok() && path.includes('/textures/pixel/')) textures.add(path.split('/').at(-1)!);
  if (response.ok() && /\/cats\/cat_master_lod\d+\.glb$/.test(path)) models.push(response);
 });
 const tiers = isMobile ? [['mobile-high', 'lod1'], ['phone', 'lod1'], ['low', 'lod2']] as const
   : [['desktop', 'lod0'], ['high', 'lod0']] as const;
 for (const [tier, lod] of tiers) {
  textures.clear();
  models.length = 0;
  await page.goto(`./?lookdev=cat&cat=pixel&view=face&tier=${tier}`);
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
  await expect(page.locator('body')).toHaveAttribute('data-bones', '65');
  await expect(page.locator('#lookdev-status')).toContainText(`Pixel · ${tier}`);
  const model = `cat_master_${lod}.glb`;
  expect(models.map(response => new URL(response.url()).pathname.split('/').at(-1))).toEqual([model]);
  await validateGlbTriangleBudget(await models[0]!.body(), `${tier}: ${model}`, NEAR_CAT_TRIANGLE_CAPS[tier]);
  const size = isMobile ? 1024 : 2048;
  expect(textures).toEqual(new Set([`body-${size}.ktx2`, `normal-${size}.ktx2`, 'eye-512.ktx2', ...furAssets(lod)]));
  expect(errors).toEqual([]);
  await page.screenshot({ path: info.outputPath(`pixel-${tier}-face.png`) });
 }
});

const coatReviews = [
 { cat: 'biscuit', name: 'Biscuit', maps: (size: number) => [`normal-${size}.ktx2`, 'eye-512.ktx2'] },
 { cat: 'clementine', name: 'Clementine', maps: (size: number) => [`normal-${size}.ktx2`, 'eye-512.ktx2'] },
 { cat: 'duchess', name: 'Duchess', maps: (size: number) => [`normal-${size}.ktx2`, 'eye-512.ktx2'] },
 { cat: 'pepper', name: 'Pepper', maps: () => ['eye-512.ktx2'] },
 { cat: 'waffles', name: 'Waffles', maps: (size: number) => [`normal-${size}.ktx2`, 'eye-512.ktx2'] },
];
for (const { cat, name, maps } of coatReviews) {
 test(`${name} loads the coat on every master LOD`, async ({ page, isMobile }, info) => {
  // Disable the HTTP cache so the second tier also records the shared iris request.
  await page.route('**/textures/**', route => route.continue());
  const errors: string[] = [], textures = new Set<string>();
  page.on('console', message => {
   if (message.type() === 'error' || message.text().includes('compressed textures could not load')) errors.push(message.text());
  });
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
   const path = new URL(response.url()).pathname;
   if (response.ok() && path.includes(`/textures/${cat}/`)) textures.add(path.split('/').at(-1)!);
  });
  for (const tier of isMobile ? ['phone', 'low'] : ['desktop']) {
   textures.clear();
   const pose = cat === 'duchess' ? '&pose=walk' : '';
   await page.goto(`./?lookdev=cat&cat=${cat}&tier=${tier}${pose}`);
   await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: STARTUP_TIMEOUT });
   await expect(page.locator('body')).toHaveAttribute('data-bones', '65');
   await expect(page.locator('#lookdev-status')).toContainText(`${name} · ${tier}`);
   const size = tier === 'desktop' ? 2048 : 1024;
   const lod = tier === 'desktop' ? 'lod0' : tier === 'low' ? 'lod2' : 'lod1';
   expect(textures).toEqual(new Set([`body-${size}.ktx2`, ...maps(size), ...furAssets(lod)]));
   expect(errors).toEqual([]);
   await page.screenshot({ path: info.outputPath(`${cat}-${tier}-coat.png`) });
  }
 });
}
