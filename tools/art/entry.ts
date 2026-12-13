import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { getPixels, savePixels } from 'ndarray-pixels';
import { io, saveAsset } from './gltf.ts';

/** Quarter the texel count, averaging each footprint in the original channel space. */
export async function half(image: Uint8Array, mime: string) {
  const pixels = await getPixels(image, mime);
  const width = pixels.shape[0]! / 2, height = pixels.shape[1]! / 2;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let c = 0; c < 4; c++) {
    const i = x * 2, j = y * 2;
    pixels.set(x, y, c, Math.round((pixels.get(i,j,c) + pixels.get(i+1,j,c) + pixels.get(i,j+1,c) + pixels.get(i+1,j+1,c)) / 4));
  }
  return savePixels(pixels.hi(width, height, 4), { type: mime, quality: .9 });
}
export async function makeEntry() {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const dir = 'public/assets/art/';
  const room = await io.read(dir + 'env_cafe.glb');
  for (const texture of room.getRoot().listTextures()) texture.setImage(await half(texture.getImage()!, texture.getMimeType()));
  await saveAsset(room, dir + 'lighting/entry.glb', 300000, false);
  const source = dir + 'lighting/cafe-daylight.png', dest = dir + 'lighting/entry.png';
  writeFileSync(dest, await half(readFileSync(source), 'image/png'));
  writeFileSync(dest + '.prov.yaml', readFileSync(source + '.prov.yaml', 'utf8').replace('irradiance bake','irradiance bake, 2x2 reduction with tools/art/entry.ts'));
}
