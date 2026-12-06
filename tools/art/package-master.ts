/** Refresh the shared mesh checkpoint from a completed generate.ts export. */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const root = process.argv[2];
if (!root) throw new Error('Usage: node tools/art/package-master.ts <staged-export-with-guides>');
const directory = 'art/cats/checkpoints/latest';
const manifestPath = join(directory, 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const selected = new Set([
  'cat_master_lod0.glb', 'cat_master_lod1.glb', 'cat_master_lod2.glb',
  'cat_master_source.glb', 'cat_master_qa.json', 'atlas.json', 'uv_position.png', 'uv_normal.png',
]);
const updates: { file: string; archive: string; sidecar: string }[] = [];
for (const asset of manifest.assets) {
  const name = basename(asset.target);
  if (!selected.delete(name)) continue;
  const file = asset.target.startsWith('art/') ? join(root, 'guides', name) : join(root, name);
  const data = readFileSync(file);
  const provenance = readFileSync(file + '.prov.yaml', 'utf8').trimEnd();
  const sha256 = createHash('sha256').update(data).digest('hex');
  asset.bytes = data.length;
  asset.sha256 = sha256;
  updates.push({
    file: join(directory, asset.source),
    archive: JSON.stringify({ filename: name, sha256, data: data.toString('base64') }) + '\n',
    sidecar: provenance + '\narchive_sha256: ' + sha256 + '\n',
  });
}
if (selected.size) throw new Error('Missing checkpoint targets: ' + [...selected].join(', '));
manifest.sourceRevisions.mesh = 'art/cats/master/generate.ts with registered-rest.json.gz, refine-form.ts and details.ts. Original authored source 5f5090220aa3e94df18b96f11cfa0d311a0d9959.';
manifest.status = 'M3 resident facial refinement. Matched renders and photo credits are in review/m3-resident-faces.';
for (const asset of updates) {
  writeFileSync(asset.file, asset.archive);
  writeFileSync(asset.file + '.prov.yaml', asset.sidecar);
}
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log('Packaged ' + updates.length + ' verified shared mesh and guide outputs.');
