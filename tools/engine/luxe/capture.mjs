/* global requestAnimationFrame */
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';

const [base, dir, mode='cats'] = process.argv.slice(2);
const cats=(process.env.CATS||'mochi,waffles,pepper,biscuit,clementine,juniper,pixel,duchess').split(',');
const tiers=(process.env.TIERS||'desktop,phone,low').split(',');
const browser=await chromium.launch({channel:'chromium',args:['--use-angle=metal','--enable-gpu']});
const street=mode==='street';
const page=await browser.newPage({viewport:street?{width:1280,height:720}:{width:640,height:480}});
const errors=[];
page.on('pageerror',e=>{console.error(e.message);errors.push(e.message);});
page.on('console',m=>{if(m.type()==='error'){console.error(m.text().slice(0,700));errors.push(m.text());}});
async function open(url){
 await page.goto(base+'?hud=0&play=0&'+url);
 await page.waitForSelector('body[data-ready="true"]',{timeout:30000});
 await page.addStyleTag({content:'body > :not(#view) {display:none!important}'});
}
async function snap(path){
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
 await page.screenshot({path:path+'.jpg',quality:93});
 if(errors.length)throw Error(errors[0]);
}
try {
 mkdirSync(dir,{recursive:true});
 if(street){
  for(const tier of tiers)for(const view of ['east','west','cafe','shops','courtyard']){
   await open('lookdev=street&tier='+tier+'&view='+view);
   for(const hour of ['06:00','12:00','17:00','18:00','18:30','00:00']){
    await page.getByLabel('Local time').selectOption(hour,{force:true});
    await snap(dir+'/'+tier+'-'+view+'-'+hour.replace(':',''));
   }
  }
 }else{
  for(const tier of tiers)for(const id of cats){
   console.log(id,tier);
   const folder=dir+'/'+tier+'/'+id;
   mkdirSync(folder,{recursive:true});
   await open('lookdev=cat&cat='+id+'&tier='+tier+'&view=turntable');
   const views=[];
   for(let i=0;i<24;i++){
    await page.locator('input[aria-label="Turntable degrees"]').evaluate((s,n)=>{s.value=String(n);s.dispatchEvent(new Event('input'));},i*15);
    views.push(folder+'/'+i*15);
    await snap(views.at(-1));
   }
   for(const detail of ['elevated','underside','face','eyes','muzzle','ears','paws','coat','tail']){
    await page.getByLabel('Detail',{exact:true}).selectOption(detail,{force:true});
    views.push(folder+'/'+detail);
    await snap(views.at(-1));
   }
   if(tier==='desktop'&&process.env.MOTION){
    await page.getByLabel('Detail',{exact:true}).selectOption('turntable',{force:true});
    await page.locator('input[aria-label="Turntable degrees"]').evaluate(s=>{s.value='60';s.dispatchEvent(new Event('input'));});
    for(const clip of ['loco.walk','care.groom_face','care.eat_crouch','care.drink_lap','rest.sleep_curl','move.jump_up_low','social.slow_blink','social.head_rub','layer.lean_in','perk.feather_bat','rest.yawn','play.pounce']){
     await page.getByLabel('Animation',{exact:true}).selectOption('cat.'+clip,{force:true});
     views.push(folder+'/'+clip);await snap(views.at(-1));
    }
   }
   const width=280,height=210;
   const cells=await Promise.all(views.map(async (name,i)=>({left:i%6*width,top:Math.floor(i/6)*height,input:await sharp(name+'.jpg').resize(width,height).toBuffer()})));
   await sharp({create:{width:6*width,height:Math.ceil(views.length/6)*height,channels:3,background:'#d7e5df'}}).composite(cells).jpeg({quality:92}).toFile(folder+'.jpg');
  }
 }
} finally {await browser.close();}
