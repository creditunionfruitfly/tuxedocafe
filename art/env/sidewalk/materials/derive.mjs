// Offline authoring step only. Runtime and CI consume the compact encoded tiles.
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';
const groups = {
 masonry: ['redBrick','brownBrick','limestone','stucco'],
 ground: ['asphalt','concrete','curb','paving'],
 shop: ['timber','alloy','awning','bark'],
 garden: ['leaves','groundCover','tire','upholstery'],
 details: ['display','windows','skyline','trim'],
 interiors: ['displayCafe','displayFlower','displayMarket','displayPost'],
};
const roughness = [.83,.86,.72,.89, .91,.84,.75,.80, .52,.39,.86,.92, .74,.86,.84,.58, .67,.46,.81,.26, .62,.69,.68,.56];
const out={};
for(const [group,names] of Object.entries(groups)){
 const src=sharp(new URL(group+'.png',import.meta.url).pathname);
 const {width,height}=await src.metadata();
 for(const [i,key] of names.entries()){
  const side=['trim','tire','upholstery','alloy','timber','curb','groundCover','awning','stucco'].includes(key)?256:512;
  const crop=src.clone().extract({left:Math.floor(width/2)*(i%2)+5,top:Math.floor(height/2)*(i>>1)+5,
   width:Math.floor(width/2)-10,height:Math.floor(height/2)-10}).resize(side,side,{fit:'fill'}).removeAlpha();
  const raw={width:side,height:side,channels:3}, rgb=await crop.raw().toBuffer();
  const clamp=x=>Math.max(0,Math.min(255,Math.round(x)));
  const metallic=key==='trim'||key==='alloy', facade=(group==='details'||group==='interiors')&&!metallic;
  // Match opposing boundary values with a tapered overlap in linear pixel coordinates.
  if(!facade)for(const along of [1,side])for(let j=0;j<side;j++)for(let k=0;k<side/22;k++){
   const u=(j*side/along+along*k)*3,v=u+3*along*(side-1-2*k),t=.5*(1-k*22/side)**2;
   for(let c=0;c<3;c++){
    const d=(rgb[v+c]-rgb[u+c])*t;rgb[u+c]=clamp(rgb[u+c]+d);rgb[v+c]=clamp(rgb[v+c]-d);
   }
  }
  const n=side*side, luma=new Float32Array(n), normal=Buffer.alloc(n*3), orm=Buffer.alloc(n*3);
  const r=roughness[Object.keys(out).length];
  for(let j=0;j<n;j++){
   const value=(.22*rgb[j*3]+.70*rgb[j*3+1]+.08*rgb[j*3+2])/255;
   luma[j]=group==='masonry'&&i<2 ? -value : value;
  }
  const h=(x,y)=>luma[((x+side)%side)+((y+side)%side)*side];
  for(let j=0;j<n;j++){
   const x=j%side,y=Math.floor(j/side),east=h(x+1,y),west=h(x-1,y),north=h(x,y-1),south=h(x,y+1);
   const dx=west-east,dy=south-north,d=1/Math.hypot(dx,dy,1);
   const concavity=(east+west+north+south)/4-luma[j];
   normal.set([clamp(127.5*(1+d*dx)),clamp(127.5*(1+d*dy)),clamp(127.5*(1+d))],3*j);
   orm.set([clamp(255-180*Math.max(0,concavity)),clamp(255*(r+.19*concavity)),metallic?244:0],3*j);
   if(normal[j*3+2]<145||orm[j*3+1]<30)throw Error('Invalid surface '+key);
  }
  const encode=async(data,s,quality)=> (await sharp(data,{raw}).resize(s).jpeg({quality,chromaSubsampling:'4:4:4'}).toBuffer()).toString('base64');
  out[key]=[await encode(rgb,key==='skyline'?384:side,84),await encode(normal,side/2,86),await encode(orm,side/2,88)];
 }
}
writeFileSync(new URL('tiles.json',import.meta.url),JSON.stringify(out)+'\n');

// Enamel relief follows only the raised shop names, leaving the small copy flat.
const signs=JSON.parse((await import('node:fs')).readFileSync(new URL('signs.json',import.meta.url),'utf8'));
const relief=await sharp(Buffer.from(signs.plate,'base64')).resize(1024).greyscale().blur(1.2).raw().toBuffer();
const data=Buffer.alloc(1024*1024*3);
for(let j=0;j<relief.length;j++){
 const x=j%1024, y=j>>10, row=Math.floor(y/88);
 const gain=(x>16&&x<689&&row<10&&y%88>10&&y%88<78)?([2,4,8].includes(row)?-1:1)/140:0;
 const a=((relief[j-1]??0)-(relief[j+1]??0))*gain, b=((relief[j+1024]??0)-(relief[j-1024]??0))*gain;
 const scale=127/Math.hypot(a,b,1);
 data.set([128+a*scale,128+b*scale,128+scale],3*j);
}
const normal=await sharp(data,{raw:{width:1024,height:1024,channels:3}}).png({palette:true,colours:128,dither:0}).toBuffer();
writeFileSync(new URL('relief.json',import.meta.url),JSON.stringify({normal:normal.toString('base64')})+'\n');
