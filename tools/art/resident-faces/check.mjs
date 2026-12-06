// Additional face-specific checks on decoded exports; run after check-contracts.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { io } from '../gltf.ts';
import { buildCat } from '../../../art/cats/master/anatomy.ts';
import { loadRig } from '../../../art/cats/master/skeleton.ts';

const [baseline, candidate, output] = process.argv.slice(2);
if (!baseline || !candidate) throw new Error('Expected BASELINE CANDIDATE [REPORT]');
const cat = buildCat(loadRig()), report = [];
for (let lod = 0; lod < 3; lod++) {
  const a = (await io.read(`${baseline}/cat_master_lod${lod}.glb`)).getRoot();
  const b = (await io.read(`${candidate}/cat_master_lod${lod}.glb`)).getRoot();
  let changed = 0, maxMm = 0, protectedVertices = 0, whiskerVertices = 0;
  for (const [m, before] of a.listMeshes().entries()) {
    const after = b.listMeshes()[m];
    for (const [p, old] of before.listPrimitives().entries()) {
      const current = after.listPrimitives()[p], A = old.getAttribute('POSITION'), B = current.getAttribute('POSITION');
      if (before.getName() === 'cat_whisker') {
        assert.equal(B.getCount(), A.getCount(), 'whisker vertex budget');
        for (const semantic of ['TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0']) {
          assert.deepEqual(current.getAttribute(semantic).getArray(), old.getAttribute(semantic).getArray(), `whisker ${semantic}`);
        }
        assert.deepEqual(current.getIndices().getArray(), old.getIndices().getArray(), 'whisker topology');
        for(let v=0;v<A.getCount();v++)if(A.getElement(v,[]).some((n,k)=>n!==B.getElement(v,[])[k]))whiskerVertices++;
        assert.ok(whiskerVertices > 0, 'staggered curved whiskers changed');
        continue;
      }
      if (before.getName() !== 'cat_body') {
        assert.deepEqual(B.getArray(), A.getArray(), `${before.getName()} stationary detail geometry`);
        continue;
      }
      const vertices = new Set(old.getIndices().getArray());
      for (const v of vertices) {
        const xyz = A.getElement(v, []), moved = B.getElement(v, []);
        const d = Math.hypot(...xyz.map((value, k) => value - moved[k]));
        const leather = cat.labels.noseLeather.eval(...xyz) <= .0005;
        const lid = cat.eyes.some(eye => Math.hypot(...xyz.map((value, k) => value - eye.center[k])) < .0143);
        const lowerMuzzle = xyz[1] <= .297 && xyz[1] > .272 && xyz[2] > .229;
        if (leather || lid || lowerMuzzle) {
          assert.equal(d, 0, `LOD${lod} protected nose/lid/lip moved`);
          protectedVertices++;
        }
        if (d > 1e-7) changed++;
        maxMm = Math.max(maxMm, d * 1000);
      }
    }
  }
  assert.ok(changed > 0 && maxMm < 3, 'bounded visible face refinement');
  report.push({ lod, changed, maxMm, protectedVertices, whiskerVertices });
}
if (output) writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log(report);
