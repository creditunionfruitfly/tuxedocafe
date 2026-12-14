import { measureWebGL } from './memory.mjs';
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';
import controls from '../../../data/interaction.json' with {type:'json'};

const [base, dir] = process.argv.slice(2);
mkdirSync(dir, { recursive:true });
const browser = await chromium.launch({channel:'chromium',args:['--use-angle=metal','--enable-gpu','--enable-precise-memory-info','--disable-background-timer-throttling']});
const results=[];
try {
 for (const tier of (process.env.TIERS || 'low,phone,mobile-high,desktop,high,ultra').split(',')) {
  const mobile=['low','phone','mobile-high'].includes(tier);
  const width=mobile?844:1280,height=mobile?390:720;
  const page=await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,400));});
  page.setDefaultTimeout(60000);
  await page.addInitScript(measureWebGL);
  await page.addInitScript(()=>performance.setResourceTimingBufferSize(1500));
  await page.goto(base+'?tier='+tier+'&time=19:00');
  await page.waitForSelector('body[data-ready=true]');
  const info=await page.evaluate(()=>{
   const gl=globalThis.document.querySelector('#view').getContext('webgl2');
   return {gpu:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
    initialBytes:performance.getEntriesByType('resource').reduce((n,r)=>n+r.encodedBodySize,performance.getEntriesByType('navigation')[0].encodedBodySize)};
  });
  await page.locator('#start').click();
  await page.locator('#welcome-continue').click();await page.locator('#patron-name').fill('Fern');
  await page.getByRole('button',{name:'Make yourself at home'}).click();
  await page.waitForSelector('body[data-player]');
  async function sample(scene){
   await page.waitForTimeout(750);
   const stats=await page.evaluate(async()=>{
    const frames=[],draws=[],triangles=[],body=globalThis.document.body.dataset;
    let last=performance.now();
    for(let i=0;i<121;i++){
     const t=await new Promise(globalThis.requestAnimationFrame);
     if(i){frames.push(t-last);draws.push(+body.drawCalls);triangles.push(+body.triangles);}
     last=t;
    }
    function series(a){a.sort((a,b)=>a-b);return [a[60],a[113],a[119]].map(n=>Math.round(n*10)/10);}
    return {webGL:globalThis.webGLMemory(),activeTier:body.tier,intervalMs:series(frames),draws:series(draws),triangles:series(triangles),
     frameMs:+body.frameMs,heapMB:Math.round(performance.memory.usedJSHeapSize/1e6),
     streetBytes:performance.getEntriesByType('resource').find(e=>e.name.includes('env_sidewalk.glb'))?.encodedBodySize};
   });
   await page.screenshot({path:dir+'/'+tier+'-'+scene+'.jpg'});
   const entry={tier,scene,...info,...stats,errors};
   results.push(entry);console.log(JSON.stringify(entry));writeFileSync(dir+'/profile.json',JSON.stringify(results,null,2)+'\n');
  }
  await sample('cafe');
  for(let i=0;i<4;i++){
   await page.mouse.move(width*.26,height*.45);await page.mouse.down({button:'right'});
   await page.mouse.move(width*.26+Math.PI/(4*controls.lookMouseRadPerPx),height*.45);
   await page.mouse.up({button:'right'});
  }
  await page.waitForFunction(()=>Math.abs(+globalThis.document.body.dataset.look.split(',')[0])>3.1);
  if(mobile)await page.touchscreen.tap(width/2,height/2);else await page.mouse.click(width/2,height/2);
  await page.getByText('Go outside',{exact:true}).click();
  await page.waitForSelector('body[data-location=downtown]');
  await sample('street');await page.close();
 }
} finally {await browser.close();}
