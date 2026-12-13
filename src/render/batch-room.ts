import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Flatten only static receivers. The lightmap UVs already share one atlas.
 * Movable props, transparent glass and the unbaked entrance stay independent. */
export function batchRoom(room: Object3D): void {
  const groups = new Map<MeshStandardMaterial, Mesh[]>();
  room.updateWorldMatrix(true, true);
  room.traverse(node => {
    if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial) ||
      node.material.transparent || !node.geometry.userData.bakedDaylight) return;
    const group = groups.get(node.material) ?? [];
    group.push(node);
    groups.set(node.material, group);
  });
  for (const [material, group] of groups) {
    if (group.length < 2) continue;
    const parts = group.map(mesh => {
      const part = new BufferGeometry(), source = mesh.geometry;
      // Each mesh was quantized in a different local space.
      for (const [name, size] of [['position',3],['normal',3],['uv',2],['uv1',2]] as const) {
        const attr = source.getAttribute(name), data = new Float32Array(attr.count * size);
        for (let i = 0; i < attr.count; i++) {
          data[i*size] = attr.getX(i); data[i*size+1] = attr.getY(i);
          if (size === 3) data[i*size+2] = attr.getZ(i);
        }
        part.setAttribute(name, new Float32BufferAttribute(data,size));
      }
      part.setIndex(source.index);
      return part.applyMatrix4(mesh.matrixWorld);
    });
    const geometry = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    if (!geometry) continue;
    geometry.userData.bakedDaylight = true;
    const mesh = new Mesh(geometry, material);
    mesh.name = 'static-' + material.name;
    room.add(mesh);
    for (const original of group) { original.removeFromParent(); original.geometry.dispose(); }
  }
}
