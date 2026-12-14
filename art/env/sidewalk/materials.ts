import { readFileSync, writeFileSync } from 'node:fs';
import { TextureInfo, type Document, type Material } from '@gltf-transform/core';

export const tileMeters: Record<string, number> = {
  redBrick: .82, brownBrick: .82, limestone: 1.65, stucco: 1.3, asphalt: 1.7, concrete: 1.28,
  curb: .64, paving: 1.2, timber: 1.25, alloy: .85, awning: .66, bark: .48, leaves: 1.4, groundCover: .85,
  tire: .48, upholstery: .45, trim: .45, displayCafe: 2, displayFlower: 2, displayMarket: 2, displayPost: 2, display: 2, windows: 2, skyline: 8, signs: 1,
};

/** Pixel margins isolate the copy from its neighbors through the readable mip range. */
export function signRect(i: number): [number, number, number, number] {
  if (!Number.isInteger(i) || i < 0 || i > 21) throw new RangeError('Unknown plate');
  const [x,y,w,h] = i < 10 ? [0, i*176, 1408, 176] as const :
    i === 10 ? [1450, 0, 540, 360] as const : i === 11 ? [0, 1780, 960, 240] as const :
      [1560, 385+(i-12)*160, 320, 160] as const;
  return [(x+6)/2048, (y+6)/2048, (x+w-6)/2048, (y+h-6)/2048];
}

export async function createStreetMaterials(doc: Document): Promise<Record<string,Material>> {
  const dir='art/env/sidewalk/materials/';
  const tiles = JSON.parse(readFileSync(dir+'tiles.json','utf8')) as Record<string,[string,string,string]>;
  const signs = JSON.parse(readFileSync(dir+'signs.json','utf8')) as {plate:string};
  const materials: Record<string,Material> = {};
  const image = (name: string, data: string, type='jpeg') =>
    doc.createTexture(name).setMimeType('image/'+type).setImage(Buffer.from(data,'base64'));
  for (const [name,[color,normal,orm]] of Object.entries(tiles)) {
    if (!tileMeters[name]) throw Error('Missing physical size for '+name);
    const packed = image(name+'-ORM',orm);
    materials[name] = doc.createMaterial(name).setBaseColorTexture(image(name,color))
      .setNormalTexture(image(name+'-normal',normal)).setNormalScale(name.startsWith('display')||name==='windows' ? .15 : .82)
      .setMetallicRoughnessTexture(packed).setOcclusionTexture(packed).setOcclusionStrength(.72)
      .setExtras({materialFamily:name,uvTileMeters:tileMeters[name]});
  }
  materials.signs=doc.createMaterial('signs').setBaseColorTexture(image('Linden Row',signs.plate,'png'))
    .setNormalTexture(image('Raised enamel', JSON.parse(readFileSync(dir+'relief.json','utf8')).normal,'png')).setNormalScale(.64)
    .setMetallicRoughnessTexture(materials.timber!.getMetallicRoughnessTexture());
  for(const m of Object.values(materials)){
    for (const info of [m.getBaseColorTextureInfo(), m.getNormalTextureInfo(), m.getMetallicRoughnessTextureInfo(), m.getOcclusionTextureInfo()]) {
      info?.setMinFilter(TextureInfo.MinFilter.LINEAR_MIPMAP_LINEAR!).setMagFilter(TextureInfo.MagFilter.LINEAR!);
    }
  }
  const path='public/assets/art/linden-skyline.jpg';
  writeFileSync(path,Buffer.from(tiles.skyline![0],'base64'));
  writeFileSync(path+'.prov.yaml',"source: art/env/sidewalk/materials/details.png\ntool: art/env/sidewalk/materials/derive.mjs\ndate: '2026-12-14'\nlicense: original\nauthor_role: master\n");
  return materials;
}
