# Linden Row and the café vista

## Final resident art

The owner approved the **Tranquility cat models and textures as final** for Mochi, Waffles, Pepper, Biscuit, Clementine, Juniper, Pixel and Duchess. The source of record is [Tranquility at 30a0bb4](https://github.com/creditunionfruitfly/tuxedocafe/tree/30a0bb481741d79889c1a4c5ed677498c3a5c353/art/cats). This release keeps the same models, coats, texture fallbacks, fur phases, shaders, animation bindings and interaction surfaces. The 137 generated cat assets and their 137 provenance records matched the Tranquility build byte for byte.

## Outdoor review

[Window vista](https://creditunionfruitfly.github.io/tuxedocafe/?lookdev=cafe&view=window) · [Street materials](../art/env/sidewalk/materials/README.md) · [Generation prompts](../art/env/sidewalk/materials/prompts.json)

[Day](https://creditunionfruitfly.github.io/tuxedocafe/?lookdev=street&view=east&time=12:00) · [Sunset](https://creditunionfruitfly.github.io/tuxedocafe/?lookdev=street&view=west&time=18:00) · [Night](https://creditunionfruitfly.github.io/tuxedocafe/?lookdev=street&view=cafe&time=00:00)

[Desktop contact sheet](../art/review/luxe/desktop-linden.jpg) · [Low contact sheet](../art/review/luxe/low-linden.jpg)

The columns show east, west, the shops, the café entrance and the courtyard. Rows run from dawn through noon, golden hour, sunset, dusk and midnight. The 40 m walk and entry point are unchanged. Street geometry totals 171,812 triangles and 8,130,788 bytes, compared with the previous 6,952,628 bytes. The café loads a 59,209-byte skyline separately. The daylight clock mixes fixture lighting baked into UV1 with the moving beams. The plates use vector-derived lettering and a relief normal for raised enamel. Tiles use packed ORM, repeat UVs and trilinear mipmaps.

## Measurements

[Baseline data](../art/review/luxe/30a0bb4.json) · [Release data](../art/review/luxe/profile.json)

Production builds on localhost under /tuxedocafe/, Chromium ANGLE Metal on Apple M5. Tranquility used the local copy of 30a0bb4. The first three tiers use mobile emulation at 844 × 390. Desktop tiers use 1280 × 720. Physical phone performance is unverified. Each sample begins after a 750 ms settling period at 19:00 and covers 120 animation-frame intervals in the café and again after walking through the door. Frames and peaks describe this run only. The render column uses the application's 60-draw interval average. Intervals report median, p95 and longest browser callbacks. Reported memory combines peak tracked WebGL allocations and sampled JS heap. It excludes native, audio decode, compositor and driver overhead.

| Tier | Scene | Baseline → release peak calls | Release median / peak triangles | Render ms | Intervals ms | Heap + GL MB | Initial MB |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| low | cafe | 64 → 66 | 187657 / 191393 | 16.7 | 16.7 / 16.7 / 16.8 | 61 + 71.9 | 13.04 |
| low | street | 39 → 55 | 188611 / 188611 | 16.7 | 16.7 / 16.8 / 16.8 | 86 + 143.6 | 13.04 |
| phone | cafe | 70 → 72 | 191616 / 199088 | 18.3 | 16.7 / 16.8 / 16.8 | 67 + 80.9 | 13.79 |
| phone | street | 39 → 55 | 188611 / 188611 | 16.9 | 16.7 / 16.8 / 16.8 | 81 + 152.6 | 13.79 |
| mobile-high | cafe | 70 → 72 | 191616 / 199088 | 16.7 | 16.7 / 16.8 / 16.8 | 55 + 80.9 | 13.79 |
| mobile-high | street | 39 → 55 | 188611 / 188611 | 16.7 | 16.7 / 16.7 / 16.8 | 73 + 152.6 | 13.79 |
| desktop | cafe | 94 → 96 | 233599 / 262298 | 17.2 | 16.7 / 16.7 / 16.8 | 94 + 205.5 | 14.49 |
| desktop | street | 39 → 101 | 359611 / 361451 | 16.7 | 16.7 / 16.8 / 16.8 | 123 + 290.3 | 14.49 |
| high | cafe | 94 → 96 | 233599 / 262298 | 17.2 | 16.7 / 16.7 / 16.8 | 95 + 205.5 | 14.49 |
| high | street | 39 → 101 | 359611 / 361451 | 16.7 | 16.7 / 16.7 / 16.8 | 148 + 315.5 | 14.49 |
| ultra | cafe | 318 → 294 | 632781 / 632781 | 16.7 | 16.7 / 16.7 / 16.8 | 135 + 230.8 | 12.43 |
| ultra | street | 39 → 101 | 359611 / 361451 | 16.7 | 16.7 / 16.7 / 16.8 | 149 + 341.8 | 12.43 |

The initial transfer includes encoded resource bodies through the playable title. Street assets stream after the door action. The phone emulation measured 16.7 ms median callbacks and an 18.3 ms indoor render average.

## Reproduction

Run the acceptance commands in [the outdoor release task](tasks/V3-luxe.md). Start the production preview with `npm run preview`, then capture measurements and street contact sheets with the following commands.

```sh
BASE=http://127.0.0.1:4173/tuxedocafe/
node tools/engine/luxe/profile.mjs "$BASE" /tmp/linden-profile
node tools/engine/luxe/capture.mjs "$BASE" /tmp/linden-street
```
