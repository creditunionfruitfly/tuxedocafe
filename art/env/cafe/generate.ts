import layout from '../../../data/cafe-layout.json' with { type: 'json' };
import { Document } from '@gltf-transform/core';
import { BoxGeometry, Float32BufferAttribute, CylinderGeometry, SphereGeometry, TorusGeometry, BufferGeometry, Vector3, Quaternion,
  LatheGeometry, Vector2, Shape, ExtrudeGeometry, CatmullRomCurve3, TubeGeometry, CurvePath, LineCurve3, CubicBezierCurve3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { primitive, saveAsset } from '../../../tools/art/gltf.ts';
import { ASSET_TRIANGLE_CAPS } from '../../../tools/art/triangle-budgets.ts';
import { createCafeMaterials, applySurfaceUV } from '../../../tools/art/materials.ts';
import { applyCafeLightBake } from '../../../tools/art/bake-cafe.ts';
import { assertContact, assertEnclosed, assertPostUnderDeck, assertSurfaceUV } from './geometry-qa.ts';

type P = [number, number, number];
const palette = {
  pine: [.84, .75, .65], plaster: [0.92, .875, .78], oak: [.54, .34, .19], oakLight: [.65, .45, .28],
  oakPale: [.72, .52, .34], oakDark: [.41, .25, .15], lagoon: [.055, .28, .26],
  teal: [.10, .43, .39], brass: [.63, .46, .22], cream: [.97, .94, .85],
  charcoal: [.075, .095, .09], terracotta: [.63, .26, .15], leaf: [.15, .34, .14],
  leafLight: [.34, .48, .19], sky: [.62, .79, .82], glass: [.35, .62, .61],
  coffee: [.16, .065, .03], pastry: [.7, .43, .17], light: [1, .86, .57], rug: [.68, .70, .54],
  sisal: [.77, .67, .49], stone: [.86, .84, .76],
  paintLagoon: [.055, .28, .26], paintTeal: [.10, .43, .39],
} satisfies Record<string, P>;
type Color = keyof typeof palette;

export async function makeCafe() {
  const doc = new Document();
  doc.createBuffer();
  const scene = doc.createScene('Tuxedo Cafe · conservatory');
  const materials = await createCafeMaterials(doc);
  const groups = new Map<string, Map<Color, BufferGeometry[]>>();
  const { sofa, counter, tap: faucet, bin, scoop } = layout;
  let group = 'architecture';
  const add = (geo: BufferGeometry, color: Color, pos: P, rot: P = [0, 0, 0]) => {
    if (geo.index) { const expanded = geo.toNonIndexed(); geo.dispose(); geo = expanded; }
    applySurfaceUV(geo, color);
    assertSurfaceUV(`${group}/${color}`, geo);
    geo.rotateX(rot[0]); geo.rotateY(rot[1]); geo.rotateZ(rot[2]); geo.translate(...pos);
    if (!groups.has(group)) groups.set(group, new Map());
    const map = groups.get(group)!;
    if (!map.has(color)) map.set(color, []);
    map.get(color)!.push(geo);
    return geo;
  };
  const box = (size: P, color: Color, pos: P, round = 0, rot: P = [0, 0, 0]) =>
    add(round ? new RoundedBoxGeometry(...size, 2, round) : new BoxGeometry(...size), color, pos, rot);
  const cyl = (r: number, h: number, color: Color, pos: P, rt = r, rot: P = [0, 0, 0]) =>
    add(new CylinderGeometry(rt, r, h, r >= .25 ? 64 : r >= .07 ? 32 : 20), color, pos, rot);
  const ball = (size: P, color: Color, pos: P, rot: P = [0, 0, 0]) => {
    const geo = new SphereGeometry(1, 20, 12); geo.scale(...size); return add(geo, color, pos, rot);
  };
  const ring = (r: number, tube: number, color: Color, pos: P, rot: P = [Math.PI / 2, 0, 0], arc = Math.PI * 2) =>
    add(new TorusGeometry(r, tube, 8, r > .1 ? 48 : 24, arc), color, pos, rot);
  const beam = (a: P, b: P, radius: number, color: Color) => {
    const start = new Vector3(...a), end = new Vector3(...b), direction = end.clone().sub(start);
    const geo = new CylinderGeometry(radius, radius, direction.length(), 16);
    geo.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize()));
    return add(geo, color, start.add(end).multiplyScalar(.5).toArray() as P);
  };
  const taperedBough = (a: P, b: P, base: number, tip: number, color: Color, sides = 5) => {
    const start = new Vector3(...a), end = new Vector3(...b), direction = end.clone().sub(start);
    const geo = new CylinderGeometry(tip, base, direction.length(), sides, 1);
    geo.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize()));
    add(geo, color, start.add(end).multiplyScalar(.5).toArray() as P);
  };

  // Long growth rings run towards the glazing. Each board has a 1mm chamfer
  // and a different UV origin, so adjacent plank ends and grain never line up.
  box([10, .1, 8], 'oak', [0, -.08, -1]);
  for (let i = 0; i < 50; i++) {
    const x = -4.9 + i * .2;
    let start = -5;
    for (let j = 0; start < 3; j++) {
      const end = Math.min(3, start + (j === 0 ? .65 + i * .87 % 1.85 : 2.46 + (.31 * i + j * .29) % .62));
      const z = (start + end) / 2, half = (end - start) * .5;
      const board = new BufferGeometry(), points: number[] = [];
      const corner = (k: number, edge = false): P => [(k % 4 < 2 ? -1 : 1) * (edge ? .1 : .0988),
        edge ? -.001 : 0, (k % 4 === 1 || k % 4 === 2 ? 1 : -1) * (edge ? half : half - .001)];
      points.push(...corner(0), ...corner(1), ...corner(2), ...corner(0), ...corner(2), ...corner(3));
      for (let k = 0; k < 4; k++) points.push(...corner(k), ...corner(k, true), ...corner(k + 1, true),
        ...corner(k), ...corner(k + 1, true), ...corner(k + 1));
      board.setAttribute('position', new Float32BufferAttribute(points, 3));
      board.computeVertexNormals();
      const uv = add(board, 'pine', [x, 0, z]).getAttribute('uv');
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) + (i * .27 + j * .61) % 1,
        uv.getY(k) + (i * .39 + j * .33) % 1);
      start = end;
    }
  }
  box([.16, 3.35, 8.1], 'plaster', [-5.03, 1.65, -1]);
  box([.16, 3.35, 8.1], 'plaster', [5.03, 1.65, -1]);
  // The bar's back wall is recessed. Full-height returns keep the staff aisle
  // separate from the courtyard and clear of the window's jamb.
  box([5.25, .85, .16], 'plaster', [2.375, .41, -5]);
  box([5.25, .55, .16], 'plaster', [2.375, 3.08, -5]);
  box([4.87, 3.35, .16], 'plaster', [-2.64, 1.65, -6.52]);
  for (const x of [-5.03, -.26]) box([.16, 3.35, 1.6], 'plaster', [x, 1.65, -5.72]);
  box([4.8, .12, 1.54], 'cream', [-2.63, 3.38, -5.80]);
  box([4.8, .1, 1.5], 'stone', [-2.63, -.05, -5.75]);
  box([.24, 2.01, .16], 'plaster', [-.09, 1.82, -5]);
  box([.94, 2.01, .16], 'plaster', [4.54, 1.82, -5]);
  box([10, .12, 8.1], 'cream', [0, 3.38, -1]);
  box([12, 4, .03], 'sky', [0, 1.9, -8.8]);
  box([5.3, .04, 3], 'plaster', [2.35, -.02, -6.5]);
  box([7, .65, .16], 'oakPale', [1.5, .325, -8]);
  for (const x of [.05, 2.05, 4.05]) {
    box([.07, 2, .22], 'oakDark', [x, 1.82, -4.98]);
    if (x > 4) continue;
    box([2.04, .08, .22], 'oakDark', [x + 1, .85, -4.98]);
    box([2.04, .08, .22], 'oakDark', [x + 1, 2.8, -4.98]);
  }
  box([4.12, .10, .5], 'oakLight', [2.05, .82, -4.8], .025);
  for (const x of [-4.95, 4.95]) {
    box([.09, .18, 8], 'oakDark', [x, .09, -1]);
    box([.1, .035, 8], 'brass', [x, .95, -1]);
  }
  for (let z = -4.8; z < 3; z += .48) box([.065, 1.0, .035], 'oakLight', [-4.93, .5, z]);
  for (let x = -4.8; x < 5; x += .65) box([.075, .10, 8], 'oakLight', [x, 3.25, -1]);
  // The entrance now shares the static atlas.
  group = 'entry';
  for (const side of [-1, 1]) {
    box([4.51, 3.35, .16], 'plaster', [side * 2.855, 1.65, 3.03]);
    box([4.215, .18, .09], 'oakDark', [side * 2.7975, .09, 2.905]);
    box([4.215, .035, .1], 'brass', [side * 2.7975, .95, 2.9]);
    box([.09, 2.3, .22], 'oakDark', [side * .645, 1.15, 3.03]);
  }
  box([1.2, 1.1, .16], 'plaster', [0, 2.775, 3.03]);
  box([1.38, .09, .22], 'oakDark', [0, 2.27, 3.03]);
  const door = box([1.2, 2.22, .05], 'oak', [0, 1.11, 3.0]);
  box([.78, 1.18, .02], 'oakDark', [0, 1.5, 2.966]);
  box([.7, 1.1, .02], 'glass', [0, 1.5, 2.956]);
  const handle = cyl(.02, .05, 'brass', [.42, 1.05, 2.955], .02, [Math.PI / 2, 0, 0]);
  assertContact('entry door/handle', door, handle);
  cyl(.016, .2, 'brass', [.42, 1.05, 2.93], .016, [0, 0, Math.PI / 2]);
  // Chalk menu board and coat rail keep the far side of the room readable.
  box([1.1, .8, .05], 'oakDark', [-2.6, 1.6, 2.925]);
  box([1.0, .7, .02], 'charcoal', [-2.6, 1.6, 2.89]);
  for (let i = 0; i < 4; i++) box([.6 - i * .08, .02, .005], 'plaster', [-2.6, 1.82 - i * .13, 2.878]);
  const rail = box([1.2, .12, .03], 'oak', [2.6, 1.75, 2.935]);
  for (const x of [2.15, 2.45, 2.75, 3.05]) {
    const hook = beam([x, 1.75, 2.925], [x, 1.8, 2.85], .012, 'brass');
    assertContact('entry coat hook/rail', rail, hook);
    ball([.022, .022, .022], 'brass', [x, 1.8, 2.85]);
  }
  group = 'architecture';
  // Upholstered plinth, plump cushions and contrasting welt cord.
  const {x: sx, z: sz, width: sw, depth: sd, seat} = sofa;
  const welt = (width: number, depth: number, pos: P, pitch = 0) => {
    const path: Vector3[] = [];
    for (let i = 0; i < 4; i++) for (let j = 0; j <= 5; j++) {
      const a = (i + j / 5) * Math.PI / 2;
      path.push(new Vector3((i === 0 || i === 3 ? 1 : -1) * (width / 2 - .055) + .055 * Math.cos(a),
        0, (i < 2 ? 1 : -1) * (depth / 2 - .055) + .055 * Math.sin(a)));
    }
    add(new TubeGeometry(new CatmullRomCurve3(path, true), 64, .0045, 5, true), 'lagoon', pos, [pitch, 0, 0]);
  };
  const base = box([sw, .21, sd], 'lagoon', [sx, .225, sz], .06);
  box([sw - .06, .065, sd - .065], 'oakDark', [sx, .115, sz], .024);
  const back = box([sw, .74, .16], 'lagoon', [sx, .62, sz - .36], .069);
  assertContact('sofa back/base', base, back);
  const cushionWidth = (sw - .34) / 3;
  for (const i of [-1, 0, 1]) {
    const x = sx + i * cushionWidth;
    const cushion = box([cushionWidth, .17, .69], 'teal', [x, seat - .085, sz + .115], .077);
    welt(cushionWidth - .014, .676, [x, seat - .052, sz + .115]);
    const pillow = box([cushionWidth, .64, .21], 'teal', [x, .74, sz - .186], .09, [-.13, 0, 0]);
    welt(cushionWidth - .016, .621, [x, .746, sz - .149], Math.PI / 2 - .13);
    assertContact('sofa seat/base', cushion, base); assertContact('sofa pillow/back', pillow, back);
  }
  for (const side of [-1, 1]) {
    box([.19, .47, .86], 'lagoon', [sx + side * (sw / 2 - .085), .445, sz + .018], .079);
    box([.20, .115, .85], 'teal', [sx + side * (sw / 2 - .085), .669, sz + .025], .055);
    for (const end of [-1, 1]) {
      const x = sx + side * (sw / 2 - .155), z = sz + end * .34;
      cyl(.035, .12, 'oakDark', [x, .06, z], .055);
      cyl(.038, .03, 'brass', [x, .015, z]);
    }
  }
  // Slabs surround a true opening over a recessed basin.
  const { x: bx, z: bz, width: bw, height: top, depth: bd } = counter;
  const { x: fx, z: fz, y: fy, base: basin } = faucet;
  box([bw - .16, top - .14, bd - .16], 'paintLagoon', [bx, (top - .14) / 2, bz], .045);
  for (let x = -4.52; x < bx + bw / 2 - .11; x += .10) cyl(.037, .82, 'oakLight', [x, .48, bz + .46]);
  box([bw - .11, .03, .025], 'brass', [bx, .19, bz + .505]);
  const slab = (x0: number, x1: number, z0: number, z1: number) =>
    box([x1 - x0, .14, z1 - z0], 'stone', [(x0 + x1) / 2, top - .07, (z0 + z1) / 2], .006);
  slab(bx - bw / 2, fx - .31, bz - bd / 2, bz + bd / 2);
  slab(fx + .31, bx + bw / 2, bz - bd / 2, bz + bd / 2);
  slab(fx - .31, fx + .31, bz - bd / 2, fz - .25);
  slab(fx - .31, fx + .31, fz + .25, bz + bd / 2);
  // Turn the espresso controls and drip tray toward the staff aisle.
  const mounted = groups.get(group)!;
  const origins = new Map([...mounted].map(([color, list]) => [color, list.length]));
  box([.9, .45, .46], 'charcoal', [-3.65, 1.28, -4.24], .035);
  box([.84, .1, .54], 'brass', [-3.65, 1.06, -4.19], .018);
  box([.82, .27, .015], 'brass', [-3.65, 1.3, -4.002], .012);
  box([.23, .11, .018], 'charcoal', [-3.65, 1.37, -3.99], .008);
  for (let i = 0; i < 5; i++) cyl(.009, .011, i === 0 ? 'light' : 'cream', [-3.77 + i * .06, 1.29, -3.982], .009, [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 13; i++) box([.012, .008, .26], 'charcoal', [-4.02 + i * .06, 1.115, -3.95]);
  for (const x of [-3.85, -3.47]) {
    cyl(.055, .18, 'brass', [x, 1.27, -3.94]);
    cyl(.09, .035, 'charcoal', [x + .09, 1.21, -3.94], .07, [0, 0, Math.PI / 2]);
    cyl(.047, .10, 'cream', [x, 1.1, -3.88], .06);
  }
  for (let i = 0; i < 5; i++) {
    cyl(.075, .035, 'cream', [-4.1, 1.52 + i * .035, -4.23]);
    cyl(.048, .09, 'cream', [-3.55 + (i % 3) * .15, 1.5475, -4.24]);
  }
  for (const [color, list] of mounted) for (const part of list.slice(origins.get(color) ?? 0)) part.rotateY(Math.PI).translate(-7.3, 0, bz - 4.2);
  group = 'sink';
  box([.62, .02, .50], 'charcoal', [fx, basin - .01, fz], .006);
  for (const d of [-1, 1]) {
    box([.02, .13, .5], 'brass', [fx + d * .30, top - .065, fz]);
    box([.6, .13, .02], 'brass', [fx, top - .065, fz + d * .24]);
    box([.038, .014, .52], 'brass', [fx + d * .307, top, fz], .006);
    box([.6, .014, .038], 'brass', [fx, top, fz + d * .247], .006);
  }
  cyl(.04, .004, 'brass', [fx, basin + .002, fz]);
  group = 'tap';
  const foot = fz - .325;
  const tapPath = new CurvePath<Vector3>();
  tapPath.add(new LineCurve3(new Vector3(fx, top, foot), new Vector3(fx, fy + .08, foot)));
  tapPath.add(new CubicBezierCurve3(new Vector3(fx, fy + .08, foot), new Vector3(fx, fy + .28, foot),
    new Vector3(fx, fy + .28, fz), new Vector3(fx, fy + .08, fz)));
  tapPath.add(new LineCurve3(new Vector3(fx, fy + .08, fz), new Vector3(fx, fy + .02, fz)));
  const tap = add(new TubeGeometry(tapPath, 40, .023, 10, false), 'brass', [0, 0, 0]);
  const tapFoot = cyl(.048, .038, 'brass', [fx, top + .019, foot]);
  const nozzle = cyl(.028, .045, 'brass', [fx, fy + .0225, fz]);
  assertContact('tap continuous foot', tap, tapFoot); assertContact('tap outlet', tap, nozzle);
  beam([fx + .022, top + .04, foot], [fx + .12, top + .13, foot], .012, 'brass');
  ring(.022, .005, 'charcoal', [fx, fy, fz]);
  group = 'architecture';
  // Shelves and a pastry display. Clear acrylic is represented by teal edging.
  for (const y of [1.55, 2.1]) {
    box([2.55, .065, .32], 'oakLight', [-3.35, y, -6.28], .02);
    for (const x of [-4.35, -2.35]) {
      box([.035, .2, .025], 'brass', [x, y - .09, -6.43]);
      beam([x, y - .18, -6.43], [x, y - .025, -6.14], .012, 'brass');
    }
    for (let i = 0; i < 8; i++) cyl(.045, .11, 'cream', [-4.35 + i * .19, y + .085, -6.25], .06);
  }
  box([.53, .05, .48], 'oakLight', [-1.54, 1.065, -4.38], .02);
  for (const x of [-1.775, -1.305]) for (const z of [-4.59, -4.17]) box([.018, .35, .018], 'glass', [x, 1.27, z]);
  box([.55, .025, .50], 'glass', [-1.54, 1.45, -4.38]);
  for (let i = 0; i < 4; i++) ball([.08, .055, .045], 'pastry', [-1.66 + (i % 2) * .24, 1.14, -4.50 + Math.floor(i / 2) * .24]);

  const chair = (x: number, z: number, angle: number) => {
    const local = (p: P): P => [x + p[0] * Math.cos(angle) + p[2] * Math.sin(angle), p[1],
      z - p[0] * Math.sin(angle) + p[2] * Math.cos(angle)];
    const shell = cyl(.29, .06, 'oakDark', [x, .415, z]);
    const cushion = cyl(.275, .065, 'teal', [x, .472, z], .265);
    assertContact('chair cushion/seat shell', shell, cushion);
    ring(.265, .006, 'lagoon', [x, .499, z]);
    // A closed bent-plywood shell, upholstered on its inner face. The rear legs
    // continue through the seat to the back; there are no suspended torus arcs.
    const backPanel = (inner: number, outer: number, y: number, height: number, color: Color, inset = 0) => {
      const shape = new Shape();
      shape.moveTo(outer * Math.cos(inset), outer * Math.sin(inset));
      shape.absarc(0, 0, outer, inset, Math.PI - inset, false);
      shape.lineTo(inner * Math.cos(Math.PI - inset), inner * Math.sin(Math.PI - inset));
      shape.absarc(0, 0, inner, Math.PI - inset, inset, true); shape.closePath();
      const geo = new ExtrudeGeometry(shape, { depth: height, bevelEnabled: true, bevelSize: .004,
        bevelThickness: .004, bevelSegments: 2, curveSegments: 20, steps: 1 });
      geo.rotateX(-Math.PI / 2);
      return add(geo, color, [x, y, z], [0, angle, 0]);
    };
    const back = backPanel(.307, .335, .645, .25, 'oakDark');
    backPanel(.278, .309, .665, .205, 'teal', .15);
    for (const y of [.67, .867]) {
      const path = Array.from({ length: 25 }, (_, i) => {
        const a = .15 + i / 24 * (Math.PI - .3);
        return new Vector3(...local([.279 * Math.cos(a), y, -.279 * Math.sin(a)]));
      });
      add(new TubeGeometry(new CatmullRomCurve3(path), 24, .004, 4, false), 'lagoon', [0, 0, 0]);
    }
    for (const side of [-1, 1]) {
      const rear = beam(local([side * .19, .015, -.16]), local([side * .24, .735, -.22]), .022, 'oakDark');
      const front = beam(local([side * .23, .015, .20]), local([side * .18, .438, .16]), .021, 'oakDark');
      assertContact('chair rear leg/seat', rear, shell); assertContact('chair rear leg/back', rear, back);
      assertContact('chair front leg/seat', front, shell);
      beam(local([side * .195, .27, -.17]), local([side * .20, .27, .175]), .012, 'brass');
      cyl(.023, .025, 'charcoal', local([side * .19, .009, -.16]));
      cyl(.023, .025, 'charcoal', local([side * .23, .009, .20]));
    }
  };
  for (const [index, {x, z}] of layout.tables.entries()) {
    group = `table-${index + 1}`;
    const top = cyl(.66, .065, 'oakPale', [x, layout.tableHeight - .0325, z]); ring(.64, .012, 'brass', [x, .795, z]);
    const pedestal = cyl(.07, .72, 'paintLagoon', [x!, .385, z!], .09);
    const base = cyl(.32, .04, 'brass', [x!, .018, z!], .29);
    const socket = cyl(.14, .035, 'charcoal', [x!, .724, z!], .16);
    assertContact('table pedestal/base', pedestal, base); assertContact('table mounting socket', pedestal, socket);
    assertContact('table top/socket', top, socket);
    group = 'architecture';
    chair(x! - .95, z!, Math.PI / 2); chair(x! + .95, z!, -Math.PI / 2);
  }
  // Pendant shades with visible luminous diffusers; no extra dynamic lights.
  for (const {x, z} of [...layout.tables, {x: -3.5, z: -3.95}]) {
    cyl(.008, .6, 'charcoal', [x!, 2.99, z!]);
    cyl(.30, .20, 'paintLagoon', [x!, 2.61, z!], .12);
    cyl(.28, .012, 'light', [x!, 2.50, z!]); ring(.29, .014, 'brass', [x!, 2.50, z!]);
  }
  // Soft leaf-shaped rug in the play area with nested stitched rings.
  cyl(.95, .012, 'rug', [3.4, .012, -.3]);
  for (const r of [.82, .87, .91]) ring(r, .006, 'cream', [3.4, .021, -.3]);
  group = 'cat-tree';
  const treeBase = cyl(.52, .10, 'oakLight', [3.7, .048, -2.2]);
  const posts: { geo: BufferGeometry; start: P; end: P }[] = [];
  for (const [x, z, top] of [[3.48, -2.25, 1.745], [3.92, -2.15, .605]]) {
    const start: P = [x!, .08, z!], end: P = [x!, top!, z!];
    const post = cyl(.073, top! - .08, 'sisal', [x!, (top! + .08) / 2, z!]);
    posts.push({ geo: post, start, end }); assertContact('cat-tree base/post', treeBase, post);
    // Tactile fiber comes from the sisal normal map. Real end collars and sockets
    // retain silhouette detail without spending tens of thousands of rope tris.
    for (const y of [.115, top! - .025]) {
      cyl(.091, .035, 'oakDark', [x!, y, z!]); ring(.080, .008, 'oakPale', [x!, y, z!]);
    }
  }
  for (const [i, x, y, z] of [[0, 3.92, .62, -2.15], [1, 3.6, 1.2, -2.2], [2, 3.45, 1.77, -2.25]]) {
    const center: P = [x!, y!, z!], post = posts[i === 0 ? 1 : 0]!;
    const deck = cyl(.34, .08, 'oakLight', center);
    const cushion = cyl(.306, .07, 'teal', [x!, y! + .07, z!], .293);
    assertContact('perch cushion/deck', deck, cushion); assertContact('perch deck/support', deck, post.geo);
    assertPostUnderDeck(`perch-${i}`, center, .34, post.start, post.end, .08);
    ring(.301, .007, 'lagoon', [x!, y! + .083, z!]);
    ring(.281, .028, 'teal', [x!, y! + .117, z!]);
    ring(.285, .004, 'lagoon', [x!, y! + .140, z!]);
    cyl(.11, .025, 'oakDark', [post.start[0], y! - .045, post.start[2]]);
    for (const dx of [-.11, .11]) for (const dz of [-.11, .11]) cyl(.009, .006, 'lagoon', [x! + dx, y! + .106, z! + dz]);
  }
  // Profile order traces the outer shell upwards and the inner wall down.
  const turned = (profile: [number, number][], color: Color, center: P) =>
    add(new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), 48), color, center);
  for (const [id, x, color] of [['water-bowl', 1.4, 'paintTeal'], ['food-bowl', 1.9, 'terracotta']] as const) {
    group = id;
    turned([[.001, .001], [.152, .001], [.17, .012], [.19, .083], [.164, .083], [.146, .018], [.001, .018]],
      color, [x, 0, -.7]);
    ring(.18, .016, 'cream', [x, .083, -.7]);
  }
  for (const [i, {x, z}] of layout.trays.entries()) {
    group = `litter-${i + 1}`;
    // Rounded-rectangle profile with a dropped, rolled-over threshold at -X.
    const corner = (k: number, scale: number, h: number, rise: number): P => {
      const a = (k % 64) * Math.PI / 32;
      const power = (t: number) => Math.abs(t) < 1e-6 ? 0 : Math.sign(t) * Math.abs(t) ** .44;
      const dx = power(Math.cos(a)), dz = power(Math.sin(a));
      const shoulder = Math.max(0, Math.min(1, (dx + .992) * 4.9));
      return [.39 * dx * scale, h + shoulder * shoulder * (3 - 2 * shoulder) * rise, .29 * dz * scale];
    };
    const shell = new BufferGeometry(), points: number[] = [];
    const profile: P[] = [[.84, .002, 0], [.89, .012, 0], [.975, .06, .13], [1, .068, .132],
      [.988, .074, .135], [.94, .075, .133], [.908, .068, .13], [.84, .024, 0]];
    for (let n = 0; n < profile.length - 1; n++) for (let k = 0; k < 64; k++) {
      const a = corner(k, ...profile[n]!), b = corner(k + 1, ...profile[n]!);
      const c = corner(k, ...profile[n + 1]!), d = corner(k + 1, ...profile[n + 1]!);
      points.push(...a, ...c, ...d, ...a, ...d, ...b);
    }
    shell.setAttribute('position', new Float32BufferAttribute(points, 3));
    shell.computeVertexNormals();
    add(shell, 'cream', [x, 0, z]);
    // Follow the inner contour all the way around, including the eased corners.
    const sand = new BufferGeometry(), surface: number[] = [];
    for (let k = 0; k < 64; k++) surface.push(0, .063, 0,
      ...corner(k + 1, .913, .063, 0), ...corner(k, .913, .063, 0));
    sand.setAttribute('position', new Float32BufferAttribute(surface, 3));
    sand.computeVertexNormals();
    add(sand, 'stone', [x, 0, z]);
  }
  group = 'bin';
  const {x, z, radius: r, height: h} = bin;
  const hinge = h - .21;
  turned([[.17, .012], [.195, .012], [.219, .035], [r, .075], [r, hinge - .03],
    [r - .015, hinge], [.20, hinge], [.20, .05], [.001, .05]], 'paintLagoon', [x, 0, z]);
  ring(.226, .009, 'brass', [x, hinge - .014, z]);
  box([.12, .028, .095], 'brass', [x, .035, z + .225], .012);
  cyl(.016, .14, 'brass', [x, hinge, z - .225], .016, [0, 0, Math.PI / 2]);
  group = 'bin-lid';
  const dome: [number, number][] = [[.001, hinge], [r, hinge]];
  for (let i = 1; i <= 20; i++) dome.push([r * Math.cos(i * Math.PI / 40), hinge + .21 * Math.sin(i * Math.PI / 40)]);
  turned(dome, 'paintTeal', [x, 0, z]);
  group = 'scoop';
  box([.11, .008, .125], 'brass', [scoop.x, scoop.y, scoop.z], .003, [Math.PI / 2, Math.PI / 2, 0]);
  box([.025, .024, .25], 'oakDark', [scoop.x, scoop.y + .175, scoop.z], .008, [Math.PI / 2, 0, 0]);
  ring(.017, .005, 'oakDark', [scoop.x, scoop.y + .31, scoop.z], [0, Math.PI / 2, 0]);
  group = 'architecture';
  beam([4.95, scoop.y + .32, scoop.z], [4.82, scoop.y + .32, scoop.z], .005, 'brass');
  const plant = (x: number, y: number, z: number, size: number) => {
    cyl(.15 * size, .27 * size, 'terracotta', [x, y + .135 * size, z], .19 * size);
    ring(.184 * size, .012 * size, 'terracotta', [x, y + .268 * size, z]);
    cyl(.17 * size, .009 * size, 'coffee', [x, y + .266 * size, z]);
    for (let i = 0; i < 17; i++) {
      const a = i * 2.4, stretch = .72 + (i * 31 % 11) / 32;
      const rise = (.19 + .038 * i) * size, reach = (.145 - i * .006) * size;
      const root: P = [x + Math.cos(a) * reach, y + rise + .25 * size, z + Math.sin(a) * reach];
      taperedBough([x + Math.cos(a) * .065 * size, y + .26 * size, z + Math.sin(a) * .065 * size],
        root, .006 * size, .0035 * size, 'leaf', 5);
      const points: number[] = [];
      const leaf = (v: number, side: number): P => {
        const out = (.32 - i * .009) * v * size * stretch;
        const w = .084 * Math.sin(Math.PI * (.2 + .76 * v)) * (1 - v ** 3) * side * size * stretch;
        return [Math.cos(a) * out - Math.sin(a) * w,
          (.115 * Math.sin(v * Math.PI) + (i * .019 - .19) * v ** 2) * size + Math.abs(w) * .33,
          Math.sin(a) * out + Math.cos(a) * w];
      };
      for (let j = 0; j < 8; j++) for (const side of [-1, 1]) {
        const a = leaf(j / 8, 0), b = leaf(j / 8, side), c = leaf((j + 1) / 8, 0), d = leaf((j + 1) / 8, side);
        points.push(...a, ...b, ...c, ...a, ...c, ...b);
        if (j < 7) points.push(...b, ...d, ...c, ...b, ...c, ...d);
      }
      const blade = new BufferGeometry();
      blade.setAttribute('position', new Float32BufferAttribute(points, 3));
      blade.computeVertexNormals();
      add(blade, i % 3 ? 'leaf' : 'leafLight', root);
    }
  };
  for (const [x, y, z, s] of [[-4.4, 0, 1.4, 1.5], [4.4, 0, 1.5, 1.7], [3.6, .87, -4.8, .6], [.3, .87, -4.8, .5], [-4.35, 2.14, -6.2, .45], [-2, .8, -.6, .3]]) plant(x!, y!, z!, s!);
  for (const x of [.8, 3.1]) plant(x, 0, -6.6, 1.3);
  // Raised original feline medallion above the counter.
  cyl(.34, .025, 'oakLight', [-2.4, 2.62, -6.36], .34, [Math.PI / 2, 0, 0]);
  ball([.17, .15, .025], 'charcoal', [-2.4, 2.62, -6.32]);
  for (const x of [-2.51, -2.29]) ball([.055, .10, .02], 'charcoal', [x, 2.76, -6.32], [0, 0, x < -2.4 ? .3 : -.3]);
  ball([.08, .08, .015], 'cream', [-2.4, 2.56, -6.285]);

  group = 'exterior-pines';
  for (const [tree, x] of [.8, 3.1].entries()) {
    const z = -7.1, height = tree ? 2.9 : 3.35;
    // Different lean, phase and uneven whorls give each tree its own silhouette.
    const lean = tree ? -.10 : .07;
    const center = (y: number): P => [x + lean * y / height, y, z + .035 * Math.sin(y * 2 + tree)];
    for (let i = 0; i < 5; i++) {
      const low = height * i / 5, high = height * (i + 1) / 5;
      taperedBough(center(low), center(high), .086 * (1 - i / 6), .086 * (1 - (i + 1) / 6), 'oakDark', 7);
    }
    for (let tier = 0; tier < 9; tier++) {
      const y = .48 + tier * (height - .67) / 8 + .065 * Math.sin(tier * 4 + tree);
      const radius = (.92 - .085 * tier) * (tree ? .88 : 1);
      const spokes = tier < 5 ? 10 : 7;
      for (let j = 0; j < spokes; j++) {
        const angle = j * Math.PI * 2 / spokes + tier * 1.17 + tree * .48;
        const reach = radius * (.83 + .175 * Math.sin(j * 3.7 + tier * 2.4 + tree));
        const dx = Math.cos(angle), dz = Math.sin(angle);
        const branchY = y + .085 * Math.sin(j * 4.3 + tier * 2.7 + tree);
        const root = center(branchY), droop = .10 + .065 * Math.sin(j * 2.1 + tier);
        const elbow: P = [root[0] + dx * reach * .72, branchY - droop, root[2] + dz * reach * .72];
        const end: P = [root[0] + dx * reach, branchY - droop + .085, root[2] + dz * reach];
        taperedBough(root, elbow, .033 - tier * .002, .012, 'oakDark');
        taperedBough(elbow, end, .012, .002, 'oakDark');
        for (let spray = 0; spray < 5; spray++) for (const side of [-1, 1]) {
          const t = .23 + spray * .17 + .035 * Math.sin(j + spray * 4 + tier);
          const offset = side * (.055 + .02 * Math.sin(spray * 3 + j));
          const a: P = [root[0] + dx * reach * t - dz * offset, branchY - droop * t,
            root[2] + dz * reach * t + dx * offset];
          const span = (.15 + .035 * Math.sin(j * 5 + spray + tier)) * (1 - tier * .045);
          const tip = t + (spray === 4 ? .15 : .24);
          const b: P = [root[0] + dx * reach * tip - dz * (offset + side * span),
            branchY - droop * Math.min(1, tip) + (spray === 4 ? .09 : .025) + .03 * Math.sin(angle * 3 + spray),
            root[2] + dz * reach * tip + dx * (offset + side * span)];
          // Fine lateral needles overlap the drooping bough; outer tips turn up.
          const tint = (tier + j * 2 + spray + side) % 7 === 0 ? 'leafLight' : 'leaf';
          const width = (.053 - tier * .002) * (spray === 4 ? .75 : 1);
          taperedBough(a, b, width, 0, tint, 4);
          // Short secondary fans attach to the branch instead of suspended cones.
          const attach: P = [root[0] + dx * reach * t, branchY - droop * Math.min(1, t / .72), root[2] + dz * reach * t];
          taperedBough(attach, [b[0] + dz * side * .08, b[1] + .07, b[2] - dx * side * .08],
            width * .78, 0, tint, 3);
        }
      }
    }
    taperedBough(center(height - .2), center(height + .045), .06, 0, 'leaf', 6);
  }

  // Standing eye points: spawn, both entry corners and the far side of the room.
  assertEnclosed([...groups.values()].flatMap(map => [...map.values()].flat()),
    [[0, 1.6, 2.2], [-4.7, 1.6, 2.75], [4.7, 1.6, 2.75], [-4.5, 1.6, -2.6], [4.6, 1.6, -1], [.5, 1.6, -1.8]],
    [{ z: -5, minX: -.2, maxX: 4.18, minY: .83, maxY: 2.81 }]);
  for (const [name, map] of groups) {
    const mesh = doc.createMesh(name);
    for (const [color, geos] of map) {
      const merged = mergeGeometries(geos)!;
      mesh.addPrimitive(primitive(doc, merged).setMaterial(materials[color]!));
      geos.forEach((g) => g.dispose()); merged.dispose();
    }
    const node = doc.createNode(name).setMesh(mesh);
    const pivot: P | undefined = name === 'bin-lid' ? [bin.x, hinge, bin.z - .225]
      : name === 'scoop' ? [scoop.x, scoop.y, scoop.z]
      : name === 'water-bowl' ? [1.4, 0, -.7] : name === 'food-bowl' ? [1.9, 0, -.7] : undefined;
    if (pivot) {
      const [x, y, z] = pivot;
      // The merged geometry is global; recenter its POSITION accessor exactly once.
      for (const prim of mesh.listPrimitives()) {
        const a = prim.getAttribute('POSITION')!, values = a.getArray()!;
        for (let i = 0; i < values.length; i += 3) { values[i]! -= x; values[i + 1]! -= y; values[i + 2]! -= z; }
      }
      // Quantization writes the mesh bounds' center into the mesh node.
      // Retain a separate parent so carrying and hinged motion pivot exactly.
      node.setMesh(null).setTranslation([x, y, z]);
      node.addChild(doc.createNode(name + '-shell').setMesh(mesh));
    }
    scene.addChild(node);
  }
  await applyCafeLightBake(doc);
  if (process.env.ART_BAKE_EXPORT) return;
  return saveAsset(doc, 'public/assets/art/env_cafe.glb', ASSET_TRIANGLE_CAPS.cafe);
}
