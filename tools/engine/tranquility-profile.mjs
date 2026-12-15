/* global document, requestAnimationFrame */
// Run against a production preview. A fresh browser per tier isolates the renderer RSS sample.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
const base=process.env.LIVE_URL??'http://127.0.0.1:4286/tuxedocafe/';
for(const tier of process.argv.slice(2)){
  const browser=await chromium.launch({...(process.env.FULL_CHROME?{channel:'chromium'}:{}),args:['--use-angle=metal','--enable-gpu',...(process.env.UNPACED?['--disable-frame-rate-limit','--disable-gpu-vsync']:[])]});
  try{
    const mobile=['low','phone','mobile-high'].includes(tier);
    const page=await browser.newPage(mobile?{viewport:{width:844,height:390},deviceScaleFactor:2,hasTouch:true,isMobile:true}:{viewport:{width:1280,height:720}});
    const blankMs=await page.evaluate(async()=>{
      const start=await new Promise(r=>requestAnimationFrame(r));
      let end=start;
      for(let i=0;i<90;i++)end=await new Promise(r=>requestAnimationFrame(r));
      return (end-start)/90;
    });
    const cdp=await browser.newBrowserCDPSession();
    const memory=async()=>{
      const {processInfo}=await cdp.send('SystemInfo.getProcessInfo');
      const renderers=processInfo.filter(p=>p.type==='renderer');
      return Math.max(...renderers.map(p=>Number(execFileSync('ps',['-o','rss=','-p',String(p.id)],{encoding:'utf8'}))))*1024/1e6;
    };
    page.on('pageerror',e=>console.error(e));
    await page.goto(base+'?tier='+tier+'&time=13:00');
    await page.waitForSelector('body[data-ready=true]',{timeout:90000});
    const first=await page.evaluate(()=>performance.getEntries().reduce((sum,r)=>sum+(r.encodedBodySize||0),0)/1e6);
    const {gpu}=await cdp.send('SystemInfo.getInfo');
    await page.locator('#start').click();await page.locator('#welcome-continue').click();await page.locator('#patron-name').fill('Jamie');
    await page.locator('#patron-form .primary').click();await page.locator('#dismiss-guide').click();
    await page.waitForTimeout(6000);
    const initial=await memory();
    const frame=await page.evaluate(async()=>{
      let draws=0,triangles=0;
      for(let i=0;i<360;i++){
        await new Promise(resolve=>requestAnimationFrame(resolve));
        draws=Math.max(draws,Number(document.body.dataset.drawCalls));
        triangles=Math.max(triangles,Number(document.body.dataset.triangles));
      }
      return {draws,triangles,frameMs:document.body.dataset.frameMs};
    });
    console.log(JSON.stringify({tier,blankMs,renderer:gpu.auxAttributes.glRenderer,...frame,firstMB:first,rssMB:Math.max(initial,await memory())}));
    await page.screenshot({path:'/tmp/tranquility-'+tier+'.png'});
  }finally{await browser.close();}
}
