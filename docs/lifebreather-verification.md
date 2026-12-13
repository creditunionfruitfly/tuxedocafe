# Lifebreather verification

## First visit with all eight residents

These measurements use a production preview at the café base path, with a fresh Chromium context for each tier and no feature query. The physical computer is an Apple M5 Mac running Chrome for Testing through Metal. Desktop profiles use a 1280 × 720 viewport. The three mobile profiles emulate 844 × 390 landscape with touch and device scale factor 2 on that same Mac. No physical phone measurements are available.

| Profile | Draws | Triangles | Frame ms | First play MB | Renderer MB | Incremental MB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Phone (emulated) | 64 | 196,646 | 16.7 | 13.05 | 448 | 411 |
| Low Phone (emulated) | 58 | 188,951 | 16.7 | 12.31 | 423 | 359 |
| Mobile High (emulated) | 64 | 196,646 | 16.7 | 13.05 | 451 | 382 |
| Desktop Default | 79 | 238,629 | 16.7 | 13.76 | 553 | 529 |
| Desktop High | 79 | 238,629 | 16.7 | 13.76 | 549 | 516 |
| Desktop Ultra | 342 | 762,751 | 16.7 | 11.92 | 638 | 641 |

At 13:00 café time, sum encoded resource and document bytes when Start becomes available. Enter a visit, wait six seconds, then sample 360 animation frames facing the starting view. Draws and triangles are the highest observed counters. Frame time is the game's final 60-submission average. Outdoor and Perk packs load on demand. Subsequent high-resolution coats are outside the first-play total.

Renderer MB is the higher of two resident memory samples from the largest renderer process, taken after warm-up and at the end. Incremental MB estimates the change in combined renderer and GPU process resident memory relative to the blank context. Both are process estimates in decimal MB. Shared pages, browser overhead and driver allocations prevent exact per-tab GPU attribution.

In the earlier cast-enabled comparison at 15:00, Desktop Default submitted 524,851 triangles in 238 draws with 42.74 MB of entry resources. The optimized view submitted 234,893 triangles in 77 draws with 13.75 MB. Phone emulation went from 141 draws and 31.56 MB to 64 draws and 13.05 MB. Low went from 85 draws to 58. A separate Waffles and Pixel contact scene reached 82 draws on Desktop Default, 292 on Ultra, 60 on Phone and 54 on Low.

## Checks to reproduce

1. Run `npm run assets`, `npm run audio:check`, `npm run check` and `npm run build`. The hand has 14,962 triangles and 25 joints. The street has 61,532 triangles in 5,936,324 bytes. The five Perk models share a 952,352-byte pack. The build checks grip sockets and harness deformation across six build presets.
2. Run `npm run test:e2e`. The suite covers the ordinary URL, existing cast links, both cameras, switching quality, guided contact, preview return, the water chore, repeat door use and an interrupted street download. CI retains screenshots and traces with each run. Its software rasterizer checks functionality.
3. Replay the social tests at 30, 60 and 144 render frames per second. All 28 relationships use the same 30 Hz simulation. Guided surface tests cover eight residents, nine regions and both hands. Compare the approach, contact and release from the patron and resident cameras.
4. Check `?lookdev=perks` and the in-café Perks pie. On this Mac, native Safari opened the café and harness grip. WebKit touch and Chromium traversed the door and the five grip previews. The stereo test in `tools/audio/check-street.mjs` checks panning, mute and transition tails. The 63 owner-supplied cat takes remain unchanged. See the [recording requests](lifebreather-recordings.md).
5. After deployment, compare `version.json` with the merged commit and run the live suite with `EXPECT_COMMIT` set to that SHA. Pages performs this last check against the public base path.
