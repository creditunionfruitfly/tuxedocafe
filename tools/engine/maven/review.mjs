import {chromium} from 'playwright';
import {mkdirSync} from 'node:fs';
const base=process.env.LIVE_URL??'http://127.0.0.1:4390/tuxedocafe/';
const dest=process.env.EVIDENCE_DIR??'/tmp/maven-v4/review';
mkdirSync(dest,{recursive:true});
const browser=await chromium.launch({channel:'chromium',args:['--use-angle=metal','--enable-gpu']});
try{
 const page=await browser.newPage({viewport:{width:1216,height:820}});
 page.on('pageerror',e=>console.log(e));page.on('console',e=>{if(e.type()==='error')console.log(e.text().slice(0,300));});
 for(const query of process.argv.slice(2)){
  const [tier,view,mood='welcoming',angle='0',clip='idle',delay='0',elevation='0']=query.split(',');
  const folder=dest+'/'+query;
  await page.goto(base+'?lookdev=maven&tier='+tier+'&view='+view+'&mood='+mood+'&angle='+angle+'&clip='+clip+'&elevation='+elevation+'&play='+(+delay?1:0));
  await page.waitForSelector('body[data-ready=true]');
  if(+delay)await page.waitForTimeout(+delay);
  console.log(query,await page.evaluate(()=>[globalThis.document.querySelector('#fitting output').textContent,globalThis.document.body.dataset.maven,globalThis.document.body.dataset.drawCalls]));
  await page.screenshot({path:folder+'.jpg',quality:93});
  if(view!=='turntable')continue;
  await page.keyboard.press('h');
  for(let i=0;i<24;i++){
   await page.screenshot({path:folder+'-'+i*15+'.jpg',clip:{x:380,y:0,width:456,height:820},quality:92});
   await page.locator('.transport button').nth(2).evaluate(b=>b.click());
   await page.waitForFunction(n=>globalThis.document.querySelector('#fitting output').textContent.endsWith('· '+n+'°'),(i+1)*15%360);
  }
 }
}finally{await browser.close();}
