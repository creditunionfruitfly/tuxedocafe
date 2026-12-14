import { BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Mesh, MeshStandardMaterial, Vector3, type Object3D } from 'three';

const colors = [0xf3e5ce,0x673217,0x819895,0x302e2b,0x79bfcc,0xb96f38,0x477a64].map(n=>new Color(n));
const tau=2*Math.PI;

/** A single small dynamic batch. Each lathed section uses two triangles per side.
 * Socket positions are evaluated *after* arm IK so grips follow the actual hands. */
export class MavenTools {
  readonly #position=new BufferAttribute(new Float32Array(180*9),3).setUsage(DynamicDrawUsage);
  readonly #colors=new BufferAttribute(new Float32Array(180*9),3).setUsage(DynamicDrawUsage);
  readonly #mesh=new Mesh(new BufferGeometry(),new MeshStandardMaterial({vertexColors:true,roughness:.46,side:DoubleSide,flatShading:true}));
  readonly #a=new Vector3(); readonly #b=new Vector3();
  readonly #c=new Vector3(); readonly #d=new Vector3();
  #count=0;
  constructor(root:Object3D) {
    this.#mesh.name='Service tools';
    this.#mesh.frustumCulled=false;
    this.#mesh.visible=false;
    this.#mesh.geometry.setAttribute('position',this.#position).setAttribute('color',this.#colors);
    root.add(this.#mesh);
  }
  #point(p:Vector3,color:number){
    const c=colors[color]!;
    this.#position.setXYZ(this.#count,p.x,p.y,p.z);
    this.#colors.setXYZ(this.#count++,c.r,c.g,c.b);
  }
  #band(x:number,y:number,z:number,r:number,R:number,h:number,color:number,n=8,tilt=0,depth=1){
    const sin=Math.sin(tilt),cos=Math.cos(tilt);
    for(let i=0;i<=n;i++){
      const u=Math.sin(tau*i/n),v=Math.cos(tau*i/n);
      this.#c.set(x+r*u*cos,y+r*u*sin,z+r*v*depth);
      this.#d.set(x+R*u*cos-h*sin,y+R*u*sin+h*cos,z+R*v*depth);
      if(i){
        this.#point(this.#a,color);this.#point(this.#c,color);this.#point(this.#d,color);
        this.#point(this.#d,color);this.#point(this.#b,color);this.#point(this.#a,color);
      }
      this.#a.copy(this.#c);this.#b.copy(this.#d);
    }
  }
  #cup(x:number,y:number,z:number,milk:number){
    this.#band(x,y-.045,z,.037,.057,.09,0,10);
    this.#band(x,y+.045,z,.057,.049,-.006,0,10);
    this.#band(x,y+.039,z,.049,0,0,1,10);
    if (milk>0) this.#band(x,y+.04,z,.036*milk,0,0,0,9,0,.75);
  }
  step(action:string,t:number,l:Vector3,r:Vector3,mix:number,target:{x:number;y:number;z:number}|null){
    this.#count=0;
    const pour=Math.sin(Math.PI*mix), x=(l.x+r.x)*.5, y=(l.y+r.y)*.5, z=(l.z+r.z)*.5;
    switch(action){
      case 'cup':case 'coffee':case 'supplies':this.#cup(r.x+.048,r.y,r.z,action==='cup'?1:0);break;
      case 'polish':case 'rinse':
        this.#cup(x,y,z,0);
        if(action==='rinse'&&target&&Math.abs(z-target.z)<.05)
          this.#band(target.x,y+.04,target.z,.006,.008,Math.max(0,target.y-y-.04),4,6);
        break;
      case 'latte':
        this.#cup(l.x-.055,l.y,l.z,mix);
        this.#band(r.x-.038,r.y-.036,r.z,.043,.037,.11,2,10,-pour);
        this.#band(r.x-.038,r.y-.036,r.z,.043,0,0,2,10,-pour);
        if(pour>.68)this.#band(l.x-.047+.01*Math.sin(t*10),l.y+.04,l.z,.003,.006,Math.max(.01,r.y-l.y-.025),0,5);
        break;
      case 'wipe':
        this.#band(r.x,r.y-.026,r.z,.108,.107,.015,0,4,0,.68);
        this.#band(r.x,r.y-.011,r.z,.107,0,.003,6,4,0,.68);break;
      case 'food':case 'water':{
        const food=action==='food', h=food?.21:.17;
        this.#band(x+.06*pour,y-h*.4,z,.086,.071,h,food?5:2,food?4:10,pour*1.18,.85);
        this.#band(x+.06*pour,y-h*.4,z,.086,0,0,0,food?4:10,pour*1.18,.85);
        if(pour>.67){
          const angle=pour*1.18;
          const mouth=x+.06*pour-h*Math.sin(angle)-.071*Math.cos(angle);
          const height=y-.4*h+h*Math.cos(angle)-.071*Math.sin(angle);
          const drop=height-(target?.y??.134);
          if(food){
            for(let i=0;i<9;i++){
              const v=(t*3+i/9)%1,py=height-v*v*drop;
              const px=mouth+.015*Math.sin(2*i),pz=z+.021*Math.cos(3*i);
              this.#band(px,py-.008,pz,0,.009,.008,5,3);
              this.#band(px,py,pz,.009,0,.008,5,3);
            }
          }else this.#band(mouth,height-drop,z,.009,.005,drop,4,6);
        }
        break;
      }
      case 'litter':case 'rake':
        this.#band(r.x,r.y-.118,r.z,.013,.014,.154,3,6);
        this.#band(r.x,r.y-.12,r.z+.035,.06,.071,.039,2,6,0,1.6);
        this.#band(r.x,r.y-.12,r.z+.035,.06,0,.003,3,6,0,1.6);break;
    }
    this.#mesh.visible=this.#count>0;
    if(this.#count){
      this.#mesh.geometry.setDrawRange(0,this.#count);
      this.#position.needsUpdate=this.#colors.needsUpdate=true;
    }
  }
  reset(){this.#mesh.visible=false;}
  dispose(){
    this.#mesh.removeFromParent();this.#mesh.geometry.dispose();this.#mesh.material.dispose();
  }
}
