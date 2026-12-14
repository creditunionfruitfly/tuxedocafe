# Luxe review

[Play the local development build](http://127.0.0.1:4373/tuxedocafe/) · [Photographic studies and licenses](luxe-references.md) · [Coat pipeline](../art/cats/textures/README.md) · [Street materials](../art/env/sidewalk/materials/README.md) · [Generation prompts](../art/env/sidewalk/materials/prompts.json)

The release branch uses the existing café feature defaults. There is no new save field, economy change, AI routing change or audio replacement. Keep the branch open for owner review. The local URLs require the development server on port 4373.

## Resident review

Choose a name to orbit the resident. The controls switch residents, tier, inspection angle and clip. Select Play to spin the resting model or play a pose. A paused inspection respects the operating system's reduced-motion preference. The comparison sheets pair the Tranquility frame above each Luxe frame. Each has 24 angles and nine detail views. The camera and asset loading harness were backported into the local baseline copy for matching framing.

| Resident | Face | Desktop · LOD0 | Phone · LOD1 | Low · LOD2 |
| --- | --- | --- | --- | --- |
| [Mochi](http://127.0.0.1:4373/tuxedocafe/?lookdev=cat&cat=mochi&view=turntable) | [Inspect](http://127.0.0.1:4373/tuxedocafe/?lookdev=cat&cat=mochi&view=face) | [Compare](../art/review/luxe/mochi-desktop.jpg) | [Compare](../art/review/luxe/mochi-phone.jpg) | [Compare](../art/review/luxe/mochi-low.jpg) |
| [Waffles](http://127.0.0.1:4373/tuxedocafe/?lookdev=cat&cat=waffles&view=turntable) | [Inspect](http://127.0.0.1:4373/tuxedocafe/?lookdev=cat&cat=waffles&view=face) | [Compare](../art/review/luxe/waffles-desktop.jpg) | [Compare](../art/review/luxe/waffles-phone.jpg) | [Compare](../art/review/luxe/waffles-low.jpg) |
| [Pepper](http://127.0.0.1:4373/tuxedocafe/?lookdev=cat&cat=pepper&view=turntable) | [Inspect](http://127.0.0.1:4373/tuxedocafe/?lookdev=cat&cat=pepper&view=face) | [Compare](../art/review/luxe/pepper-desktop.jpg) | [Compare](../art/review/luxe/pepper-phone.jpg) | [Compare](../art/review/luxe/pepper-low.jpg) |
| [Biscuit](http://127.0.0.1:4373/tuxedocafe/?lookdev=cat&cat=biscuit&view=turntable) | [Inspect](http://127.0.0.1:4373/tuxedocafe/?lookdev=cat&cat=biscuit&view=face) | [Compare](../art/review/luxe/biscuit-desktop.jpg) | [Compare](../art/review/luxe/biscuit-phone.jpg) | [Compare](../art/review/luxe/biscuit-low.jpg) |
| [Clementine](http://127.0.0.1:4373/tuxedocafe/?lookdev=cat&cat=clementine&view=turntable) | [Inspect](http://127.0.0.1:4373/tuxedocafe/?lookdev=cat&cat=clementine&view=face) | [Compare](../art/review/luxe/clementine-desktop.jpg) | [Compare](../art/review/luxe/clementine-phone.jpg) | [Compare](../art/review/luxe/clementine-low.jpg) |
| [Juniper](http://127.0.0.1:4373/tuxedocafe/?lookdev=cat&cat=juniper&view=turntable) | [Inspect](http://127.0.0.1:4373/tuxedocafe/?lookdev=cat&cat=juniper&view=face) | [Compare](../art/review/luxe/juniper-desktop.jpg) | [Compare](../art/review/luxe/juniper-phone.jpg) | [Compare](../art/review/luxe/juniper-low.jpg) |
| [Pixel](http://127.0.0.1:4373/tuxedocafe/?lookdev=cat&cat=pixel&view=turntable) | [Inspect](http://127.0.0.1:4373/tuxedocafe/?lookdev=cat&cat=pixel&view=face) | [Compare](../art/review/luxe/pixel-desktop.jpg) | [Compare](../art/review/luxe/pixel-phone.jpg) | [Compare](../art/review/luxe/pixel-low.jpg) |
| [Duchess](http://127.0.0.1:4373/tuxedocafe/?lookdev=cat&cat=duchess&view=turntable) | [Inspect](http://127.0.0.1:4373/tuxedocafe/?lookdev=cat&cat=duchess&view=face) | [Compare](../art/review/luxe/duchess-desktop.jpg) | [Compare](../art/review/luxe/duchess-phone.jpg) | [Compare](../art/review/luxe/duchess-low.jpg) |

Mochi has the shallow heart-shaped notch and dark stripe across the nose leather. Juniper keeps her own amber left and ice-blue right iris, including the batched distant eyes and the image fallback. The plated glints follow each eye normal. The new ear, cheek and shoulder strands cost one extra near draw per desktop shorthair. Their skin binding carries the coat UV and joint influences of the attachment point. Compare [with strands](http://127.0.0.1:4373/tuxedocafe/?lookdev=cat&cat=waffles&view=face) and [without](http://127.0.0.1:4373/tuxedocafe/?lookdev=cat&cat=waffles&view=face&guards=0).

[Locomotion, care, sleep and jumping](../art/review/luxe/poses-0.jpg) · [Blink, contact, play and jaw poses](../art/review/luxe/poses-1.jpg) · [Blink inspection](http://127.0.0.1:4373/tuxedocafe/?lookdev=cat&cat=mochi&view=face&clip=blink&phase=0.36&play=0)

The animation test exercises 67 base and 14 supplementary clips across 8 residents and 3 LODs, or 1,944 combinations and 9,720 time samples. It checks the 65-joint order, binding names, 14 morph targets, finite skin transforms and sampled skinned points, weight sums, fur buffer alignment and the complete triangle count. Peak resident triangles including eyes, socket lining and silhouette geometry are 32,943 / 11,991 / 3,988. The nine mirrored petting paths project onto the new skin. The social planner retains its original meeting distances so the visual edit doesn't change seeded encounters. The pose solver follows the shorter nose, and the POV clearance accounts for the shorter muzzle.

Review limitations include visible faceting on Low eyelids and some angular outlines on the cheeks, trees and car bodywork. The poses are sampled frames. A finite-transform check cannot certify every visual detail throughout a clip.

## Linden Row

[Day](http://127.0.0.1:4373/tuxedocafe/?lookdev=street&view=east&time=12:00) · [Sunset](http://127.0.0.1:4373/tuxedocafe/?lookdev=street&view=west&time=18:00) · [Night](http://127.0.0.1:4373/tuxedocafe/?lookdev=street&view=cafe&time=00:00)

[Desktop contact sheet](../art/review/luxe/desktop-linden.jpg) · [Low contact sheet](../art/review/luxe/low-linden.jpg)

The columns show east, west, the shops, the café entrance and the courtyard. Rows run from dawn through noon, golden hour, sunset, dusk and midnight. The 40 m walk and entry point are unchanged. Street geometry totals 171,812 triangles and 8,130,788 bytes, compared with the previous 6,952,628 bytes. The café loads a 59,209-byte skyline separately. The daylight clock mixes fixture lighting baked into UV1 with the moving beams. The plates use vector-derived lettering and a relief normal for raised enamel. Tiles use packed ORM, repeat UVs and trilinear mipmaps.

## Measurements

[Baseline data](../art/review/luxe/30a0bb4.json) · [Luxe data](../art/review/luxe/profile.json)

Production builds on localhost under /tuxedocafe/, Chromium ANGLE Metal on Apple M5. Tranquility used the local copy of 30a0bb4. The first three tiers use mobile emulation at 844 × 390. Desktop tiers use 1280 × 720. Physical phone performance is unverified. Each sample begins after a 750 ms settling period at 19:00 and covers 120 animation-frame intervals in the café and again after walking through the door. Frames and peaks describe this run only. The render column uses the application's 60-draw interval average. Intervals report median, p95 and longest browser callbacks. Reported memory combines peak tracked WebGL allocations and sampled JS heap. It excludes native, audio decode, compositor and driver overhead.

| Tier | Scene | Baseline → Luxe peak calls | Luxe median / peak triangles | Render ms | Intervals ms | Heap + GL MB | Initial MB |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| low | cafe | 64 → 66 | 187685 / 191425 | 16.7 | 16.7 / 16.7 / 16.8 | 68 + 79 | 12.88 |
| low | street | 39 → 55 | 188611 / 188611 | 16.7 | 16.7 / 16.7 / 16.8 | 78 + 150.8 | 12.88 |
| phone | cafe | 70 → 72 | 191640 / 199120 | 16.7 | 16.7 / 16.8 / 16.8 | 73 + 87.7 | 13.63 |
| phone | street | 39 → 55 | 188611 / 188611 | 16.7 | 16.7 / 16.8 / 16.8 | 124 + 159.5 | 13.63 |
| mobile-high | cafe | 70 → 72 | 191640 / 199120 | 16.7 | 16.7 / 16.8 / 16.8 | 84 + 87.7 | 13.63 |
| mobile-high | street | 39 → 55 | 188611 / 188611 | 16.7 | 16.7 / 16.7 / 16.8 | 124 + 159.5 | 13.63 |
| desktop | cafe | 94 → 99 | 242103 / 275046 | 16.7 | 16.7 / 16.8 / 16.8 | 141 + 227.6 | 14.33 |
| desktop | street | 39 → 101 | 359611 / 361451 | 16.7 | 16.7 / 16.7 / 16.8 | 171 + 313.6 | 14.33 |
| high | cafe | 94 → 99 | 242103 / 275046 | 16.9 | 16.7 / 16.8 / 16.8 | 143 + 216.1 | 14.33 |
| high | street | 39 → 101 | 359611 / 361451 | 16.7 | 16.7 / 16.7 / 16.8 | 171 + 338.7 | 14.33 |
| ultra | cafe | 318 → 299 | 655805 / 655805 | 16.9 | 16.7 / 16.7 / 16.8 | 182 + 268.5 | 12.28 |
| ultra | street | 39 → 101 | 359611 / 361451 | 16.7 | 16.7 / 16.8 / 16.8 | 259 + 397.4 | 12.28 |

During a separate warm-up run we observed isolated 100–117 ms callback gaps on Desktop and Ultra while detail streamed. The final settled sample above did not reproduce those stalls. Initial transfer uses encoded resource bodies up to the playable title. Later downloads, including high-detail cat textures and the street, are separate.

## Reproduction

Run `npm run assets`, `npm run check`, `npm run audio:check`, `npm run sim:economy`, `npm run build` and `npm run test:e2e`. Run `npm run dev -- --host 127.0.0.1 --port 4373` for the links above. With the production preview running, the review scripts accept a base URL with trailing slash and an output directory.

```sh
node tools/engine/luxe/profile.mjs "$BASE" /tmp/luxe-profile
MOTION=1 node tools/engine/luxe/capture.mjs "$BASE" /tmp/luxe-after
TIERS=desktop,low node tools/engine/luxe/capture.mjs "$BASE" /tmp/luxe-street street
node tools/engine/luxe/sheets.mjs /tmp/luxe-before-frames /tmp/luxe-after
```
