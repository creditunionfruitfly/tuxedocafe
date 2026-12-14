import {
  AnimationMixer, Group, Mesh, MeshStandardMaterial, SkinnedMesh, Sprite, Texture, Vector3,
  type AnimationClip, type Object3D, type PerspectiveCamera, type Scene,
} from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Settings } from '../input/settings.ts';
import type { Seat } from '../economy/cafe.ts';
import layout from '../../data/cafe-layout.json' with { type:'json' };
import economy from '../../data/economy.json' with { type:'json' };
import { coffeeService, lapThrow, openBook } from './seated-props.ts';

type Options={
  scene:Scene;camera:PerspectiveCamera;settings:Pick<Settings,'reducedMotion'|'leftHanded'>;
  handModel:Object3D;clips:readonly AnimationClip[];lightHand:(node:Object3D)=>void;
};
function ease(t:number) {
  const x=Math.min(1,Math.max(0,t));return x*x*(3-2*x);
}
const pulse=(t:number,a:number,b:number,c:number,d:number)=>ease((t-a)/(b-a))*(1-ease((t-c)/(d-c)));
const period=economy.perks.coffee.durationSeconds;
const sips=[0,16,41,60,90,112,133,160];
/** Timings are tied to active visit time, independent of the display refresh rate. */
export function gesture(seconds:number){
  const t=seconds%period;
  for(let i=sips.length-1;i>=0;i--)if(t>=sips[i]!)return t-sips[i]!;
  return t;
}
export function seatBlink(seconds:number,reduced:boolean,coffee:boolean) {
  if(reduced)return 0;
  const blink=seconds%21;
  return Math.max(1-ease((seconds-.12)/.32),pulse(blink,5.1,5.2,5.23,5.37),
    pulse(blink,9.8,9.92,9.98,10.14),pulse(blink,17,17.09,17.11,17.28),
    coffee?pulse(gesture(seconds),6.35,6.52,6.81,7.18):0);
}
function pose(hand:Object3D,clips:readonly AnimationClip[],name:string) {
  const clip=clips.find(x=>x.name===name);
  if(!clip)return;
  const mixer=new AnimationMixer(hand);mixer.clipAction(clip).play();mixer.update(.2);
}
export class Seated {
  private settings:Options['settings'];
  private camera:PerspectiveCamera;
  private clips:Options['clips'];
  private station:Seat|null=null;
  private tables:Group[];
  private book=openBook();
  private blanket=lapThrow();
  private root=new Group();
  private left: Object3D;
  private right: Object3D;
  private clock=0;
  private lastClock=0;
  private eye=new Vector3();
  private lapPoint=new Vector3();
  private lookDown=0;
  lapOccupied=false;
  private lids=document.querySelector<HTMLElement>('#cat-eyelids');
  focus=.5;
  constructor({scene,camera,settings,handModel,clips,lightHand}:Options) {
    this.camera=camera;this.settings=settings;this.clips=clips;
    const tray=coffeeService();
    this.tables=layout.tables.map(({x,z},i)=>{
      const table=i?tray.clone():tray;
      if(i){
        const vapor=table.children[1]!.children[1] as Sprite;
        vapor.material=vapor.material.clone();
      }
      const facing=i?1:-1;
      table.position.set(x+.411*facing,layout.tableHeight,z);table.rotation.y=facing*Math.PI/2;
      table.name='cappuccino-'+(i+1);this.root.add(table);return table;
    });
    this.book.name='quiet-hours';this.book.visible=false;
    this.blanket.visible=false;this.blanket.name='lap-throw';
    this.root.add(this.book,this.blanket);lightHand(this.root);scene.add(this.root);
    // The hand meshes borrow the profile's materials and skin weights. Only
    // their bone transforms and the GPU bone textures are private to this view.
    this.left=clone(handModel);this.right=clone(handModel);
    this.left.visible=this.right.visible=false;
    this.root.add(this.left,this.right);
    // Mirror the assembly as a whole so the hand always stays with the handle.
    pose(this.left,clips,'hand.relaxed');
  }
  get active(){return !!this.station;}
  get lap(){return this.station&&this.station!=='sofa'?this.lapPoint:null;}
  get blink(){return this.active?seatBlink(this.clock,this.settings.reducedMotion,this.station!=='sofa'):0;}
  get sipping(){const t=gesture(this.clock);return !!this.lap&&t>=6.1&&t<7.2;}
  enter(seat:Seat) {
    if(this.active)this.exit();
    this.station=seat;this.clock=this.lastClock=0;
    const read=seat==='sofa';
    this.camera.userData.seated=true;
    if(this.lids)this.lids.hidden=false;
    this.book.visible=this.left.visible=read;
    this.right.visible=true;
    document.body.dataset.seatPhase='settling';
    pose(this.right,this.clips,read?'hand.relaxed':'hand.cup');
    if(read) {
      this.eye.set(layout.sofa.x+.52,layout.sofa.seat+.68,layout.sofa.z+.05);
      this.book.add(this.left,this.right);
      for(const hand of [this.left,this.right]){
        const side=hand===this.left?-1:1;
        hand.position.set(.207*side,-.092,.053);hand.scale.set(side,1,-1);
        hand.rotation.set(.45,.24*side,-1.35*side,'YXZ');
      }
    }else{
      const i=seat==='table-1'?0:1,table=layout.tables[i]!;
      const side=i?1:-1;
      this.eye.set(table.x+.95*side,1.165,table.z);
      this.lapPoint.set(table.x+.86*side,.575,table.z);
      this.blanket.position.copy(this.lapPoint);this.blanket.rotation.y=side*Math.PI/2;
      this.tables[i]!.children[1]!.add(this.right);
      this.right.scale.set(1,1,-1);
      // Support the handle from beneath, keeping the little finger tucked in.
      this.right.getObjectByName('little_1')?.rotateY(-.19);
      this.right.getObjectByName('little_2')?.rotateX(.22);
    }
    this.animateTables();
  }
  exit(){
    this.camera.userData.seated=false;
    if(this.lids)this.lids.hidden=true;
    this.root.add(this.left,this.right);
    this.blanket.visible=this.book.visible=this.left.visible=this.right.visible=false;
    this.station=null;this.clock=this.lastClock=0;
    this.lookDown=0;this.lapOccupied=false;
    delete document.body.dataset.seatPhase;
    this.animateTables();
  }
  step(dt:number){
    this.lastClock=this.clock;
    this.clock+=dt;
    const g=gesture(this.clock);
    // During pauses between sips, follow a resident who has settled on the lap.
    const looking=this.lapOccupied&&!this.settings.reducedMotion&&g>12;
    this.lookDown=Math.max(0,Math.min(1,this.lookDown+(looking?.87:-1.17)*dt));
    if(!this.active)this.animateTables();
  }
  private animateTables(seconds=this.clock){
    const side=this.settings.leftHanded?-1:1;
    for(let i=0;i<this.tables.length;i++){
      const tray=this.tables[i]!, cup=tray.children[1]!, drink=cup.children[0]!, plume=cup.children[1] as Sprite;
      const held=this.station===(i?'table-2':'table-1');
      const t=held?gesture(seconds):0;
      const lift=pulse(t,1.65,3.94,9.1,11.4),sip=pulse(t,4.72,6.26,7.14,8.82);
      const grip=pulse(t,.55,1.53,11.56,12.66);
      const breath=this.settings.reducedMotion?0:Math.sin(seconds*1.6);
      tray.scale.x=side;
      cup.position.set(.037*lift-.032*sip,.006+(.147+.003*breath)*lift+.069*sip,.222*lift+.182*sip);
      cup.rotation.x=.047*lift+.25*sip;
      // Counter-rotate the crema under gravity, lowering it to the near rim as the cup tips.
      drink.rotation.x=-cup.rotation.x;
      drink.position.y=.086-.012*sip;
      plume.position.set(.008*breath,.17+.009*Math.sin(seconds*2+i),-.04*sip);
      plume.material.rotation=.085*Math.sin(seconds*1.3+i);
      plume.material.opacity=.38-.33*sip;
      if(held) {
        this.right.position.set(.178+.17*(1-grip),.035+.033*(1-grip),.056+.213*(1-grip));
        this.right.rotation.set(.078,.46,-1.48,'YXZ');
      }
    }
  }
  render(camera:PerspectiveCamera,aspect:number,alpha=1){
    if(!this.station)return;
    const t=this.lastClock+(this.clock-this.lastClock)*alpha, reduced=this.settings.reducedMotion;
    this.animateTables(t);
    const read=this.station==='sofa',breath=reduced?0:Math.sin(t*1.58);
    const settle=reduced?0:1-ease((t-.15)/.86);
    const glance=reduced?0:pulse(t%23,13,14.8,17.2,19.4);
    const yaw=read?Math.PI:(this.station==='table-1'?-1:1)*Math.PI/2,down=ease(this.lookDown);
    this.blanket.visible=!read&&(this.lapOccupied||down>0);
    camera.position.copy(this.eye);camera.position.y+=.0032*breath+.075*settle;
    camera.position.x+=.073*Math.sin(yaw)*down;
    camera.rotation.set((read?-.28:-.342)+.006*breath+(read?.048:.104)*glance-.06*settle-.825*down,yaw+.045*glance,0,'YXZ');
    camera.aspect=aspect;camera.updateProjectionMatrix();camera.updateMatrixWorld();
    if(read){
      this.book.position.set(.004*breath,-.113-.018*glance-.16*settle,.38+.006*breath).add(this.eye);
      this.book.rotation.set(-.659+.018*breath-.1*glance,Math.PI,.012*breath,'YXZ');
      this.focus=.425;
    }else {
      const g=gesture(t);
      this.focus=.59-.26*pulse(g,1.65,3.94,9.1,11.4)-.186*pulse(g,4.72,6.26,7.14,8.82);
    }
    const phase=t<1.1?'settling':read?'reading':this.sipping?'sipping':down>.5?'lap':this.focus<.4?'lifted':'resting';
    if(document.body.dataset.seatPhase!==phase)document.body.dataset.seatPhase=phase;
  }
  dispose(){
    this.exit();this.root.removeFromParent();
    for(const hand of [this.left,this.right]){
      hand.removeFromParent();
      hand.traverse(node=>{if(node instanceof SkinnedMesh)node.skeleton.dispose();});
    }
    const resources=new Set<{dispose():void}>();
    this.root.traverse(node=>{
      if(node instanceof Mesh)resources.add(node.geometry);
      if(node instanceof Sprite||node instanceof Mesh&&node.material instanceof MeshStandardMaterial){
        resources.add(node.material);
        if(node.material.map instanceof Texture)resources.add(node.material.map);
      }
    });
    for(const item of resources)item.dispose();
  }
}
