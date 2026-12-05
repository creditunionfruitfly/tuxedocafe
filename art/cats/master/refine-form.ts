import type {Anatomy} from './anatomy.ts';
import {smoothstep} from './sdf.ts';

// Compact falloff: exactly stationary at and beyond the support boundary.
function lobe(x: number, y: number, z: number) {
  const r = Math.max(0, 1 - x*x - y*y - z*z);
  return r*r*r;
}

/** Local rest-surface corrections in metres, sampled identically at every seam copy. */
export function refineForm(reference: Float64Array, cat: Anatomy, lod: number) {
  const result = reference.slice();
  for (let i = 0; i < reference.length; i += 3) {
    const x = reference[i]!, y = reference[i+1]!, z = reference[i+2]!;
    const side = Math.abs(x);
    // Redistribute the proud dewlap into the keel and the lateral pectorals.
    const throat = lobe(x/.048, (y-.211)/.061, (z-.181)/.045);
    const sternum = lobe(x/.037, (y-.185)/.043, (z-.152)/.041);
    const axilla = lobe((side-.029)/.030, (y-.171)/.054, (z-.111)/.044);
    result[i+2] = result[i+2]! + -.014*throat + .0035*sternum;
    const pectoral = lobe((side-.041)/.050, (y-.216)/.100, (z-.106)/.090);
    result[i] = result[i]! + x*(.10*sternum + .070*axilla + .040*pectoral);
    result[i+1] = result[i+1]! + .0035*lobe(x/.041, (y-.153)/.034, (z-.119)/.038);

    // The original hamstring egg terminates in a pendant lobe. Raise its
    // lower rear pole; retain the mass over the femur and caudal thigh.
    const underRump = lobe((side-.025)/.039, (y-.160)/.058, (z+.206)/.045);
    const thigh = lobe((side-.044)/.032, (y-.201)/.067, (z+.170)/.056);
    result[i+1] = result[i+1]! + .013*underRump;
    result[i+2] = result[i+2]! + .004*underRump;
    const outerHip = lobe((side-.048)/.045, (y-.225)/.095, (z+.158)/.080);
    result[i] = result[i]! + x*(.060*thigh + .028*outerHip);

    // The original nose leather, sockets and lower chin stay stationary.
    // Give both halves of the closed lip the same shallow front/back relief.
    const leatherClearance = smoothstep(.001, .003, cat.labels.noseLeather!.eval(x,y,z));
    const face = smoothstep(.230, .242, z)*leatherClearance;
    if (face === 0) continue;
    const lip = cat.mouth.slitY(x,z);
    const pad = lobe((side-.0085)/.010, (y-lip-.0061)/.0095, (z-.244)/.019);
    result[i] = result[i]! + x*.11*face*pad;
    result[i+2] = result[i+2]! + .0022*face*pad;
    // Bring the opposed surfaces close without reversing their order. Pitch
    // the short lip shelf downward toward the muzzle so its upper rim
    // occludes the oral lining at rest. The jaw joint still opens it.
    const lipMargin = y-lip;
    const contact = (lod === 2 ? 0 : 1)*smoothstep(.229,.238,z)*(1-smoothstep(.009,.014,side));
    const near = Math.exp(-((lipMargin/.0027)**2));
    const edge = smoothstep(.239,.247,z);
    result[i+1] = result[i+1]! - contact*near*(.42*lipMargin+.000325*edge);
    const detail = lod === 0 ? 1 : lod === 1 ? .55 : 0;
    const philtrum = lobe(x/.0030, (y-lip-.0063)/.0075, (z-.246)/.012);
    const crease = lobe((side-.006)/.009, (y-lip)/.0024, (z-.245)/.014);
    result[i+2] = result[i+2]! - detail*face*(.0010*philtrum + .00070*crease);
  }
  return result;
}
