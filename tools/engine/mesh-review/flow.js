import { BufferGeometry, Float32BufferAttribute, LineBasicMaterial, LineSegments, Matrix3, Vector3 } from 'three';

const vertex = (attribute, i) => new Vector3().fromBufferAttribute(attribute, i);
const centroid = ([a, b, c]) => a.clone().add(b).add(c).multiplyScalar(1 / 3);

function chooseAnchors(mesh) {
  const { index, attributes } = mesh.geometry;
  const triangles = [];
  for (let i = 0; i < index.count; i += 3) {
    const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const points = ids.map(id => vertex(attributes.position, id));
    const area = points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0])).length();
    triangles.push({ ids, position: centroid(points), area });
  }
  // Pick the largest triangle in each rest-space cell. Reuse the actual index triples
  // from the baseline on the candidate, including both sides of every body region.
  triangles.sort((a, b) => b.area - a.area);
  const cells = new Set();
  return triangles.filter(({ position, area }) => {
    const cell = position.toArray().map(n => Math.floor(n / .022)).join(',');
    if (area < 1e-8 || cells.has(cell)) return false;
    cells.add(cell);
    return true;
  }).map(({ ids }) => ids);
}

function sampleFlow(mesh, ids, texels) {
  if (!texels) {
    const flow = mesh.geometry.attributes._furflow;
    return centroid(ids.map(i => vertex(flow, i))).normalize();
  }
  const uv = mesh.geometry.attributes.uv;
  const width = Math.sqrt(texels.length / 4);
  const sample = read => Math.min(width - 1, Math.floor(width * ids.reduce((sum, i) => sum + read(i), 0) / 3));
  const x = sample(i => uv.getX(i)), y = sample(i => uv.getY(i));
  const at = 4 * (y * width + x);
  return new Vector3(texels[at], texels[at + 1], texels[at + 2]).multiplyScalar(2 / 255).subScalar(1).normalize();
}

// Apply the same linear part of the blended bone matrix as three.js skinnormal_vertex.
function skinVector(mesh, i, direction) {
  const origin = vertex(mesh.geometry.attributes.position, i);
  return mesh.applyBoneTransform(i, origin.clone().add(direction)).sub(mesh.applyBoneTransform(i, origin));
}

function shadingNormal(mesh, i, normalMatrix) {
  const geometry = mesh.geometry;
  const normal = vertex(geometry.attributes.normal, i);
  const targets = geometry.morphAttributes.normal ?? [];
  if (!geometry.morphTargetsRelative && targets.length) {
    normal.multiplyScalar(1 - mesh.morphTargetInfluences.reduce((a, b) => a + b, 0));
  }
  targets.forEach((target, k) => {
    if (mesh.morphTargetInfluences[k]) normal.addScaledVector(vertex(target, i), mesh.morphTargetInfluences[k]);
  });
  return skinVector(mesh, i, normal).applyNormalMatrix(normalMatrix);
}

function posedFlow(mesh, ids, source, normalMatrix) {
  const points = ids.map(i => mesh.localToWorld(mesh.getVertexPosition(i, new Vector3())));
  const face = points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0])).normalize();
  const normal = centroid(ids.map(i => shadingNormal(mesh, i, normalMatrix))).normalize();
  const transported = centroid(ids.map(i => skinVector(mesh, i, source))).transformDirection(mesh.matrixWorld);
  const projected = plane => {
    const tangent = transported.clone().projectOnPlane(plane);
    return tangent.lengthSq() >= .01 && plane.lengthSq() > .5 ? tangent.normalize() : null;
  };
  return {
    point: centroid(points).addScaledVector(face, .0008), normal, face, transported,
    direction: projected(normal), faceDirection: projected(face),
  };
}

/** Render diagnostic arrows over the real skinned café resident. Used only by the local review entry. */
export async function captureFlow({ id, anchors }) {
  const { cafe, cast, display } = globalThis.meshReview;
  // Leave the regular coat and authored runtime pose on screen under the diagnostic.
  const distance = .82;
  globalThis.draw({ id, view: 'three', mode: 'coat', pose: 'cat.loco.walk', phase: .34, distance });
  const root = cast.residents.find(r => r.id === id).root;
  let mesh;
  root.traverse(node => { if (node.isSkinnedMesh && node.material.name === 'cat_fur') mesh = node; });
  if (!mesh) throw new Error('Missing fur surface for ' + id);
  const response = await globalThis.fetch('./__mesh-review-flow/' + id);
  if (!response.ok) throw new Error('Missing diagnostic flow for ' + id);
  const texels = response.status === 204 ? null : new Uint8Array(await response.arrayBuffer());
  anchors ??= chooseAnchors(mesh);
  const segments = [], colors = [], samples = [];
  const normalMatrix = new Matrix3().getNormalMatrix(mesh.matrixWorld);
  const line = (a, b, color) => {
    segments.push(...a.toArray(), ...b.toArray());
    colors.push(...color, ...color);
  };
  for (const ids of anchors) {
    const flow = posedFlow(mesh, ids, sampleFlow(mesh, ids, texels), normalMatrix);
    samples.push({
      shaded: flow.direction?.toArray(), planar: flow.faceDirection?.toArray(),
      normal: flow.face.toArray(), skinned: flow.transported.toArray(),
      rest: centroid(ids.map(i => vertex(mesh.geometry.attributes.position, i))).toArray(),
    });
    if (!flow.direction) continue;
    const { point, direction, normal } = flow;
    const tip = point.clone().addScaledVector(direction, .012);
    const base = tip.clone().addScaledVector(direction, -.004);
    const wing = normal.clone().cross(direction).multiplyScalar(.0024);
    line(point, tip, [0, .40, .68]);
    line(tip, base.clone().add(wing), [.98, .32, .03]);
    line(tip, base.sub(wing), [.98, .32, .03]);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(segments, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  const material = new LineBasicMaterial({ vertexColors: true, toneMapped: false });
  const arrows = new LineSegments(geometry, material);
  cafe.scene.add(arrows);
  display.render(cafe.scene, cafe.camera, distance);
  const image = display.renderer.domElement.toDataURL('image/jpeg', .91).split(',')[1];
  arrows.removeFromParent();
  geometry.dispose();
  material.dispose();
  return { image, anchors, samples, source: texels ? 'flow-1024.ktx2' : '_FURFLOW' };
}
