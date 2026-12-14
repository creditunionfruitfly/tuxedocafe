# Linden Row material sources

The six square plates are original built-in image generation runs. The exact prompts live in [prompts.json](prompts.json). Each plate is identified by the same stem as its prompt and sidecar. No reference photographs enter the pipeline.

`npm run assets` reads the checked-in tiles, relief and signs JSON files offline. The street GLB embeds the compressed color, normal and packed ambient occlusion, roughness and metalness images. The scene samples the full image of each tiling surface with trilinear mips. This avoids bleeding adjacent surfaces at distance. Only the non-repeating sign rectangles share one atlas. The distant window backdrop is a separate 59 kB JPEG decoded from the same skyline tile. All distances in `../materials.ts` are metres.

## Reauthoring

1. For the optional signage bake, place [Crimson Text SemiBold and Bold Italic](https://github.com/google/fonts/tree/main/ofl/crimsontext) and [Lato Bold](https://github.com/google/fonts/tree/main/ofl/lato) in a local directory named as in `signage.mjs`. Both families are licensed under the SIL Open Font License 1.1. Only the rasterized lettering ships. Run `node art/env/sidewalk/materials/signage.mjs FONT_DIRECTORY` using Playwright Chromium.
2. With the six LFS PNGs present, run `node art/env/sidewalk/materials/derive.mjs` from the repository root using sharp 0.35.5. This crops the plates, blends repeat boundaries, estimates height gradients and micro-occlusion, sets per-surface roughness and reserves high metalness for exposed alloy and trim. The shop signs get a separate relief normal from the letter shapes. The generated tiles are material estimates, not measured scans.
3. Run `npm run assets && npm run check`. The exporter checks UVs and the glTF triangle and stream limits. Clock-driven lighting uses the independent UV1 bake.
