# M3 resident fur and the shell budget

The shared pelt now shades strands for all eight residents. The café uses the existing `cats` flag. Each resident can also be inspected with `?lookdev=cat&cat=<id>`. The comparison starts at the approved mesh commit `9603852f6ab732be19b4a9a443b80c0103940411`.

## Material and assets

The existing standard fur material samples two textures per fragment. The 1024² linear RGB flow map encodes the rest-space growth direction. The shader transports that tangent through the posed surface to light the hair. A repeating 256² tile supplies strand coverage in linear red, with growth along tile +V. Changes in coverage along a shaft distinguish its root from its tapered tip.

At asset build time a least-squares solve follows each resident’s own decoded flow over each indexed fur island. It integrates distance along and across the hair in metres. This keeps the strand pattern continuous over curved cheeks, flanks and ruffs. Rotating separate patches of the tile produced visible joins on Duchess’s pale coat during review.

The renderer reads three values per vertex. The first fetches the two fitted coordinates from a small RG32F texture indexed by the original vertex ID. The other two read regional length (coat-mask alpha × 35 mm) and average strand coverage (the tile’s 1×1 mip). Subtracting that average preserves the underlying pigment. Pixel keeps his black-coat rim. Batched leather, mouth and inner ears are excluded. All resident meshes, indices, UVs and material draw groups keep their original data.

The asset manifest selects KTX2 first and then any resident PNG or JPEG supplied for that map. The coat fallback requires PNG for its alpha channel. An incomplete optional set uses the resident’s original material finish. Pepper’s missing map was rasterized from the approved LOD0 `_FURFLOW` on the existing UVs. Decoded KTX2 vectors sampled at triangle centroids agreed with the mesh to 0.47° median and 6.69° at the 95th percentile. All eight albedos and marking channels are the approved inputs.

## Full-frame shell gate

The owner approved 300,000 submitted triangles and 300 draws on Desktop and 80 draws on Phone on 2026-11-15. These are full-frame limits. The per-asset triangle caps in ADR 0004 apply separately.

The table shows **draw calls / submitted triangles**. Each entry was identical before and after enabling fragment fur. Both runs used the production renderer, café lighting, seeded initial positions, eight residents with Duchess’s existing cards, and the same 960 × 720 viewport. The counters include the output pass and each tier’s native shadow passes. The hand was absent from both runs.

| Tier | Entry, room only | Entry, all residents | Wide, room only | Wide, all residents |
| --- | ---: | ---: | ---: | ---: |
| Desktop Default and High | 130 / 287,601 | 339 / 747,673 | 133 / 287,753 | 342 / 747,825 |
| Phone and Mobile High | 64 / 143,725 | 137 / 237,465 | 67 / 143,877 | 140 / 237,617 |
| Low Phone | 64 / 143,725 | 81 / 173,861 | 67 / 143,877 | 84 / 174,013 |

**Shell count is zero on every tier.** The starting full-cast frame already exceeds the draw limit on all five tiers and the triangle limit on Desktop. Re-evaluate Duchess’s ruff and tail after full-cast rendering fits those limits. The room-only geometry count cannot establish headroom for the residents.

The 24 authored maps newly loaded for the full cast total 7,101,110 bytes. Each resident also loads the fitted coordinates for its selected LOD. These add 802,240 bytes across the cast on Desktop, 371,264 on Phone and 151,040 on Low Phone. The 24 authored maps occupied 23,069,312 bytes of transcoded mips in the test renderer. Physical phone frame time and memory were not measured.

On the emulated Phone tier, Chromium’s SwiftShader took 103.7 ms before and 106.5 ms after at the median. The 95th percentile was 110.5 ms before and 121.0 ms after. Each run used five warm-up frames and 20 measurements in the full-cast entry view. A one-pixel readback synchronized each measurement with completion of the rendered frame.

## Duchess

**Keep `addDuchessFur` as the longhair silhouette overlay.** The comparison holds the shaped, skinned pelt, pose, focus and lighting fixed. Hiding only the ribbons removes the tips below the ruff and along the outer tail. The fragment finish supplies surface detail beneath them. The existing cards still carry the outline of her 28–35 mm coat. [Ruff, cheek, flank and tail comparison](../../review/m3-fur/duchess-detail.jpg)

The Artist reviewed matched chest, cheek, flank and tail views on all eight residents. Across the flank crops, the largest mean change in an RGB channel was 0.55 on a 0–255 scale. Duchess’s tail still shows faint chevrons at extreme native-resolution magnification. The standard café view showed her cream silhouette and individual tufts.

## Visual review

- [All eight residents in the production lookdev viewer, from face to rear three-quarter](../../review/m3-fur/lookdev.jpg)
- [Native-resolution flank crops, baseline and fragment finish](../../review/m3-fur/macro-flank-1to1.png)
- [Matched Low Phone coats](../../review/m3-fur/low-compare-three.jpg)
- [Full-cast measurements, camera settings and memory](../../review/m3-fur/summary.json)

Run `npm run assets && npm run check && npm run build && npm run test:e2e` for acceptance. On a local production build, `node tools/engine/fur-review/studio.mjs` reproduces the lookdev sheet. The café capture tool accepts a Vite port, an output directory and a mode (`counts`, `shots`, `macro` or `timing`). Run it against the baseline and candidate with the same capture tool in both checkouts, then use `boards.py` to assemble matched images.
