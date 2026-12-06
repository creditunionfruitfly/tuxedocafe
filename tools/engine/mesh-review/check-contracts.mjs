// Compare the decoded runtime exports. Pass a directory of GLBs for each revision.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateBytes } from 'gltf-validator';
import { MeshoptDecoder } from 'meshoptimizer';
import { Vector3 } from 'three';
import { io } from '../../art/gltf.ts';
import { ASSET_TRIANGLE_CAPS } from '../../art/triangle-budgets.ts';

const [baseline, candidate, mode] = process.argv.slice(2);
if (!baseline || !candidate || (mode && mode !== '--faces')) {
  throw new Error('Usage: node check-contracts.mjs BASELINE_GLB_DIR CANDIDATE_GLB_DIR [--faces]');
}
await MeshoptDecoder.ready;

async function readModel(directory, lod) {
  const bytes = readFileSync(join(directory, 'cat_master_lod' + lod + '.glb'));
  const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)));
  return { bytes, json, root: (await io.readBinary(bytes)).getRoot() };
}

function equalAccessor(a, b, name) {
  assert.equal(b.getType(), a.getType(), name);
  assert.equal(b.getComponentType(), a.getComponentType(), name);
  assert.equal(b.getNormalized(), a.getNormalized(), name);
  assert.deepEqual(b.getArray(), a.getArray(), name);
}

function faceNormal(positions, [i, j, k]) {
  const point = v => new Vector3().fromArray(positions.getElement(v, []));
  const a = point(i);
  return point(j).sub(a).cross(point(k).sub(a));
}

function checkSurface(before, after) {
  const positions = after.getAttribute('POSITION');
  const normals = after.getAttribute('NORMAL');
  const uv = after.getAttribute('TEXCOORD_0');
  const indices = after.getIndices().getArray();
  for (let i = 0; i < normals.getCount(); i++) {
    // Normals use the same quantization as the shipped baseline.
    assert.ok(Math.abs(Math.hypot(...normals.getElement(i, [])) - 1) < .001, 'unit normal');
  }
  for (let i = 0; i < indices.length; i += 3) {
    const face = indices.subarray(i, i + 3);
    const normal = faceNormal(positions, face);
    assert.ok(normal.dot(faceNormal(before.getAttribute('POSITION'), face)) > 0, 'reversed or collapsed triangle');
    const [[u, v], [s, t], [w, x]] = Array.from(face, j => uv.getElement(j, []));
    assert.ok(Math.abs((s-u)*(x-v) - (t-v)*(w-u)) > 1e-14, 'singular UV tangent frame');
  }
}

const surfaceAttributes = new Set(['POSITION', 'NORMAL']);
const bodyAttributes = mode === '--faces' ? surfaceAttributes : new Set([...surfaceAttributes, 'JOINTS_0', 'WEIGHTS_0']);
for (let lod = 0; lod <= 2; lod++) {
  const a = await readModel(baseline, lod), b = await readModel(candidate, lod);
  for (const key of ['scenes', 'nodes', 'materials', 'samplers', 'textures', 'skins', 'extensionsRequired']) {
    assert.deepEqual(b.json[key], a.json[key], key);
  }
  const oldSkin = a.root.listSkins()[0], skin = b.root.listSkins()[0];
  assert.equal(skin.listJoints().length, 65);
  equalAccessor(oldSkin.getInverseBindMatrices(), skin.getInverseBindMatrices(), 'inverse bind matrices');
  const meshes = a.root.listMeshes(), newMeshes = b.root.listMeshes();
  assert.deepEqual(newMeshes.map(m => m.getName()), meshes.map(m => m.getName()));
  const positions = new Set();
  let triangles = 0, draws = 0;
  for (const [m, mesh] of meshes.entries()) {
    const result = newMeshes[m];
    assert.deepEqual(result.getExtras(), mesh.getExtras(), 'morph names');
    assert.deepEqual(result.getWeights(), mesh.getWeights(), 'default morph weights');
    assert.equal(result.listPrimitives().length, mesh.listPrimitives().length);
    for (const [i, old] of mesh.listPrimitives().entries()) {
      const current = result.listPrimitives()[i];
      assert.equal(current.getMaterial().getName(), old.getMaterial().getName());
      equalAccessor(old.getIndices(), current.getIndices(), 'indexed topology');
      assert.deepEqual(current.listSemantics().sort(), old.listSemantics().sort());
      for (const key of current.listSemantics()) {
        const bodyEdit = mesh.getName() === 'cat_body' && bodyAttributes.has(key);
        const whiskerEdit = mode === '--faces' && mesh.getName() === 'cat_whisker' && surfaceAttributes.has(key);
        if (!bodyEdit && !whiskerEdit) {
          equalAccessor(old.getAttribute(key), current.getAttribute(key), key);
        }
      }
      assert.equal(current.listTargets().length, old.listTargets().length);
      for (const [t, target] of old.listTargets().entries()) {
        const next = current.listTargets()[t];
        assert.deepEqual(next.listSemantics().sort(), target.listSemantics().sort());
        equalAccessor(target.getAttribute('POSITION'), next.getAttribute('POSITION'), 'morph displacement');
        assert.ok(next.getAttribute('NORMAL').getArray().every(Number.isFinite), 'morph normal');
      }
      checkSurface(old, current);
      positions.add(current.getAttribute('POSITION'));
      triangles += current.getIndices().getCount() / 3;
      draws++;
    }
  }
  const cap = ASSET_TRIANGLE_CAPS.residentCat['lod' + lod];
  assert.ok(triangles <= cap);
  const { issues } = await validateBytes(b.bytes);
  assert.equal(issues.numErrors, 0, JSON.stringify(issues.messages));
  assert.equal(issues.numWarnings, 0, JSON.stringify(issues.messages));
  const vertices = [...positions].reduce((sum, p) => sum + p.getCount(), 0);
  console.log(`LOD${lod}: ${triangles}/${cap} triangles, ${vertices} exported vertices, ${draws} primitives; glTF and baseline contracts passed.`);
}
