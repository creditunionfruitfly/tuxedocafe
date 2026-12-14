import sharp from 'sharp';
import {writeFileSync} from 'node:fs';
import residents from '../../../data/cats.json' with { type:'json' };

const [before,after] = process.argv.slice(2);
const dest='art/review/luxe/';
const angles=Array.from({length:24},(_,i)=>i*15);
const views=[...angles,'elevated','underside','face','eyes','muzzle','ears','paws','coat','tail'];
const motion=['loco.walk','care.groom_face','care.eat_crouch','care.drink_lap','rest.sleep_curl','move.jump_up_low','social.slow_blink','social.head_rub','layer.lean_in','perk.feather_bat','rest.yawn','play.pounce'];
const bg='#173132';
function title(text,left,top,width){
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="32"><text x="6" y="22" fill="#f9e8c2" font-family="sans-serif" font-weight="bold" font-size="16">'+text+'</text></svg>';
 return {left,top,input:Buffer.from(svg)};
}
async function sheet(key,width,height,cells){
 const path=dest+key+'.jpg';
 await sharp({create:{width,height,channels:3,background:bg}}).composite(cells).jpeg({quality:88}).toFile(path);
 writeFileSync(path+'.prov.yaml',"source: tools/engine/luxe/capture.mjs\ntool: Chromium Metal and tools/engine/luxe/sheets.mjs\ndate: '2026-12-14'\nlicense: original\nauthor_role: master\n");
}
for (const {id,name} of residents.cats) {
 for(const tier of ['desktop','phone','low']){
  const width=240, height=180, cols=6, rows=6, step=height*2+36;
  const cells=[title(name+'    /    '+tier+'    /    30a0bb4 above, Luxe below',6,0,cols*width-12)];
  for(const [i,view] of views.entries()){
   const left=i%cols*width,top=32+Math.floor(i/cols)*step;
   cells.push(title(typeof view==='number'?view+'°':view,left,top,width));
   for(const [k,source] of [before,after].entries()){
    const input=await sharp([source,tier,id,view+'.jpg'].join('/')).resize(width,height).toBuffer();
    cells.push({left,top:top+32+k*height,input});
   }
  }
  await sheet(id+'-'+tier,width*cols,32+rows*step,cells);
 }
}
for(const [page,clips] of [motion.slice(0,6),motion.slice(6)].entries()){
 const cells=[];
 for(const [j,{id,name}] of residents.cats.entries()){
  for(const [i,view] of clips.entries()){
   const input=await sharp([after,'desktop',id,view+'.jpg'].join('/')).resize(280,210).toBuffer();
   cells.push(title(name+' · '+view.split('.')[1],i*280,j*242,280),{left:i*280,top:j*242+32,input});
  }
 }
 await sheet('poses-'+page,1680,1936,cells);
}
