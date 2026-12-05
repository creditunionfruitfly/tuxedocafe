import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import type {UVResult} from './uv.ts';

/** Keep Blender/glTF UV orientation, seam splits and per-face surfaces identical on every host. */
export function registeredRest(): UVResult {
  const bytes = gunzipSync(readFileSync(new URL('./registered-rest.json.gz', import.meta.url)));
  if (createHash('sha256').update(bytes).digest('hex') !== '8a3776396efb036ea9efa74e57790e1af66cc278e40637f392ea38d9793afe07') {
    throw new Error('Registered cat atlas has changed');
  }
  const a = JSON.parse(bytes.toString());
  return {
    positions: Float64Array.from(a.positions), indices: Uint32Array.from(a.indices),
    uv: Float32Array.from(a.uv), faceChart: Uint8Array.from(a.faceChart),
    faceSurface: Uint8Array.from(a.faceSurface),
    source: Uint32Array.from({length: a.positions.length / 3}, (_, v) => v),
    islands: a.islands, swatch: [0, 0, 0, 0], texelsPerMeter: a.texelsPerMeter,
  };
}
