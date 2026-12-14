import spec from '../../data/behavior.json' with {type:'json'};
import layout from '../../data/cafe-layout.json' with {type:'json'};

// Resolve entrances from the same authored coordinates that drive collision and the mesh.
const sofa=layout.sofaApproach;
export const behavior={
  ...spec,
  litter:layout.trays.map(({x,z})=>({x,z,yaw:Math.PI/2,from:{x:x-layout.trayApproach,z}})),
  perches:spec.perches.map(p=>p.id==='banquette'?{...p,from:{x:sofa.x,z:sofa.z},x:sofa.x,y:layout.sofa.seat,z:sofa.landingZ}:p),
};
