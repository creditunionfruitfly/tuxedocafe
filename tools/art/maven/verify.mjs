import { readFile } from 'node:fs/promises';
import { validateBytes } from 'gltf-validator';
import { NodeIO } from '@gltf-transform/core';

const reader = new NodeIO();
const limits = [59820, 31820, 15820, 7820]; // Leave at least 180 triangles for a prop.
let bind;
for (const [lod, cap] of limits.entries()) {
  const file = `public/assets/art/maven/maven_lod${lod}.glb`;
  const bytes = await readFile(file);
  const { issues } = await validateBytes(bytes, { maxIssues: 20 });
  if (issues.numErrors || issues.numWarnings) throw new Error(`${file}: ${JSON.stringify(issues.messages)}`);
  const root = (await reader.readBinary(bytes)).getRoot();
  const joints = root.listSkins()[0].listJoints();
  const signature = JSON.stringify(joints.map(node => [node.getName(), node.getMatrix(), node.listChildren().map(c => c.getName())]));
  bind ??= signature;
  if (bind !== signature) throw new Error(`${file}: inconsistent bind skeleton`);
  const meshes = root.listMeshes(), parts = meshes.flatMap(m => m.listPrimitives());
  const triangles = parts.reduce((n, p) => n + p.getIndices().getCount() / 3, 0);
  if (triangles > cap || parts.length > 5) throw new Error(`${file}: model budget exceeded`);
  for (const part of parts) {
    const mat = part.getMaterial();
    if (!mat.getBaseColorTexture() || !mat.getNormalTexture() || !mat.getOcclusionTexture() || !mat.getMetallicRoughnessTexture()) {
      throw new Error(`${file}: incomplete atlas`);
    }
    for (const key of ['POSITION', 'NORMAL', 'TANGENT', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0']) {
      if (!part.getAttribute(key)) throw new Error(`${file}: missing ${key}`);
    }
  }
  const face = meshes.find(m => m.getName() === 'Face');
  if (face?.listPrimitives()[0].listTargets().length !== 12 || face.getExtras().targetNames.length !== 12) {
    throw new Error(`${file}: missing expression targets`);
  }
  console.log(`${file}: ${triangles} triangles, ${parts.length} draws, ${joints.length} joints, ${bytes.length} bytes, clean glTF`);
}
