/* global requestAnimationFrame */
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';

const [base, dir] = process.argv.slice(2);
const tiers = (process.env.TIERS || 'desktop,low').split(',');
const views = ['east', 'west', 'shops', 'cafe', 'courtyard'];
const times = ['06:00', '12:00', '17:00', '18:00', '18:30', '00:00'];
const browser = await chromium.launch({channel:'chromium',args:['--use-angle=metal','--enable-gpu']});
try {
  mkdirSync(dir,{recursive:true});
  const page = await browser.newPage({viewport:{width:1280,height:720}});
  const errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  page.on('console', m=>{if(m.type()==='error')errors.push(m.text());});
  for(const tier of tiers) {
    const cells = [];
    for(const [column,view] of views.entries()){
      await page.goto(base+'?hud=0&play=0&lookdev=street&tier='+tier+'&view='+view);
      await page.waitForSelector('body[data-ready="true"]');
      await page.addStyleTag({content:'body > :not(#view) {display:none!important}'});
      for(const [row,hour] of times.entries()){
        await page.getByLabel('Local time').selectOption(hour,{force:true});
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
        const path = dir+'/'+tier+'-'+view+'-'+hour.replace(':','')+'.jpg';
        const frame = await page.screenshot({path,quality:93});
        if(errors.length)throw Error(errors.join('\n'));
        cells.push({left:column*384,top:row*216,input:await sharp(frame).resize(384,216).toBuffer()});
      }
    }
    await sharp({create:{width:views.length*384,height:times.length*216,channels:3,background:'#173132'}})
      .composite(cells).jpeg({quality:90}).toFile(dir+'/'+tier+'-linden.jpg');
  }
} finally {
  await browser.close();
}
