import { Accessor, Document } from '@gltf-transform/core';
import { expect, it } from 'vitest';
import { validateTriangleBudget } from '../../tools/art/gltf.ts';
import { ASSET_TRIANGLE_CAPS, NEAR_CAT_TRIANGLE_CAPS } from '../../tools/art/triangle-budgets.ts';

it.each([
  ['café', ASSET_TRIANGLE_CAPS.cafe, 300_000],
  ['hand', ASSET_TRIANGLE_CAPS.hand, 16_000],
  ['sidewalk', ASSET_TRIANGLE_CAPS.sidewalk, 200_000],
  ['placeholder cat', ASSET_TRIANGLE_CAPS.placeholderCat, 24_000],
  ['resident LOD0', ASSET_TRIANGLE_CAPS.residentCat.lod0, 60_000],
  ['resident LOD1', ASSET_TRIANGLE_CAPS.residentCat.lod1, 24_000],
  ['resident LOD2', ASSET_TRIANGLE_CAPS.residentCat.lod2, 8_000],
  ['Desktop High', NEAR_CAT_TRIANGLE_CAPS.high, 60_000],
  ['Desktop Default', NEAR_CAT_TRIANGLE_CAPS.desktop, 60_000],
  ['Mobile High', NEAR_CAT_TRIANGLE_CAPS['mobile-high'], 24_000],
  ['Phone', NEAR_CAT_TRIANGLE_CAPS.phone, 24_000],
  ['Low Phone', NEAR_CAT_TRIANGLE_CAPS.low, 24_000],
] as const)('%s accepts its cap and rejects one extra triangle', (name, cap, expected) => {
  expect(cap).toBe(expected);
  const doc = new Document();
  const position = doc.createAccessor().setType(Accessor.Type.VEC3!)
    .setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]));
  const indices = new Uint16Array(3 * (cap - 1));
  const triangle = [0, 1, 2];
  for (let i = 0; i < indices.length; i += 3) indices.set(triangle, i);
  const indexed = doc.createAccessor().setType(Accessor.Type.SCALAR!).setArray(indices);
  doc.createMesh().addPrimitive(doc.createPrimitive().setAttribute('POSITION', position).setIndices(indexed));
  const mesh = doc.createMesh().addPrimitive(doc.createPrimitive().setAttribute('POSITION', position));

  expect(validateTriangleBudget(doc, name, cap)).toBe(cap);

  mesh.addPrimitive(doc.createPrimitive().setAttribute('POSITION', position));
  expect(() => validateTriangleBudget(doc, name, cap)).toThrow(`${name}: ${cap + 1} triangles exceeds ${cap}`);
});
