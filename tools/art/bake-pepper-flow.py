"""Bake Pepper's original rest-space flow from the registered cat mesh UV0."""
import base64
import hashlib
import json
import os
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt


ROOT = Path(__file__).resolve().parents[2]
SIZE = 1024
KTX = os.environ.get('KTX_PATH', 'ktx')
AUTHORED_DATE = '2026-12-05'
MESH = ROOT / 'public/assets/art/cats/cat_master_lod0.glb'
SOURCE = ROOT / 'art/cats/textures'


def accessors():
    # The registered GLB uses EXT_meshopt_compression, so decode with the project's glTF IO.
    script = """import {io} from './tools/art/gltf.ts';
const d=await io.read(process.argv[1]);
const mesh=d.getRoot().listMeshes().find(m=>m.getName()==='cat_body');
for(const p of mesh.listPrimitives()) console.log(JSON.stringify({
  indices:Array.from(p.getIndices().getArray()),
  uv:Array.from(p.getAttribute('TEXCOORD_0').getArray()),
  flow:Array.from(p.getAttribute('_FURFLOW').getArray())}));"""
    lines = subprocess.check_output(['node', '--input-type=module', '-e', script, str(MESH)], cwd=ROOT, text=True)
    for line in lines.splitlines():
        part = json.loads(line)
        yield (np.asarray(part['indices'], dtype=np.int32).reshape(-1, 3),
               np.asarray(part['uv'], dtype=np.uint16).reshape(-1, 2).astype(np.float32) / 65535,
               np.asarray(part['flow'], dtype=np.float32).reshape(-1, 3))


def rasterize():
    sums = np.zeros((SIZE, SIZE, 3), dtype=np.float32)
    weights = np.zeros((SIZE, SIZE), dtype=np.uint16)
    triangles = 0
    for indices, uv, flow in accessors():
        for tri in indices:
            p = uv[tri].astype(np.float64)
            p[:, 0] *= SIZE
            # The registered atlas is top-left PNG space: glTF v maps directly to rows.
            p[:, 1] *= SIZE
            x0 = max(0, int(np.floor(p[:, 0].min())))
            x1 = min(SIZE, int(np.ceil(p[:, 0].max())))
            y0 = max(0, int(np.floor(p[:, 1].min())))
            y1 = min(SIZE, int(np.ceil(p[:, 1].max())))
            if x1 <= x0 or y1 <= y0:
                continue
            den = (p[1, 1] - p[2, 1]) * (p[0, 0] - p[2, 0]) + (p[2, 0] - p[1, 0]) * (p[0, 1] - p[2, 1])
            if abs(den) < 1e-8:
                continue
            yy, xx = np.mgrid[y0:y1, x0:x1]
            xx = xx + .5
            yy = yy + .5
            a = ((p[1, 1] - p[2, 1]) * (xx - p[2, 0]) + (p[2, 0] - p[1, 0]) * (yy - p[2, 1])) / den
            b = ((p[2, 1] - p[0, 1]) * (xx - p[2, 0]) + (p[0, 0] - p[2, 0]) * (yy - p[2, 1])) / den
            c = 1 - a - b
            inside = (a >= -1e-5) & (b >= -1e-5) & (c >= -1e-5)
            if not inside.any():
                continue
            vector = a[..., None] * flow[tri[0]] + b[..., None] * flow[tri[1]] + c[..., None] * flow[tri[2]]
            sums[y0:y1, x0:x1][inside] += vector[inside]
            weights[y0:y1, x0:x1][inside] += 1
            triangles += 1
    covered = weights > 0
    vectors = np.zeros_like(sums)
    vectors[covered] = sums[covered] / weights[covered, None]
    # Fill every uncovered texel from the nearest painted UV texel, including seams.
    nearest = distance_transform_edt(~covered, return_distances=False, return_indices=True)
    vectors = vectors[tuple(nearest)]
    norm = np.linalg.norm(vectors, axis=2, keepdims=True)
    vectors /= np.maximum(norm, 1e-8)
    encoded = np.rint(np.clip(vectors * .5 + .5, 0, 1) * 255).astype(np.uint8)
    print(f'Rasterized {triangles} triangles; UV coverage {covered.mean():.1%}')
    return encoded


def verify_flow(texture: Path, folder: Path):
    """Decode the shipped data and check the runtime's direct-v UV convention."""
    decoded = folder / 'decoded-flow.png'
    subprocess.run([KTX, 'extract', '--transcode', 'rgba8', str(texture), str(decoded)],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    rgb = np.asarray(Image.open(decoded).convert('RGB'), dtype=np.float32)
    if rgb.shape != (SIZE, SIZE, 3):
        raise ValueError(f'Wrong decoded flow dimensions: {rgb.shape}')
    vectors = rgb / 255 * 2 - 1
    vectors /= np.maximum(np.linalg.norm(vectors, axis=2, keepdims=True), 1e-8)
    angles = []
    for indices, uv, flow in accessors():
        centers = uv[indices].mean(axis=1)
        expected = flow[indices].mean(axis=1)
        expected /= np.maximum(np.linalg.norm(expected, axis=1, keepdims=True), 1e-8)
        x = np.clip((centers[:, 0] * SIZE).astype(int), 0, SIZE - 1)
        y = np.clip((centers[:, 1] * SIZE).astype(int), 0, SIZE - 1)
        cosine = np.sum(vectors[y, x] * expected, axis=1).clip(-1, 1)
        angles.extend(np.degrees(np.arccos(cosine)))
    median, p95 = np.percentile(angles, [50, 95])
    print(f'Decoded direct-v alignment: median {median:.2f}°, p95 {p95:.2f}° ({len(angles)} triangles)')
    if median > 2 or p95 > 10:
        raise ValueError('Decoded flow disagrees with registered UV0/_FURFLOW; check image orientation')


def main():
    rgb = rasterize()
    with tempfile.TemporaryDirectory() as temp:
        png = Path(temp) / 'flow.png'
        raw = Path(temp) / 'flow-raw.ktx2'
        output = Path(temp) / 'flow.ktx2'
        Image.fromarray(rgb, 'RGB').save(png)
        subprocess.run([KTX, 'create', '--format', 'R8G8B8_UNORM', '--assign-tf', 'linear',
                        '--generate-mipmap', '--mipmap-wrap', 'wrap', '--encode', 'uastc',
                        str(png), str(raw)], check=True)
        subprocess.run([KTX, 'deflate', '--zstd', '18', str(raw), str(output)], check=True)
        verify_flow(output, Path(temp))
        data = output.read_bytes()
    encoded = base64.b64encode(data).decode('ascii')
    chunks = [encoded[i:i + 60000] for i in range(0, len(encoded), 60000)]
    for stale in (SOURCE / 'sources/pepper__flow-1024.ktx2').glob('*.json*'):
        stale.unlink()
    names = []
    for index, chunk in enumerate(chunks):
        name = f'sources/pepper__flow-1024.ktx2/{index:03}.json'
        path = SOURCE / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({'data': chunk}, separators=(',', ':')) + '\n')
        path.with_name(path.name + '.prov.yaml').write_text(
            'source: tools/art/bake-pepper-flow.py\n'
            'tool: "Registered master UV0 and _FURFLOW rasterization; KTX-Software UASTC"\n'
            f'date: {AUTHORED_DATE}\nlicense: original\nauthor_role: artist\n'
            'notes: "Linear RGB encodes the rest-space unit vector from [-1,1] to [0,1]."\n')
        names.append(name)
    manifest_path = SOURCE / 'sources.json'
    manifest = json.loads(manifest_path.read_text())
    manifest['maps']['pepper/flow-1024.ktx2'] = {
        'chunks': names, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
        'width': SIZE, 'height': SIZE, 'mimeType': 'image/ktx2', 'colorSpace': 'linear',
        'provenance': {'tool': 'Registered master UV0 and _FURFLOW rasterization; KTX-Software UASTC',
                       'date': AUTHORED_DATE,
                       'notes': 'Linear RGB encodes the rest-space unit vector from [-1,1] to [0,1]. Seam-padded, wrapped full mip chain.'},
    }
    manifest_path.write_text(json.dumps(manifest, indent=2) + '\n')
    print(f'Pepper flow: {len(data)} bytes, {len(chunks)} archive chunks, SHA-256 {hashlib.sha256(data).hexdigest()}')


if __name__ == '__main__':
    main()
