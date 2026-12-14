// Regenerate the static plate from local OFL outlines. No fonts ship to the client.
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const dir = process.argv[2];
const faces = ['crimsontext-CrimsonText-SemiBold', 'crimsontext-CrimsonText-BoldItalic', 'lato-Lato-Bold'];
const browser = await chromium.launch();
try {
 const page = await browser.newPage();
 const plate = await page.evaluate(async (files) => {
  for (const [i, data] of files.entries()) {
   document.fonts.add(await new FontFace('plate'+i, 'url(data:font/ttf;base64,'+data+')').load());
  }
  const canvas=document.createElement('canvas');
  canvas.width=2048;canvas.height=2048;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#17292c';ctx.fillRect(0,0,2048,2048);
  const shops=[
   ['Tuxedo Café','#173734','#fcecc4',0,5],
   ['FOLIO BOOKS','#512a25','#fbe4b5',0,10],
   ['Sundae Creamery','#f8dece','#8f3447',1,1],
   ['Bud Club Florist','#523749','#fbe2ce',1,3],
   ['SALT & STONE','#e6d9bb','#232e38',2,12],
   ['LINDEN MARKET','#2b4938','#f4edc4',2,7],
   ['Plum Post','#732f4a','#ffebdc',0,7],
   ['Reed & Co.','#233249','#fae3b1',1,4],
   ['MOSS BOTANICALS','#e0e5c7','#253e2a',0,8],
   ['The Daily Bean','#623929','#fff0c8',2,2],
  ];
  const type=(value,size,face,spacing,x,y,limit)=>{
   ctx.font=size+'px plate'+face;ctx.textAlign='center';ctx.textBaseline='middle';
   ctx.letterSpacing=spacing+'px';
   const m=ctx.measureText(value);
   ctx.fillText(value,x,y+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2,limit);
  };
  shops.forEach(([name,bg,ink,face,spacing],i)=>{
   ctx.save();ctx.translate(0,176*i);
   ctx.fillStyle=bg;ctx.fillRect(0,0,1408,176);
   ctx.strokeStyle=ink;ctx.fillStyle=ink;ctx.lineWidth=2;
   if(i%3!==1)ctx.strokeRect(27,18,1354,140);
   type(name,face===2?96:124,face,spacing,704,86,1145);
   for(const x of [86,1322]){
    ctx.save();ctx.translate(x,88);ctx.beginPath();
    if(i===0){ // Folded bow tie
     ctx.moveTo(-28,-17);ctx.lineTo(28,17);ctx.lineTo(28,-17);ctx.lineTo(-28,17);
     ctx.closePath();ctx.fill();ctx.fillRect(-5,-7,10,14);
    }else if(i===3||i===8){
     for(let n=0;n<5;n++){ctx.rotate(Math.PI*2/5);ctx.moveTo(0,-12);ctx.ellipse(0,-12,5,11,0,0,2*Math.PI);}ctx.fill();
    }else{ctx.rotate(Math.PI/4);ctx.fillRect(-8,-8,16,16);}
    ctx.restore();
   }
   ctx.restore();
  });
  ctx.fillStyle='#f5e7c9';ctx.fillRect(1450,0,540,360);
  ctx.fillStyle='#243f38';type('OPEN',132,2,4,1720,96,460);
  type('Every day',68,1,1,1720,198,480);type('8 AM – 6 PM',64,2,0,1720,280,480);
  ctx.fillStyle='#1c534c';ctx.fillRect(0,1780,960,240);
  ctx.strokeStyle=ctx.fillStyle='#fffbec';ctx.lineWidth=5;ctx.strokeRect(18,1798,924,204);
  type('Linden Row',155,0,4,480,1897,878);
  for(let i=0;i<10;i++) type(String(101+i*2),122,0,3,1720,465+i*160,282);
  return canvas.toDataURL('image/png').split(',')[1];
 },faces.map(face=>readFileSync(join(dir,face+'.ttf')).toString('base64')));
 writeFileSync(new URL('signs.json',import.meta.url),JSON.stringify({faces,plate})+'\n');
} finally {await browser.close();}
