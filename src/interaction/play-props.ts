import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Group,
  Line, LineBasicMaterial, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry,
  Vector3, type Object3D, type Scene,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Vertex colors keep the miniature handheld models to one submission each. */
function prop(draw: (add: (shape: BufferGeometry, tint:string, x?:number, y?:number, z?:number)=>void)=>void) {
  const parts:BufferGeometry[]=[];
  draw((shape,tint,x=0,y=0,z=0)=>{
    const rgb = new Color(tint), colors=new Float32Array(shape.getAttribute('position').count*3);
    for (let i=0; i<colors.length; i+=3) rgb.toArray(colors,i);
    shape.setAttribute('color',new Float32BufferAttribute(colors,3));
    parts.push(shape.translate(x,y,z));
  });
  const mesh=new Mesh(mergeGeometries(parts),new MeshStandardMaterial({vertexColors:true,roughness:.55}));
  parts.forEach(p=>p.dispose());
  return mesh;
}

const gold='#f8bf56',mint='#66e4c7',teal='#087b74',coral='#ff785e',white='#fff3d1',ink='#253137';
const oval=(x:number,y:number,z:number)=>new SphereGeometry(1,12,8).scale(x,y,z);
const stick=(r:number,len:number)=>new CylinderGeometry(r,r,len,14).rotateX(Math.PI/2);

function pointer(wand:boolean) {
  return prop(add=>{
    add(stick(.014,.134),wand?teal:mint);
    for (const z of [-.062,-.024,.056]) add(stick(.015,.005),gold,0,0,z);
    if (wand) {
      add(stick(.006,.43),mint,0,0,.274);
      add(oval(.011,.011,.011),gold,0,0,.49);
    } else {
      add(stick(.013,.019),ink,0,0,.066);
      add(oval(.006,.004,.009),coral,0,.014,.026);
      add(stick(.006,.004),coral,0,0,.076);
    }
  });
}

export class PlayProps {
  readonly floor = new Group();
  readonly inHand = new Group();
  readonly laser = pointer(false);
  readonly wand = pointer(true);
  readonly dot = new Mesh(oval(.031,.005,.031),new MeshBasicMaterial({color:'#ff112a',toneMapped:false}));
  readonly halo = new Mesh(oval(.065,.003,.065),new MeshBasicMaterial({color:'#ff453e',transparent:true,opacity:.34,depthWrite:false}));
  readonly tuft = prop(add=>{
    for (const s of [-1,0,1]) {
      const shade=s===0?white:s<0?mint:coral;
      add(oval(.022,.081,.007).rotateZ(s*.48),shade,s*.035,-.068,0);
      add(new CylinderGeometry(.002,.0004,.151,5).rotateZ(s*.48),gold,s*.034,-.067,.007);
      for (let i=0;i<5;i++) for (const sign of [-1,1]) {
        const dy=.042+i*.018,theta=s*.48;
        add(oval(.003,.017,.003).rotateZ(theta+sign*.7),shade,
          Math.sin(theta)*dy+sign*.014,-Math.cos(theta)*dy,.001);
      }
    }
    add(oval(.023,.023,.023),gold);
    add(oval(.017,.004,.012),ink,0,-.007,.014);
  });
  readonly mouse = prop(add=>{
    add(oval(.038,.032,.06),white);
    for(const s of [-1,1]){
      add(oval(.014,.018,.005),coral,s*.025,.027,.02);
      add(oval(.005,.005,.005),ink,s*.016,.01,.052);
    }
    add(oval(.007,.006,.006),coral,0,0,.06);
    for(let i=0;i<10;i++) add(oval(.004,.004,.008).rotateY(-.38),teal,
      .022*(1-Math.cos(.25*i)),-.022,-.05-.01*i);
  });
  readonly bag = prop(add=>{
    add(new BoxGeometry(.142,.156,.058),teal,0,.078,0);
    add(new BoxGeometry(.145,.071,.006).rotateX(-.41),coral,0,.185,-.043);
    add(oval(.058,.006,.022),'#78a944',0,.158);
    for (const s of [-1,1]) {
      add(new BoxGeometry(.007,.151,.061),gold,s*.068,.077);
      add(oval(.04,.04,.007),white,0,.073,s*.03);
      for (const i of [-1,1]) add(oval(.012,.023,.003).rotateZ(-i*.64),teal,i*.014,.075,s*.037);
    }
    for (let i=0;i<15;i++) add(oval(.009,.003,.017).rotateY(1.5*i),'#78a944',Math.sin(4*i)*.055,.004,.078+.026*Math.cos(i));
  });

  readonly #tip=new Vector3();
  readonly #pull=new Vector3();
  readonly #chain = Array.from({length:14},()=>new Vector3());
  readonly #previous = this.#chain.map(()=>new Vector3());
  readonly #thread = new Line(new BufferGeometry().setFromPoints(this.#chain),new LineBasicMaterial({color:coral}));
  #attached=false;
  constructor(scene:Scene, hand?:Object3D) {
    this.floor.add(this.tuft,this.mouse,this.bag,this.dot,this.#thread);
    this.dot.add(this.halo);
    this.#thread.frustumCulled=false;
    this.inHand.position.set(0,-.032,.086);
    this.inHand.add(this.wand,this.laser);
    scene.add(this.floor);
    hand?.add(this.inHand);
    this.hide();
  }
  hide():void {
    for (const node of [...this.floor.children,...this.inHand.children]) node.visible=false;
    this.#attached=false;
  }
  aim(position:Vector3, wand:boolean):void {
    const tool=wand?this.wand:this.laser;
    tool.visible=true;
    this.inHand.updateWorldMatrix(true,false);
    this.inHand.worldToLocal(this.#tip.copy(position));
    tool.quaternion.setFromUnitVectors(this.#pull.set(0,0,1),this.#tip.normalize());
  }
  /** Fixed-step Verlet rope. The wand and the actively steered bell are its two anchors. */
  cord(dt:number):void {
    this.#thread.visible=true;
    const from=this.wand.localToWorld(this.#tip.set(0,0,.49));
    const to=this.tuft.position, n=this.#chain.length-1;
    const rest=Math.max(1.12,from.distanceTo(to)*1.035)/n;
    this.#chain[0]!.copy(from); this.#chain[n]!.copy(to);
    for (let i=1;i<n;i++) {
      const p=this.#chain[i]!,q=this.#previous[i]!;
      if (!this.#attached) q.copy(p.lerpVectors(from,to,i/n));
      this.#pull.subVectors(p,q).multiplyScalar(.94);
      q.copy(p); p.add(this.#pull); p.y-=9.81*dt*dt;
    }
    this.#attached=true;
    for (let pass=0;pass<9;pass++) for (let i=1;i<=n;i++) {
      const a=this.#chain[i-1]!,b=this.#chain[i]!;
      const d=this.#pull.subVectors(b,a).length()||1;
      this.#pull.multiplyScalar((1-rest/d)*(i===1||i===n?1:.5));
      if (i>1) a.add(this.#pull);
      if (i<n) { b.sub(this.#pull); b.y=Math.max(.02,b.y); }
    }
    const positions=this.#thread.geometry.getAttribute('position');
    for (let i=0;i<=n;i++) {
      const p=this.#chain[i]!;
      positions.setXYZ(i,p.x,p.y,p.z);
    }
    positions.needsUpdate=true;
  }
  dispose():void {
    for (const group of [this.floor,this.inHand]) {
      group.removeFromParent();
      group.traverse(node=>{
        if (node instanceof Mesh || node instanceof Line) {
          node.geometry.dispose();
          node.material.dispose();
        }
      });
    }
  }
}
