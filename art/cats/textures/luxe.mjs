// Offline authoring only. Run after npm run assets on revision 30a0bb4.
// Baked chunks, not the encoder or sharp, are needed in production and CI.
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { basis, decodeFlow } from '../../../tools/art/build-fur-phase.ts';

const decoder = await basis();

const base = 'art/cats/textures';
const work = mkdtempSync(join(tmpdir(),'luxe-coat-'));
const original = JSON.parse(readFileSync(base+'/sources.json'));
const ids = ['mochi','waffles','biscuit','clementine','juniper','pepper','pixel','duchess'];
const {indices,positions,uv,faceSurface} = JSON.parse(Buffer.from(JSON.parse(
  readFileSync('art/cats/checkpoints/latest/atlas.json.json')).data,'base64'));
const width=2048, count=width*width;
const xyz = new Float32Array(count*3), type = new Uint8Array(count).fill(255);
const clamp=x=>Math.max(0,Math.min(x,1));
const smooth=(a,b,v)=>{ const w=clamp((v-a)/(b-a));return w*w*(3-2*w); };
const byte=x=>Math.round(255*clamp(x/255));
const gauss=x=>Math.exp(-x*x);

// Barycentrically reconstruct full-precision rest coordinates at every covered
// texel, independent of vertex splits and local atlas orientation.
for(let f=0;f<indices.length;f+=3){
  const a=indices[f],b=indices[f+1],c=indices[f+2];
  const ax=uv[2*a]*width,ay=uv[2*a+1]*width,bx=uv[2*b]*width,by=uv[2*b+1]*width,cx=uv[2*c]*width,cy=uv[2*c+1]*width;
  const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);
  if(Math.abs(det)<1e-12)continue;
  for(let j=Math.floor(Math.min(ay,by,cy));j<Math.max(ay,by,cy);j++)for(let i=Math.floor(Math.min(ax,bx,cx));i<Math.max(ax,bx,cx);i++){
    const u=((by-cy)*(i+.5-cx)+(cx-bx)*(j+.5-cy))/det, v=((cy-ay)*(i+.5-cx)+(ax-cx)*(j+.5-cy))/det, w=1-u-v;
    if(Math.min(u,v,w)<-1e-6)continue;
    const p=j*width+i;
    type[p]=faceSurface[f/3];
    for(let k=0;k<3;k++)xyz[p*3+k]=1000*(positions[3*a+k]*u+positions[3*b+k]*v+positions[3*c+k]*w);
  }
}

function paint(id, pixels) {
  const sidebands = new Float32Array(count);
  for (let i=0; i<count; i++) {
    if(type[i]===255)continue;
    const offset=i*3;
    const x=xyz[offset], y=xyz[offset+1], z=xyz[offset+2], a=Math.abs(x);
    let r=pixels[offset],g=pixels[offset+1],b=pixels[offset+2];
    const face=smooth(200,220,z)*smooth(266,288,y);
    const hair = Math.sin(x*1.56+y*1.4+z*.54+2*Math.sin(y*.25+z*.3))*.45+Math.cos(x*3.1-y*2.7+z*.23)*.28+
      Math.sin(x*.18+y*.47+z*.19)*.24;
    const blot = Math.sin(x*.26+y*.14+z*.065)*Math.cos(y*.22-z*.19);
    const flank=smooth(17,42,a)*smooth(134,189,y)*smooth(312,277,y)*smooth(-208,-158,z)*smooth(136,91,z);
    let grain = 5*hair, scale=1, warm=0;
    if (type[i]===0) {
      if (id==='mochi') {
        // Graphite body, sparse cool guard hairs and broken white spotting.
        const dark = smooth(120,36,g);
        grain += dark*(2.5*blot + 25*smooth(.73,.96,hair));
        if(face && a<19 && y<301) {
          const white = smooth(17,10,a+hair*1.2)*smooth(283,289,y+hair)*smooth(299,294,y+.21*a)*smooth(235,242,z);
          r=Math.max(r,205*white);g=Math.max(g,198*white);b=Math.max(b,185*white);
        }
        scale += .085*dark*blot + .17*hair*smooth(35,110,g)*smooth(230,160,g);
      } else if (id==='waffles') {
        scale += .13*hair*smooth(31,110,g)*smooth(227,147,g);
        grain+=2*blot+4*hair;
        warm+=3*smooth(90,196,g);
      } else if (id==='biscuit') {
        const u=(z+52+4*Math.sign(x)+3*blot)/80, v=(y-222+.13*(z+51))/55;
        const theta=Math.atan2(v,u), radius=Math.hypot(u+.12*v,v+.08*Math.sin(2*u));
        const band = gauss((radius-.81-.08*Math.sin(theta*2+.3)-.10*Math.cos(theta+.8))/.069);
        const spiral = gauss((radius-.32-.047*theta)/.077) * smooth(3,1.5,Math.abs(theta));
        const wings=gauss((z-86-21*Math.cos(a*.12)-.22*(y-245))/6)*smooth(228,258,y);
        const mark=flank*(band*.75+spiral)+wings*.78;
        scale-=mark*.22 + .06*smooth(155,95,g);
        warm += 7+7*mark-11*smooth(209,139,y);
        sidebands[i]=mark;
      } else if (id==='pepper') {
        const stripe = smooth(133,56,g);
        const necklace=gauss((y-226+.45*(z-150)-.12*a+hair)/2.8)*smooth(93,132,z)*smooth(184,160,z);
        scale+=.05*blot-.13*necklace-.05*stripe;
        grain+= (7+6*stripe)*hair+14*smooth(.63,.98,hair);
        sidebands[i]=necklace;
      } else if (id==='clementine') {
        const orange=smooth(17,65,r-b)*smooth(110,157,r);
        const ghost=.5+.5*Math.cos((z+y*.27+6*Math.sin(y*.09)+hair)*.31);
        scale+=orange*(.03-.115*ghost*flank)+.045*blot;
        grain+=hair*5;
        sidebands[i]=orange*ghost;
      } else if (id==='juniper') {
        // Broken, staggered, slightly warped rosettes flow across each flank.
        const row=(y-205+.085*z+3*blot)/28, j=Math.round(row);
        const column=(z+9*j+16*Math.sign(x)+3*blot)/48, k=Math.round(column);
        const seed=3.4*j+1.6*k+Math.sign(x);
        const u=column-k+.075*Math.sin(seed), v=row-j+.08*Math.cos(seed);
        const t=Math.atan2(v,u), d=Math.hypot(u,v)*(.95+.13*Math.sin(3*t+seed))+.018*hair;
        const ring=gauss((d-.325)/.091)*smooth(-.92,-.27,Math.cos(t+seed));
        const spot=gauss((d-.17)/.21);
        const mark=flank*(.63*ring+.16*spot);
        scale-=mark;
        warm+=flank*(10*spot+4*hair);
        sidebands[i]=mark;
      } else if(id==='pixel'){
        grain=1.5*blot+3*hair;
        scale=.91+.055*blot;
      } else {
        grain=3*hair+2*blot;
        warm+=4*blot+5*smooth(265,189,y);
        scale-=.036*(1+blot);
      }
      if(face>0){
        const orbital = Math.hypot((a-17)/10.1,(y-321.5-.11*(a-17))/7.1);
        const rim = smooth(1.21,.87,orbital)*smooth(223,230,z);
        scale *= 1-.56*rim;
        const canthus = gauss((a-9)/2.6)*gauss((y-319)/1.7)*smooth(228,235,z);
        warm += canthus*23;
        const lip=gauss((y-284.1+.12*a)/.78)*smooth(15,6,a)*smooth(233,241,z);
        const cleft=gauss(x/.85)*smooth(284,289,y)*smooth(297,294,y)*smooth(239,245,z);
        scale *= 1-.66*Math.max(lip,cleft);
        if (a>4 && a<21 && z>235 && y>285 && y<299) {
          const row=Math.round((y-289+.18*a)/2.45);
          const col=Math.round((a-row*.86)/3.4);
          const follicle=gauss((a-col*3.4-row*.86)/.51)*gauss((y-289+.18*a-row*2.45)/.47);
          scale*=1-.48*follicle;
        }
      }
    } else if (type[i]===1) {
      // Mochi's dark central stripe follows the shallow cleft, including mips.
      if(id==='mochi'){
        const stripe=smooth(1.42,.69,a+.10*hair);
        r=115-103*stripe; g=75-65*stripe; b=79-67*stripe;
      }
      scale*=1-.86*gauss((a-3.35)/1.28)*gauss((y-299-.45*(a-3.35))/1.17);
    } else if (type[i]===3) {
      scale*=.88+.12*smooth(336,376,y);
      warm+=7;
    } else continue;
    pixels[offset]=byte(r*scale+grain+warm*.58);
    pixels[offset+1]=byte(g*scale+grain);
    pixels[offset+2]=byte(b*scale+grain-warm);
  }
  // Dilation keeps bilinear filtering from sampling unrelated chart margins.
  const covered = type.slice();
  for (let pass=0;pass<5;pass++) {
    const before=covered.slice();
    for(let i=width+1;i<count-width-1;i++){
      if(before[i]!==255)continue;
      const n=before[i+1]!==255?i+1:before[i-1]!==255?i-1:before[i-width]!==255?i-width:before[i+width]!==255?i+width:-1;
      if(n<0)continue;
      covered[i]=before[n];
      pixels[3*i]=pixels[3*n];pixels[3*i+1]=pixels[3*n+1];pixels[3*i+2]=pixels[3*n+2];
    }
  }
  return sidebands;
}

function strand(id){
  // A periodic field of overlapping tapered hairs. Green stores clump height
  // and blue stores roughness. All three channels are linear and mipmapped.
  const raw=Buffer.alloc(256*256*3);
  let seed=31+ids.indexOf(id)*103;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const density=new Float32Array(256*256);
  const length=id==='duchess'?104:id==='clementine'?38:70;
  for(let i=0;i<460;i++){
    const start=random()*256, v=random()*256, len=length*(.42+.9*random()), bend=(random()-.5)*8, tint=.4+.6*random();
    for(let j=0;j<len;j++){
      const t=j/len, x=start+bend*t+1.32*Math.sin((start+.4*j)*Math.PI/16), y=Math.floor(v+j)&255;
      for(let k=Math.floor(x)-2;k<=Math.ceil(x)+2;k++){
        const value=tint*gauss((x-k)/(.88-.44*t))*Math.sin(Math.PI*t)**.58;
        density[(k&255)+y*256]+=value;
      }
    }
  }
  for(let i=0;i<density.length;i++){
    const x=i&255, y=i>>8, group=.5+.5*Math.sin(Math.PI*x/16+.87*Math.sin(Math.PI*y/64));
    raw[i*3]=byte(45+170*density[i]);
    raw[i*3+1]=byte(102+52*group+21*density[i]);
    raw[i*3+2]=byte((id==='pixel'?158:212)-17*group+18*density[i]);
  }
  return raw;
}

const tool='Luxe registered rest-space paint and Basis Universal 1.16.3';
function save(id,file,data,n){
  const key=id+'/'+file, src=original.maps[key], sha256=createHash('sha256').update(data).digest('hex');
  const notes='Luxe '+id+' '+file+' from the original 30a0bb4 registered coat. No UV repack. '+(file.startsWith('coat')?'Linear registered RGBA region and length masks.':file.startsWith('flow')?'Rest-space comb in signed RGB remapped to [0,1].':file.startsWith('strand')?'Linear R coverage, G cluster height, B roughness.':'sRGB pigment with regional markings and skin detail.');
  const path='sources/luxe-'+id+'__'+file+'/000.json';
  mkdirSync(base+'/'+path.split('/').slice(0,2).join('/'),{recursive:true});
  writeFileSync(base+'/'+path,JSON.stringify({data:data.toString('base64')})+'\n');
  writeFileSync(base+'/'+path+'.prov.yaml','source: art/cats/textures/luxe.mjs\ntool: '+tool+'\ndate: "2026-12-14"\nlicense: original\nauthor_role: artist\nnotes: '+JSON.stringify(notes)+'\n');
  original.maps[key]={...src,chunks:[path],width:n,height:n,bytes:data.length,sha256,provenance:{tool,date:'2026-12-14',notes}};
  console.log(key,data.length);
}
// Original packed bitmaps remain the stationary pigment and flow inputs.
function sourceBytes(id,name) {
  const dir=base+'/sources/'+id+'__'+name;
  return Buffer.from(readdirSync(dir).filter(p=>p.endsWith('.json')).sort().map(path=>
    JSON.parse(readFileSync(join(dir,path))).data).join(''),'base64');
}

async function bake(id) {
  const raw=await sharp(sourceBytes(id,'body-2048.jpg')).removeAlpha().raw().toBuffer();
  const sidebands=paint(id,raw);
  const mask=await sharp(sourceBytes(id,'coat.png')).ensureAlpha().raw().toBuffer();
  const flowPath=join(work,id+'-flow.ktx2');
  writeFileSync(flowPath,sourceBytes(id,'flow-1024.ktx2'));
  const flow=decodeFlow(decoder,flowPath,0).rgba;
  for(let i=0;i<1024*1024;i++) {
    const p=(i>>10)*4096+(i&1023)*2;
    if(type[p]!==0)continue;
    const a=Math.abs(xyz[p*3]),y=xyz[p*3+1],z=xyz[p*3+2];
    const neck=smooth(90,145,z)*smooth(165,230,y)*smooth(316,272,y);
    const cheek=smooth(18,33,a)*smooth(174,193,z)*smooth(240,208,z)*smooth(281,302,y);
    const length=1+.12*neck+.16*cheek+.035*Math.sin(.2*y+.16*z);
    mask[i*4+3]=byte(mask[i*4+3]*length);
    if(sidebands[p]>.01)mask[i*4+1]=Math.max(mask[i*4+1],byte(sidebands[p]*254));
    const ang=.17*neck+.15*cheek+.026*Math.sin(y*.082+z*.23);
    const v=flow[i*4+1]-127.5,w=flow[i*4+2]-127.5;
    flow[i*4+1]=byte(127.5+v*Math.cos(ang)-w*Math.sin(ang));
    flow[i*4+2]=byte(127.5+v*Math.sin(ang)+w*Math.cos(ang));
  }
  for(const [name,data] of [['coat-1024',mask],['flow-1024',flow]]) {
    const png=join(work,id+name+'.png'),ktx=join(work,id+name+'.ktx2');
    const image=sharp(data,{raw:{width:1024,height:1024,channels:4}});
    if(name==='flow-1024')image.removeAlpha();
    await image.png().toFile(png);
    if(name==='coat-1024')save(id,'coat.png',readFileSync(png),1024);
    execFileSync(process.env.BASISU??'basisu',['-ktx2','-linear','-mipmap','-uastc','-uastc_level','1','-max_threads','4','-file',png,'-output_file',ktx]);
    save(id,name+'.ktx2',readFileSync(ktx),1024);
  }
  for (const n of [1024,2048,256]){
    const name=n===256?'strand-256':'body-'+n, png=join(work,id+name+'.png'), ktx=join(work,id+name+'.ktx2');
    const source=n===256?sharp(strand(id),{raw:{width:n,height:n,channels:3}}):sharp(raw,{raw:{width,height:width,channels:3}}).resize(n,n);
    await source.clone().png().toFile(png);
    if(n!==256)save(id,name+'.jpg',await source.jpeg({quality:92,chromaSubsampling:'4:4:4'}).toBuffer(),n);
    const args=n===256?['-linear','-uastc','-uastc_level','2']:['-q','156','-comp_level','1'];
    execFileSync(process.env.BASISU??'basisu',['-ktx2','-mipmap','-max_threads','4',...args,'-file',png,'-output_file',ktx]);
    save(id,name+'.ktx2',readFileSync(ktx),n);
  }
}
for(const id of process.argv.length>2?process.argv.slice(2):ids) await bake(id);
writeFileSync(base+'/sources.json',JSON.stringify(original,null,2)+'\n');
