# Tranquility verification

The ordinary café URL starts with all eight residents and Tranquility enabled. The review branches cover the [shared layout and economy](https://github.com/creditunionfruitfly/tuxedocafe/pull/113), [sound](https://github.com/creditunionfruitfly/tuxedocafe/pull/114), [environment](https://github.com/creditunionfruitfly/tuxedocafe/pull/115), [cat behavior](https://github.com/creditunionfruitfly/tuxedocafe/pull/116), [seated scenes](https://github.com/creditunionfruitfly/tuxedocafe/pull/117), [wallet and controls](https://github.com/creditunionfruitfly/tuxedocafe/pull/118) and [playable integration](https://github.com/creditunionfruitfly/tuxedocafe/pull/119). Only the complete release goes to main.

## Production preview

Run `npm run assets`, `npm run build` and `npm run preview -- --host 127.0.0.1 --port 4286`. With the preview running, use `node tools/engine/tranquility-profile.mjs phone low desktop` on a Metal Mac. Each profile starts a fresh Chrome headless shell. Phone and Low use an emulated 844 × 390 touch viewport at 2×. Desktop uses 1280 × 720. These measurements were made on an Apple M5. Physical phone performance remains unmeasured.

| Profile | Frame ms | Draws | Triangles | First play MB | Renderer MB |
| --- | ---: | ---: | ---: | ---: | ---: |
| Phone | 16.7 | 70 | 197,342 | 13.73 | 409 |
| Low | 16.7 | 64 | 189,647 | 12.98 | 393 |
| Desktop Default | 16.7 | 85 | 239,325 | 14.43 | 513 |

The visit begins at 13:00 café time. The run counts encoded resource bytes through Start, dismisses the guide, warms for six seconds and samples 360 animation frames. Draws and triangles are maxima. Frame time is the last 60 submitted frames averaged by the game. Memory is the higher of two samples of the largest renderer’s resident size in decimal MB. This estimate excludes separate GPU process allocations.

## Regression checks

- Run `npm run audio:check` for the twelve new procedural activity cues and all 63 owner-supplied cat takes. Run `npm run check` for type checking, lint, 281 tests and 359 provenance checks.
- Run `npm run sim:economy` for the base chores. The 2,000 runs averaged C$85.7 per hour and 24.1% of play time. The one-time C$10 stipend and the hourly C$50 trash payment are separate.
- Run `npm run test:e2e` against the production build. The visit suite carries the bowl through the tap and mat steps. The Tranquility suite migrates a returning patron, checks the wallet and journal, pours food, scoops litter, tries the bin early and collects at exactly one hour. It reloads the paid balance and tries all three indoor toys. The seated suite checks the receipt, one coffee charge, free reading, focus and recovery after Stand. CI keeps desktop and touch screenshots with the run.
- Confirm the public `version.json` matches the merged commit. The Pages workflow runs the browser suite against the deployed base path with that commit pinned.
