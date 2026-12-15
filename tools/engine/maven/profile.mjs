import { chromium } from 'playwright';
import { mkdirSync,writeFileSync } from 'node:fs';
import { measureWebGL } from '../luxe/memory.mjs';
const [base,folder,...tiers]=process.argv.slice(2);
mkdirSync(folder,{recursive:true});
const results=[];
const browser=await chromium.launch({channel:'chromium',args:['--use-angle=metal','--enable-gpu','--enable-precise-memory-info','--disable-background-timer-throttling']});
try{
 for(const tier of tiers){
  const mobile=['phone','low','mobile-high'].includes(tier);
  const page=await browser.newPage({viewport:mobile?{width:844,height:390}:{width:1280,height:720},hasTouch:mobile,isMobile:mobile});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.log(e);});
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,250));console.log(errors.at(-1));}});
  await page.addInitScript(measureWebGL);
  await page.addInitScript(()=>performance.setResourceTimingBufferSize(1500));
  page.setDefaultTimeout(30000);
  const sample=async(scene)=>{
    await page.screenshot({path:folder+'/'+tier+'-'+scene+'.jpg',quality:92});
    const row=await page.evaluate(async()=>{
      const data=globalThis.document.body.dataset;
      let draws=0,triangles=0;
      const frames=[],actions=new Set();let last=0;
      for(let i=0;i<121;i++){
        const t=await new Promise(globalThis.requestAnimationFrame);
        if(i)frames.push(t-last);
        last=t;actions.add(data.maven);draws=Math.max(draws,+data.drawCalls);triangles=Math.max(triangles,+data.triangles);
      }
      frames.sort((a,b)=>a-b);
      return {actions:[...actions],draws,triangles,frameMs:Number(data.frameMs)||null,median:frames[60],p95:frames[113],
        heapMB:Math.ceil(performance.memory.usedJSHeapSize/1e6),webGL:globalThis.webGLMemory()};
    });
    const entry={tier,scene,...row,initialBytes,errors};
    console.log(JSON.stringify(entry));results.push(entry);
    writeFileSync(folder+'/profile.json',JSON.stringify(results,null,2)+'\n');
  };
  await page.goto(base+'?tier='+tier+'&time=19:00');
  await page.waitForSelector('body[data-ready=true][data-maven-lod]');
  const initialBytes=await page.evaluate(()=>performance.getEntriesByType('resource').reduce((n,r)=>n+r.encodedBodySize,performance.getEntriesByType('navigation')[0].encodedBodySize));
  await page.locator('#start').click();await page.locator('#welcome-continue').click();await page.locator('#patron-name').fill('Fern');
  await page.getByRole('button',{name:'Make yourself at home'}).click();
  await page.waitForSelector('body[data-player]');
  await page.waitForTimeout(750);
  await sample('cafe');
  await page.locator('#dismiss-guide').click();
  await page.locator('#find-maven').click();
  const pie=page.locator('#radial-menu[data-target=maven]');
  try{
   await pie.getByText('Small talk').waitFor({timeout:14000});
   await page.screenshot({path:folder+'/'+tier+'-menu.jpg'});
   await pie.getByText('Small talk').click();
   await page.locator('.maven-chat').waitFor();await page.waitForTimeout(350);await sample('conversation');
  }catch(e){
   await page.screenshot({path:folder+'/'+tier+'-error.jpg'});
   console.log(await page.locator('body').evaluate(b=>({...b.dataset})));throw e;
  }
  if(!process.env.SHORT)for(const [scene,seconds] of [['cuddle',3.94],['chores',13.1],['aisle',6]]){
    await page.goto(base+'?tier='+tier+'&lookdev=maven&clean=1&view='+scene+'&time=19:00');
    await page.waitForFunction(t=>Number(globalThis.document.querySelector('#fitting output')?.textContent.split(' · ')[2]?.split(' ')[0])>=t,seconds);
    await sample(scene);
  }
  await page.close();
 }
}finally{await browser.close();}
