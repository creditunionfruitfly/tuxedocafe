import { Vector3, type Object3D, type PerspectiveCamera } from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export const details = ['turntable','elevated','underside','face','eyes','muzzle','ears','paws','coat','tail'] as const;

/** Local coordinates in metres. The sockets follow the kitten stance and cheek scale. */
export function inspectionView(camera: PerspectiveCamera, controls: OrbitControls, root: Object3D, view: string, angle: number) {
  const center = controls.target, unit = root.scale.x, v = new Vector3();
  root.updateMatrixWorld(true);
  const left = root.getObjectByName('eye_L')!, right = root.getObjectByName('eye_R')!;
  left.getWorldPosition(center).lerp(right.getWorldPosition(v), .5);
  let radius = .19;
  v.set(.18,.07,1);
  switch (view) {
    case 'face': break;
    case 'eyes': radius = .085; v.set(0,.04,1); break;
    case 'muzzle': center.y -= .023*unit; radius = .10; v.set(.26,-.18,1); break;
    case 'ears': center.y += .041*unit; radius = .128; v.set(.4,.45,1); break;
    case 'paws':
      center.set(0,.034*unit,0);center.z = root.getObjectByName('front_L_paw')!.getWorldPosition(v).z;
      radius = .17; v.set(.4,.4,1); break;
    case 'coat': center.set(0,.22*unit,0); radius = .32; v.set(1,.32,.04); break;
    case 'tail': center.set(0,.19*unit,-.285*unit); radius = .42; v.set(1,.16,-.36); break;
    default: {
      center.set(0,.188*unit,-.062*unit);
      const yaw = angle*Math.PI/180;
      v.set(Math.sin(yaw),view==='elevated'?2:view==='underside'?-2:.18,Math.cos(yaw));
      radius = .76;
    }
  }
  const distance = unit * radius * Math.max(1,1.27*innerHeight/innerWidth);
  controls.minDistance=.035*unit;controls.maxDistance=4;
  camera.position.copy(center).addScaledVector(v.normalize(),distance);
  controls.update();
}

export const streetViews = {
  east: [-6,1.53,-6.7, 8,2.38,-12.3], west: [6,1.53,-6.65, -7,2.25,-13.4],
  cafe: [1.55,1.52,-6.65, 0,2.18,.1], shops: [4,1.62,-6.95, 2,2.45,-19],
  courtyard: [0,1.36,-1.1, .4,1.93,-9.3],
} as const;
export function streetView(view: string | null) {
  return view && Object.hasOwn(streetViews,view) ? streetViews[view as keyof typeof streetViews] : streetViews.east;
}
export function reviewHour(value:string|null) {
  const hhmm = /^(\d{1,2}):([0-5]\d)$/.exec(value??'');
  return hhmm && Number(hhmm[1])<24 ? Number(hhmm[1])+Number(hhmm[2])/60 : 12;
}

export function selector(title:string, choices:readonly string[], selected:string, change:(value:string)=>void) {
  const select=document.createElement('select');
  select.setAttribute('aria-label',title);
  for (const value of choices) select.add(new Option(value,value,false,value===selected));
  select.addEventListener('change',()=>change(select.value));
  return select;
}
