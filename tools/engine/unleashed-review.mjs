import {chromium} from 'playwright';
import {mkdirSync,writeFileSync} from 'node:fs';
import {measureWebGL} from './luxe/memory.mjs';
const [base,folder,...cases]=process.argv.slice(2);
mkdirSync(folder,{recursive:true});
const rows=[];
const browser=await chromium.launch({channel:'chromium',args:['--use-angle=metal','--enable-gpu','--enable-precise-memory-info']});
try{
 for(const item of cases){
  const [tier,cat='mochi',view='outing',hour='12',angle='player']=item.split(',');
  const phone=['phone','mobile-high','low'].includes(tier);
  const page=await browser.newPage({viewport:phone?{width:844,height:390}:{width:1280,height:720},isMobile:phone,hasTouch:phone});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e);});
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,500));console.warn(errors.at(-1));}});
  await page.addInitScript(measureWebGL);
  await page.addInitScript(()=>{
    performance.setResourceTimingBufferSize(2000);
    const gl=globalThis.WebGL2RenderingContext.prototype,original=gl.fenceSync;
    globalThis.drawTimes=[];
    gl.fenceSync=function(...args){globalThis.drawTimes.push(performance.now());return original.apply(this,args);};
    const ready=new globalThis.MutationObserver(()=>{
      if(globalThis.document.body?.dataset.ready!=='true')return;
      ready.disconnect();
      globalThis.playable=performance.getEntriesByType('resource').reduce((n,r)=>n+r.encodedBodySize,performance.getEntriesByType('navigation')[0].encodedBodySize);
    });
    ready.observe(globalThis.document,{attributes:true,attributeFilter:['data-ready'],subtree:true});
  });
  const capture=async id=>page.screenshot({path:folder+'/'+item.replaceAll(',','-')+'-'+id+'.jpg',quality:93});
  const wait=async value=>page.waitForSelector('body[data-walk='+value+']',{timeout:30000});
  const sample=async id=>{
    const result=await page.evaluate(async()=>{
      const b=globalThis.document.body.dataset;
      globalThis.drawTimes.length=0;
      const frames=[];let draws=0,triangles=0,last=0,phase=b.walk;
      const mobile=b.tier==='low';
      for(let i=0;i<(mobile?29:56);i++){
        const t=await new Promise(globalThis.requestAnimationFrame);
        if(b.walk!==phase)break;
        if(i)frames.push(t-last);last=t;
        draws=Math.max(draws,+b.drawCalls);triangles=Math.max(triangles,+b.triangles);
      }
      frames.sort((a,b)=>a-b);
      const assets=performance.getEntriesByType('resource');
      const outside=assets.filter(e=>/env_sidewalk|perks\.glb|linden_walk|harness-|downtown-|street-/.test(e.name));
      const times=globalThis.drawTimes;
      const submitted=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b);
      return {draws,triangles,playableBytes:globalThis.playable,submittedMedian:submitted[submitted.length>>1],submittedP95:submitted[Math.floor(submitted.length*.95)],frames:frames.length,median:frames[frames.length>>1],p95:frames[Math.floor(.95*frames.length)],
        frameMs:Number(b.frameMs)||null,heapMB:Math.ceil(performance.memory.usedJSHeapSize/1e6),webGL:globalThis.webGLMemory(),
        outdoorBytes:outside.reduce((n,e)=>n+e.encodedBodySize,0)};
    });
    const row={tier,cat,id,...result,errors};
    rows.push(row);console.log(JSON.stringify(row));writeFileSync(folder+'/profile.json',JSON.stringify(rows,null,2)+'\n');
  };
  try{
    await page.goto(base+'?lookdev=harness&tier='+tier+'&view='+view+'&time='+hour+':00&angle='+angle+(cat==='choose'?'':'&cat='+cat));
    if(cat==='choose'){
      await page.locator('.walk-shop').waitFor();await capture('chooser');
      await page.locator('#purchase').click();
    }
    await wait('fitting');await page.waitForTimeout(450);await capture('vest');
    await sample('fitting');
    await page.waitForSelector('body[data-gear=clip]');await page.waitForTimeout(530);await capture('clip');
    if(view==='fitting')await page.getByText('Resume',{exact:true}).click();
    await wait('exploring');await page.waitForTimeout(900);await capture('first-steps');
    await page.waitForTimeout(1100);await sample('walk');
    await page.keyboard.press('c');await page.waitForTimeout(700);await capture('close');await sample('close');
    await page.keyboard.press('r');await page.keyboard.press('i');await page.waitForTimeout(1400);await capture('interaction');
    await page.keyboard.press('Escape');await wait('returning');await sample('return');await capture('return');
    await page.waitForSelector('body[data-location=cafe]:not([data-walk])');await capture('home');
  }catch(e){await capture('error');console.log(await page.locator('body').evaluate(el=>({...el.dataset})));throw e;}
  finally{await page.close();}
 }
}finally{await browser.close();}
