"""Author seamless pale-pine, satin clear coat and grain maps from a periodic growth field."""
import base64
import io
import json
from pathlib import Path

import numpy as np
from PIL import Image

root = Path(__file__).parent
rng = np.random.default_rng(2704)
v, u = np.mgrid[0:1024, 0:1024] / 1024 * 2 * np.pi


def field(horizontal, vertical):
    # Finite integer frequencies keep value and derivatives periodic at all four borders.
    noise = rng.standard_normal((1024, 1024))
    weights = np.exp(-((np.fft.fftfreq(1024) * 1024 / vertical)[:, None] ** 2
                       + (np.fft.rfftfreq(1024) * 1024 / horizontal)[None, :] ** 2))
    smooth = np.fft.irfft2(np.fft.rfft2(noise) * weights)
    return smooth / smooth.std()


fiber = field(410, 28)
tint = field(23, 3)
rings = 92 * u + 4.8 * np.sin(5 * u + np.sin(v)) + 3 * field(6, 2)
# Occasional closed grain eyes, with ripple spacing widening away from the knot.
for x, z in [(2, 3.3), (5.7, .7), (3.4, 5.1)]:
    distance = (1 - np.cos(u - x)) * 62 + (1 - np.cos(v - z)) * 4.5
    rings -= 19 * np.exp(-distance)
    tint -= np.exp(-distance * 9) * 3
latewood = ((np.cos(rings) + 1) * .5) ** 5
light = 4.1 * tint + 4.3 * fiber + field(485, 152) * 2.6 - 10.5 * latewood
rgb = np.clip([219, 197, 170] + light[:, :, None] * [1, 1.06, 1.1], 0, 255).astype('uint8')
linear = ((rgb / 255 + .055) / 1.055) ** 2.4
# Surface energy is very low after the clear coat. Tangent +Y points up the image.
relief = (fiber * .010 - latewood * .041).reshape(512, 2, 512, 2).mean((1, 3))
normal = np.stack([np.roll(relief, 1, 1) - np.roll(relief, -1, 1),
                   np.roll(relief, -1, 0) - np.roll(relief, 1, 0), np.ones_like(relief)], axis=2)
normal /= np.linalg.norm(normal, axis=2, keepdims=True)
normal = np.rint((normal + 1) * 127.5).astype('uint8')
orm = np.zeros((256, 256, 3), dtype='uint8')
orm[:, :, 0] = 255
orm[:, :, 1] = np.rint(86 + np.abs(relief).reshape(256, 2, 256, 2).mean((1, 3)) * 270)
family = dict(tileMeters=1.16, normalScale=1, colorSpace='srgb-albedo; linear-normal-orm',
              meanLinear=linear.mean((0, 1)).tolist(), maps={})
for name, pixels, codec in [('albedo', rgb, 'jpeg'), ('normal', normal, 'png'), ('orm', orm, 'png')]:
    image, data = Image.fromarray(pixels), io.BytesIO()
    image.save(data, codec, quality=94, optimize=True)
    family['maps'][name] = dict(mimeType='image/' + codec, width=image.width, height=image.height,
                               data=base64.b64encode(data.getvalue()).decode())
(root / 'sources/pine.json').write_text(json.dumps(family, separators=(',', ':')) + '\n')
manifest = root / 'pbr-sources.json'
index = json.loads(manifest.read_text())
index['families']['pine'] = 'sources/pine.json'
manifest.write_text(json.dumps(index, indent=2) + '\n')
