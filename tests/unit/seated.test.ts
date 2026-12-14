import { expect,it,vi } from 'vitest';
import { Group, Mesh, PerspectiveCamera, Scene } from 'three';
import { gesture,seatBlink,Seated } from '../../src/scenes/seated.ts';
import economy from '../../data/economy.json' with {type:'json'};
import layout from '../../data/cafe-layout.json' with {type:'json'};

it('repeats the sip sequence and honors reduced motion on every blink',()=>{
  for(let t=0;t<180;t+=.25){
    expect(gesture(t)).toBe(gesture(t+economy.perks.coffee.durationSeconds));
    expect(seatBlink(t,true,true)).toBe(0);
    expect(seatBlink(t,false,true)).toBeLessThanOrEqual(1);
  }
  expect(seatBlink(6.6,false,true)).toBe(1);
  expect(seatBlink(6.6,false,false)).toBe(0);
});

it('animates only the selected cup, returns it when standing and releases its resources',()=>{
  // Keep Three geometry and object parenting real. Pixel appearance is verified by the browser test.
  const gradient={addColorStop:vi.fn()},ctx=new Proxy({}, {get:()=>()=>gradient});
  const lids={hidden:true};
  vi.stubGlobal('document',{body:{dataset:{}},createElement:()=>({getContext:()=>ctx}),querySelector:()=>lids});
  try {
    const camera=new PerspectiveCamera(),scene=new Scene(),settings={leftHanded:false,reducedMotion:false};
    const view=new Seated({camera,scene,handModel:new Group(),clips:[],settings,lightHand:()=>{}});
    const tray=scene.getObjectByName('cappuccino-1')!,cup=tray.children[1] as Mesh,stand=tray.children[0]!;
    const table2=scene.getObjectByName('cappuccino-2')!,book=scene.getObjectByName('quiet-hours')!;
    const rest=cup.position.clone(),release=vi.fn();
    cup.geometry.addEventListener('dispose',release);
    view.enter('table-1');view.step(6.4);view.render(camera,1.78);
    expect(view.sipping).toBe(true);expect(view.lap!.x).toBeCloseTo(layout.tables[0]!.x-.86);
    expect(cup.position.y).toBeGreaterThan(.2);expect(cup.rotation.x).toBeGreaterThan(.2);
    expect(stand.position.length()).toBe(0);expect(table2.children[1]!.position).toEqual(rest);
    view.step(180);expect(view.active).toBe(true);expect(view.sipping).toBe(true);
    view.lapOccupied=true;view.step(7);view.render(camera,1.78);expect(camera.rotation.x).toBeLessThan(-1);
    expect(scene.getObjectByName('lap-throw')!.visible).toBe(true);
    view.exit();expect(cup.position).toEqual(rest);expect(view.lap).toBeNull();expect(lids.hidden).toBe(true);
    settings.leftHanded=true;view.enter('table-2');view.step(4);view.render(camera,1.78);
    expect(table2.scale.x).toBe(-1);expect(view.lap!.x).toBeCloseTo(layout.tables[1]!.x+.86);
    settings.reducedMotion=true;view.enter('sofa');view.step(1);view.render(camera,1.78);
    const pose=book.position.clone();
    view.step(190);view.render(camera,1.78);
    expect(book.position).toEqual(pose);expect(book.visible).toBe(true);expect(view.lap).toBeNull();
    expect(view.blink).toBe(0);expect(view.sipping).toBe(false);
    view.dispose();expect(scene.children).toHaveLength(0);expect(camera.userData.seated).toBe(false);
    expect(release).toHaveBeenCalledOnce();
  }finally{vi.unstubAllGlobals();}
});
