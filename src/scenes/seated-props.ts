import {
  BoxGeometry, BufferGeometry, CanvasTexture, CatmullRomCurve3, CircleGeometry, Color,
  CylinderGeometry, Float32BufferAttribute, Group, LatheGeometry, Mesh, MeshStandardMaterial,
  PlaneGeometry, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry,
  TubeGeometry, Vector2, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRng } from '../core/rng.ts';

function paper(w:number,h:number) {
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  const map=new CanvasTexture(canvas);
  map.colorSpace=SRGBColorSpace;
  return {map,c:canvas.getContext('2d')!};
}

/** The rosetta's leaves are formed from successive sweeps of the milk pitcher. */
function rosetta() {
  const {map,c}=paper(512,512),rng=createRng('rosetta');
  c.translate(256,256);
  const crema=c.createRadialGradient(-28,-24,5,0,0,256);
  for(const [t,color] of [[0,'#edbc80'],[.58,'#c47a40'],[.91,'#ae5b26'],[.98,'#7a3513'],[1,'#522208']] as const)
    crema.addColorStop(t,color);
  c.fillStyle=crema;c.fillRect(-256,-256,512,512);
  for(let n=0;n<44;n++){
    c.beginPath();c.strokeStyle=n%2?'#ffdfa929':'#90421636';c.lineWidth=rng.range(.5,4);
    c.arc(rng.range(-10,10),rng.range(-8,8),rng.range(143,241),n,n+rng.range(.4,4.5));c.stroke();
  }
  c.rotate(-.19);
  for(let i=0;i<8;i++){
    const y=157-i*28, width=177-i*i*1.94;
    for(const side of [-1,1]){
      c.save();c.scale(side,1);c.beginPath();c.moveTo(-2,y-3);
      c.bezierCurveTo(width*.42,y+3,width*1.19,y-38,width*.91,y-138+i*10);
      c.bezierCurveTo(width*.80,y-80+i*4,width*.42,y-24,-2,y-20);
      c.fillStyle=i%2?'#fff3d7':'#fff8e7';c.fill();c.restore();
    }
  }
  c.fillStyle='#fff7e5';c.beginPath();c.moveTo(0,-64);
  c.bezierCurveTo(-146,-123,-42,-207,0,-151);
  c.bezierCurveTo(42,-207,146,-123,0,-64);c.fill();
  c.beginPath();c.moveTo(-9,-82);c.quadraticCurveTo(-8,16,0,191);c.quadraticCurveTo(11,80,9,-82);c.fill();
  for(let i=0;i<5300;i++){
    const angle=rng.range(0,Math.PI*2),r=250*Math.sqrt(rng.next());
    c.beginPath();c.arc(r*Math.cos(angle),r*Math.sin(angle),rng.range(.35,r>210?2.2:1.25),0,Math.PI*2);
    c.fillStyle=i%2?'#52210c1e':'#fff6ce45';c.fill();
  }
  return map;
}

function steam() {
  const {map,c}=paper(128,256);
  c.filter='blur(5px)';
  for(let i=0;i<3;i++){
    const start=35+i*23;
    c.beginPath();c.moveTo(start,246);
    c.bezierCurveTo(start+45,174,start-50,145,start,80);
    c.quadraticCurveTo(start+20,42,start-5,12);
    const grad=c.createLinearGradient(0,10,0,246);
    grad.addColorStop(0,'#fffef700');grad.addColorStop(.7,'#fffef7a0');grad.addColorStop(1,'#fffef700');
    c.strokeStyle=grad;c.lineWidth=6+i*2;c.stroke();
  }
  return map;
}

type Parts = [BufferGeometry,string][];
/** One draw for each independently moving assembly, including the accent trim. */
function enamel(parts:Parts, roughness:number){
  const chunks=parts.map(([geo,tint])=>{
    const color=new Color(tint),colors=new Float32Array(3*geo.getAttribute('position').count);
    for(let i=0;i<colors.length;i+=3)color.toArray(colors,i);
    geo.setAttribute('color',new Float32BufferAttribute(colors,3));return geo;
  });
  const geo=mergeGeometries(chunks)!;
  for(const chunk of chunks)chunk.dispose();
  return new Mesh(geo,new MeshStandardMaterial({vertexColors:true,roughness}));
}

function lathe(points:[number,number][]) {
  return new LatheGeometry(points.map(([x,y])=>new Vector2(x,y)),48);
}
function ring(radius:number,y:number,wire=.001) {
  return new TorusGeometry(radius,wire,6,48).rotateX(Math.PI/2).translate(0,y,0);
}

export function coffeeService() {
  const cream='#fff7e9',gold='#dca84d',teal='#367c77';
  const tray=new Group();
  const saucer=enamel([
    [lathe([[0,0],[.055,0],[.065,.002],[.095,.011],[.104,.013],[.106,.016],[.104,.018],
      [.093,.017],[.065,.008],[.048,.005],[.042,.006],[0,.006]]),cream],
    [ring(.103,.017),gold],[ring(.089,.016,.0015),teal],
    [ring(.043,.0061),'#d6bf9c'],
    [new SphereGeometry(1,16,8).scale(.014,.003,.021).rotateX(.22).translate(-.065,.013,-.043),'#a9a8a1'],
    [new BoxGeometry(.006,.002,.114).rotateX(-.075).translate(-.065,.015,.028),'#c4bfae'],
    [new SphereGeometry(1,12,6).scale(.005,.0015,.025).translate(-.065,.019,.07),'#bda478'],
  ],.29);
  const handle=new CatmullRomCurve3([[.070,.076],[.097,.085],[.116,.074],[.112,.05],[.083,.032],[.062,.025]]
    .map(p=>new Vector3(p[0],p[1],0)));
  const cup=enamel([
    [lathe([[0,0],[.035,0],[.037,.002],[.037,.007],[.046,.01],[.053,.015],[.06,.022],[.065,.032],
      [.068,.042],[.070,.055],[.072,.076],[.073,.093],[.072,.095],[.070,.096],[.068,.095],[.067,.092],
      [.065,.060],[.061,.035],[.045,.016],[0,.015]]),cream],
    [new TubeGeometry(handle,26,.0085,10),cream],
    [ring(.071,.0955,.00075),gold],[ring(.0725,.087,.0015),teal],[ring(.072,.082,.00075),gold],
    [ring(.037,.004,.001),teal],
  ],.21);
  const drink=new Mesh(new CircleGeometry(.0678,48).rotateX(-Math.PI/2),
    new MeshStandardMaterial({map:rosetta(),roughness:.41}));
  drink.position.y=.086;cup.add(drink);cup.position.y=.006;
  const plume=new Sprite(new SpriteMaterial({map:steam(),transparent:true,opacity:.53,depthWrite:false}));
  plume.scale.set(.087,.173,1);plume.position.y=.165;cup.add(plume);
  tray.add(saucer,cup);
  return tray;
}

/** A single printed spread, with a bowed gutter and worn paper edges. */
function illustration(){
  const {map,c}=paper(1024,640),rng=createRng('afternoon-in-the-garden');
  const ink='#254544',leaf='#54877a',ochre='#d59353',cream='#fff5db';
  c.fillStyle=cream;c.fillRect(0,0,1024,640);
  for(let i=0;i<21000;i++){
    c.fillStyle=i%2?'#86583913':'#fffaff9c';
    c.fillRect(rng.range(0,1024),rng.range(0,640),rng.range(.5,3),1);
  }
  for(const x of [0,512]){
    c.strokeStyle='#c5914e';c.lineWidth=2;c.strokeRect(x+32,32,448,576);
    c.strokeRect(x+38,38,436,564);
    for(const rib of [-1,1]){
      c.save();c.translate(x+256+rib*198,568);c.scale(-rib,1);
      c.strokeStyle=leaf;c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(1,-47,40,-85);c.stroke();
      for(let i=0;i<7;i++){
        c.fillStyle=i%2?leaf:'#83a772';c.beginPath();
        c.ellipse(6+i*i*.9+(i%2?9:-4),-9-i*12,5,13,i%2?1:-.6,0,Math.PI*2);c.fill();
      }
      c.restore();
    }
  }
  // A sleepy resident curled under the afternoon sun.
  c.save();c.beginPath();c.arc(256,297,175,0,Math.PI*2);c.clip();
  c.fillStyle='#a5d7c7';c.fillRect(48,85,440,430);
  c.fillStyle='#ffdb89';c.beginPath();c.arc(304,218,64,0,Math.PI*2);c.fill();
  for(const [i,color] of ['#7eab83',leaf,'#305857'].entries()){
    c.fillStyle=color;c.beginPath();c.moveTo(0,260+i*39);
    c.quadraticCurveTo(220,200+i*98,512,304-i*26);c.lineTo(512,500);c.lineTo(0,500);c.fill();
  }
  c.fillStyle=ochre;c.beginPath();c.ellipse(250,392,140,75,0,0,Math.PI*2);c.fill();
  c.fillStyle=ink;c.beginPath();c.ellipse(268,353,97,60,-.2,0,Math.PI*2);c.fill();
  c.beginPath();c.moveTo(142,314);c.lineTo(142,269);c.lineTo(179,300);c.lineTo(200,300);
  c.lineTo(236,270);c.lineTo(240,324);c.arc(189,337,53,0,Math.PI);c.fill();
  c.strokeStyle=cream;c.lineWidth=5;c.lineCap='round';
  for(const x of [166,209]){ c.beginPath();c.arc(x,328,10,.2,Math.PI-.2);c.stroke(); }
  c.fillStyle='#e99974';c.beginPath();c.arc(187,345,5,0,Math.PI*2);c.fill();
  c.strokeStyle=ink;c.lineWidth=23;c.beginPath();c.moveTo(348,336);c.bezierCurveTo(380,385,274,447,181,403);c.stroke();
  c.restore();
  c.textAlign='center';c.fillStyle=ink;c.font='italic 30px serif';c.fillText('The sunny seat',256,538);
  c.fillStyle=ochre;c.font='bold 18px serif';c.fillText('•       V I       •',768,119);
  c.font='italic 46px serif';c.fillStyle=ink;c.fillText('Quiet hours',768,194);
  c.font='25px serif';
  for(const [i,line] of ['The long afternoon slips by,','one warm paw at a time.','A whisker stirs. A shadow','stretches across the pine.','','And somewhere in the leaves','a little bell begins to chime.'].entries())
    c.fillText(line,768,262+i*40);
  const shade=c.createLinearGradient(425,0,599,0);
  shade.addColorStop(0,'#7d481500');shade.addColorStop(.5,'#66391266');shade.addColorStop(1,'#7d481500');
  c.fillStyle=shade;c.fillRect(425,0,174,640);
  return map;
}

export function openBook() {
  const parts:Parts = [[new CylinderGeometry(.013,.013,.242,16).translate(0,0,-.029),'#235851']];
  for(const s of [-1,1]){
    parts.push([new BoxGeometry(.192,.244,.008).translate(.094*s,0,-.03),'#205751']);
    for(let j=0;j<6;j++)
      parts.push([new BoxGeometry(.18,.232,.0045).translate((.09+.0004*(j%2))*s,0,-.024+j*.004),
        j%2?'#edcf98':'#fff2cb']);
    parts.push([new BoxGeometry(.002,.241,.001).translate(.186*s,0,-.0255),'#d4a04e']);
  }
  parts.push([new BoxGeometry(.012,.054,.001).translate(.033,-.123,-.015),'#bb5436']);
  const book=enamel(parts,.63),geo=new PlaneGeometry(.363,.232,52,1);
  const pos=geo.getAttribute('position');
  for(let i=0;i<pos.count;i++) {
    const d=Math.abs(pos.getX(i))/.182;
    pos.setZ(i,.0006+.01*Math.sin(Math.PI*Math.sqrt(d))-.005*Math.exp(-d*22));
  }
  geo.computeVertexNormals();
  book.add(new Mesh(geo,new MeshStandardMaterial({map:illustration(),roughness:.9})));
  return book;
}

/** A draped lap rug gives visiting cats a surface to nest on. */
export function lapThrow(){
  const geometry=new PlaneGeometry(.536,.45,52,28).rotateX(-Math.PI/2);
  const p=geometry.getAttribute('position'),colors=new Float32Array(3*p.count),color=new Color();
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),u=Math.abs(x)/.268;
    const crease=.004*Math.cos(60*x+4*z)+.003*Math.sin(96*x-20*z);
    const skirt=Math.max(0,(-z-.13)/.095);
    p.setY(i,crease-.012*Math.exp(-1800*x*x)-.128*u**6-.15*skirt**2);
    const stripe=Math.abs(u-.73)<.04||Math.abs(u-.84)<.015||Math.abs(z+.16)<.009;
    color.set(stripe?'#d8bf89':'#477a77').multiplyScalar(.98+.045*Math.sin(90*x));
    color.toArray(colors,3*i);
  }
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));geometry.computeVertexNormals();
  return new Mesh(geometry,new MeshStandardMaterial({vertexColors:true,roughness:.94}));
}
