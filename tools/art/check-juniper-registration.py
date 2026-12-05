"""Check Juniper's four shipping albedos against her approved master-UV coat."""
import base64
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
ARCHIVE = 'a762ff6a441ffc3b73dd2d9ed132fd21f42795ad'
SOURCES = 'art/cats/textures'


def archived(path):
    return subprocess.check_output(['git', 'show', f'{ARCHIVE}:{SOURCES}/{path}'], cwd=ROOT)


def thumbnail(path):
    with Image.open(path) as image:
        # At this scale individual hairs and compression noise average out.
        return np.asarray(image.convert('RGB').resize((64, 64), Image.Resampling.BOX), dtype=float)


def extract(source, target):
    subprocess.run(['ktx', 'extract', '--transcode', 'rgba8', str(source), str(target)], check=True)


def main():
    entry = json.loads(archived('sources.json'))['maps']['juniper/body-2048.ktx2']
    encoded = ''.join(json.loads(archived(chunk))['data'] for chunk in entry['chunks'])
    data = base64.b64decode(encoded)
    if hashlib.sha256(data).hexdigest() != entry['sha256']:
        raise ValueError('Corrupt Juniper reference coat')
    with tempfile.TemporaryDirectory() as temp:
        folder = Path(temp)
        reference = folder / 'reference.ktx2'
        reference.write_bytes(data)
        extract(reference, folder / 'reference.png')
        expected = thumbnail(folder / 'reference.png')
        assets = ROOT / 'public/assets/art/cats/textures/juniper'
        for size in (1024, 2048):
            for ext in ('jpg', 'ktx2'):
                path = assets / f'body-{size}.{ext}'
                image = path
                if ext == 'ktx2':
                    image = folder / f'actual-{size}.png'
                    extract(path, image)
                delta = np.abs(thumbnail(image) - expected)
                # Detect displaced islands, including small patches missed by the mean.
                if delta.mean() > 4 or np.quantile(delta, .99) > 16:
                    raise ValueError(f'{path.name}: pigmentation differs from the approved master UVs')
                print(f'{path.name}: mean RGB error {delta.mean():.2f}, p99 {np.quantile(delta, .99):.1f}')


if __name__ == '__main__':
    main()
