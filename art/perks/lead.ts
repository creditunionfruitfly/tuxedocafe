import { Vector3 } from 'three';
import row from '../../data/downtown.json' with { type: 'json' };

export const SEGMENTS = 20;
const length = 2.35, step = 1 / 30;
const block = (x:number, z:number, w:number, d:number, h:number) =>
  ({x, z, halfX:w * .5 + .017, halfZ:d * .5 + .017, top:h + .008});
const street = [
  ...row.benches.map(([x,z]) => block(x!,z!, .61,1.76,.89)),
  ...row.lamps.map(x => block(x,-7.16,.25,.25,3.58)),
  ...row.planters.flatMap(([x,z]) => [block(x!,z!,1.17,.91,.82),block(x!,z!, .34,.34,3)]),
];

function collide(p:Vector3) {
  for (let i=0; i<street.length; i++) {
    const b=street[i]!, x=p.x-b.x, z=p.z-b.z;
    const dx=b.halfX-Math.abs(x), dz=b.halfZ-Math.abs(z);
    if (dx<=0 || dz<=0 || p.y>=b.top) continue;
    // Near a bench corner the planter rim slightly overlaps its expanded box.
    // Reject a candidate if it would push the strand back inside a bench.
    const sx=b.x+(x<0?-b.halfX:b.halfX);
    let safeX=true;
    for(let k=0;k<i;k++) {
      const prev=street[k]!;
      if(p.y<prev.top && Math.abs(sx-prev.x)<prev.halfX && Math.abs(p.z-prev.z)<prev.halfZ) safeX=false;
    }
    // Slide to the nearest boundary. A strand resting on a planter can lift
    // free as the hand rises, while low slack winds around its corners.
    if (b.top-p.y < Math.min(safeX?dx:Infinity,dz)) p.y=b.top;
    else if (safeX && dx<dz) p.x=sx;
    else p.z=b.z+(z<0?-b.halfZ:b.halfZ);
  }
}

/** One-way coupling. The endpoints are copies, so the solver cannot pull a resident.
 * Twenty damped links with alternating passes avoid favoring either end. */
export class Lead {
  readonly points = Array.from({ length: SEGMENTS+1 }, () => new Vector3());
  readonly #last = this.points.map(() => new Vector3());
  readonly #delta = new Vector3();
  #carry = 0;
  #ready = false;
  tension = 0;

  reset() { this.#ready=false; this.#carry=0; this.tension=0; }

  // A roughly 6 cm shoulder radius gives a parabolic crown drop of about
  // 8 m⁻¹. Keep the steeper point support for an unattached test lead.
  #contact(ring:Vector3, bx:number, bz:number, axis:number, stance:number, street:boolean, preserveVelocity:boolean) {
    const p=this.points;
    for(let i=1;i<SEGMENTS;i++) {
      const v=p[i]!;
      const before=v.y;
      const x=v.x-ring.x, z=v.z-ring.z;
      const along=axis?Math.min(1,Math.max(0,(x*bx+z*bz)/axis)):0;
      const radial=(x-along*bx)**2+(z-along*bz)**2;
      const support=ring.y+stance*along+.022*along-(axis?8:14)*radial;
      v.y=Math.max(.006,support,v.y);
      if(street) collide(v);
      if(preserveVelocity) this.#last[i]!.y+=v.y-before;
    }
  }

  update(dt:number, ring:Vector3, grip:Vector3, street:boolean, rump?:Vector3) {
    const p=this.points, prior=this.#last;
    // Gather surplus tape at the handle when kneeling. Leave a soft hanging
    // bight while keeping loose coils clear of the paws.
    const span=ring.distanceTo(grip);
    const bx=(rump?.x??ring.x)-ring.x, bz=(rump?.z??ring.z)-ring.z, axis=bx*bx+bz*bz;
    const stance=(rump?.y??ring.y)-ring.y;
    const rest=Math.min(length,span+.018+span*.068)/SEGMENTS;
    if (!this.#ready || ring.distanceToSquared(p[0]!)>1 || grip.distanceToSquared(p[SEGMENTS]!)>1) {
      for(let i=0; i<=SEGMENTS; i++) {
        const v=p[i]!.lerpVectors(ring,grip,i/SEGMENTS);
        v.y=Math.max(.006,v.y-.17*span*Math.sin(Math.PI*i/SEGMENTS));
        if(street && i && i!==SEGMENTS) collide(v);
        prior[i]!.copy(v);
      }
      this.#ready=true;
    }
    p[0]!.copy(ring); p[SEGMENTS]!.copy(grip);
    this.#carry+=Math.min(dt,.1);
    const d=this.#delta;
    // Rendering may advance the anchors before another fixed step. Correct
    // contact on those frames without adding velocity to the next step.
    if(rump && this.#carry<step) this.#contact(ring,bx,bz,axis,stance,street,true);
    while(this.#carry>=step) {
      this.#carry-=step;
      for(let i=1;i<SEGMENTS;i++) {
        const v=p[i]!, prev=prior[i]!;
        d.subVectors(v,prev).multiplyScalar(v.y<=.006 ? .66 : .971);
        prev.copy(v); v.add(d); v.y-=9.81*step*step;
      }
      for(let pass=0;pass<16;pass++) {
        for(let j=0;j<SEGMENTS;j++) {
          const i=pass%2 ? SEGMENTS-1-j : j;
          const a=p[i]!, b=p[i+1]!, dist=d.subVectors(b,a).length();
          if (dist<1e-8) continue;
          d.multiplyScalar((dist-rest)/dist * (i===0 || i===SEGMENTS-1 ? 1 : .5));
          if(i) a.add(d);
          if(i+1<SEGMENTS) b.sub(d);
        }
        this.#contact(ring,bx,bz,axis,stance,street,false);
      }
    }
    // Horizontal arc length includes wrapped corners while ignoring vertical sag.
    let arc=0;
    for(let i=1;i<=SEGMENTS;i++) {
      const a=p[i-1]!, b=p[i]!;
      arc+=Math.sqrt((a.x-b.x)**2+(a.z-b.z)**2);
    }
    const taut=Math.hypot(arc,ring.y-grip.y);
    this.tension=Math.min(1,Math.max(0,(taut-length+.41)/.41));
  }
}
