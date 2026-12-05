import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { validateGlbTriangleBudget } from './gltf.ts';
import { makePlaceholderCat } from './make-placeholder-cat.ts';
import { ASSET_TRIANGLE_CAPS } from './triangle-budgets.ts';
import { makeCafe } from '../../art/env/cafe/generate.ts';
import { makeHand } from '../../art/hand/generate.ts';
import { makeCatTextures } from '../../art/cats/textures/generate.ts';
import { buildResidentFurPhase } from './build-fur-phase.ts';

await makePlaceholderCat();
await makeCafe();
await makeHand();
// The Artist's hashed checkpoint is the current cat canon: master LODs, clips and resident maps.
execFileSync(process.execPath, ['tools/art/restore-cat-archive.ts', 'art/cats/checkpoints/latest/manifest.json'], { stdio: 'inherit' });
for (const [lod, cap] of Object.entries(ASSET_TRIANGLE_CAPS.residentCat)) {
  const path = `public/assets/art/cats/cat_master_${lod}.glb`;
  await validateGlbTriangleBudget(readFileSync(path), path, cap);
}

// The planned sidewalk has no exporter or GLB in this checkout.
const sidewalk = 'public/assets/art/env_sidewalk.glb';
if (existsSync(sidewalk)) {
  await validateGlbTriangleBudget(readFileSync(sidewalk), sidewalk, ASSET_TRIANGLE_CAPS.sidewalk);
}

await makeCatTextures();
await buildResidentFurPhase();
