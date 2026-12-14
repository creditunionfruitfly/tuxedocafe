import {
  Color, CylinderGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, PlaneGeometry, SphereGeometry,
  SRGBColorSpace, TextureLoader, type BufferGeometry, type Scene,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { optionalAssetUrl } from '../core/assets.ts';
import type { DaylightState } from './daylight.ts';

/** The garden faces the backs of nearby brick buildings. Keep their silhouettes
 * separate from the street download and outside the indoor lighting solve. */
export function windowRow(scene: Scene, redraw?: () => void) {
  const path = optionalAssetUrl('art/linden-skyline.jpg');
  if (!path) return;
  const elevations = [-.2, -1.4, -.7, -.4, -2.3];
  const planes = elevations.map((y, i) =>
    new PlaneGeometry(12, 12).translate(12 * (i - 2), y - .92, -18));
  const facade = new Mesh(mergeGeometries(planes), new MeshBasicMaterial());
  for (const part of planes) part.dispose();
  let disposed = false;
  const map = new TextureLoader().load(path, () => {
    if (disposed) return;
    scene.add(facade);
    redraw?.();
  }, undefined, () => { /* Keep the existing garden and sky if offline. */ });
  map.colorSpace = SRGBColorSpace;
  facade.material.map = map;

  const parts: BufferGeometry[] = [], tint = new Color();
  function add(shape: BufferGeometry, color: number) {
    const count = shape.getAttribute('position').count, colors = new Float32Array(count * 3);
    tint.setHex(color);
    for (let i = 0; i < count; i++) tint.toArray(colors, i * 3);
    parts.push(shape.setAttribute('color', new Float32BufferAttribute(colors, 3)));
  }
  const height = (n: number) => 2.25 + .013 * (n - 7) ** 2;
  for (let i = 0; i < 14; i++) {
    const x = -1.94 + .51 * i, y = height(i), dy = height(i + 1) - y;
    add(new CylinderGeometry(.009, .009, Math.hypot(.51, dy), 5)
      .rotateZ(Math.atan2(dy, .51) - Math.PI / 2).translate(x + .255, y + dy / 2, -8.25), 0x282421);
    add(new CylinderGeometry(.02, .025, .095, 6).translate(x, y - .047, -8.25), 0x705435);
    add(new SphereGeometry(.065, 8, 6).translate(x, y - .15, -8.25), 0xffdd97);
  }
  const strand = new Mesh(mergeGeometries(parts), new MeshBasicMaterial({ vertexColors: true }));
  for (const part of parts) part.dispose();
  scene.add(strand);
  return {
    update(state: DaylightState) {
      facade.material.color.fromArray(state.bakeTint).multiplyScalar(1.4);
      strand.material.color.setScalar(2.4 - 1.6 * state.daylight);
    },
    dispose() {
      disposed = true; map.dispose();
      for (const mesh of [facade, strand]) {
        mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose();
      }
    },
  };
}
