# Unleashed · V5 candidate

This branch starts at `1e89448` and enables `unleashed` by default. Keep the release on the candidate branch until the owner requests a merge.

## A walk with a regular

Choose Harness walk in the wallet, at the Perks counter, through Maven or from a resident’s Perks menu. The free preview remains available. Pick a resident to see how they feel about a walk. Build trust through quiet visits or play. If they accept, Maven helps with an **automatic fitting**. Cancel any time before leaving for free. The shared wallet records the C$20 rental and its resident together when both the street and the harness are ready.

Walk or tap a spot as usual. The lead gently limits outward movement, and quick jumps are disabled. Looking around temporarily suspends the camera assistance. Crouch with C, reassure with R, or invite attention with I. All three are also buttons. The resident decides when to come close. Use **Head back inside** or Escape to return. A second press completes the return immediately if the path is blocked. The journal keeps notes from discoveries. A walk has no clock or score.

## Inspection

Open the following query strings at the preview base. Each harness study uses an in-memory visit. It skips the normal wallet, save database and storage listeners. Changing a study restarts the scene. The free equipment preview is still available at `?lookdev=perks&perk=harness`.

| Study | Query |
| --- | --- |
| Choose a resident | `?lookdev=harness` |
| Hold on the automatic fitting | `?lookdev=harness&cat=waffles&view=fitting` |
| Side gait | `?lookdev=harness&cat=juniper&view=gait&angle=side` |
| First-person lead and changing slack | `?lookdev=harness&cat=mochi&view=leash` |
| Night moths | `?lookdev=harness&cat=biscuit&view=lamp&time=21:00` |

Other encounters are `planter`, `door`, `bench`, `window` and `leaf`. Select `player`, `front`, `side`, `above` or `pavement` for the camera. Non-player angles use an off-camera handler. Append `&left=1`, `&reduced=1`, `&weather=overcast` or `&clean=1` to study variations. The studio pause and replay controls never affect ordinary visits.

## Recovery and verification

Schema 7 migrates schema 6 visits without resetting the ledger. An interrupted invitation is unpaid. A paid visit reserves its resident before the first indoor tick, reconnects in the courtyard and restores the discoveries already rewarded. If the street cannot reopen, the resident stays inside and the rental is refunded. Tuning lives in `data/harness.json` and the price in `data/economy.json`.

Run the six acceptance commands listed in `docs/tasks/V5-unleashed.md`. Check the protected cast and street with `shasum -a 256 -c tools/engine/maven/residents.sha256`. Sample a running preview on Metal with the following command.

```sh
node tools/engine/unleashed-review.mjs http://127.0.0.1:4392/tuxedocafe/ /tmp/tux-v5/review phone,mochi desktop,waffles low,biscuit mobile-high,juniper high,mochi ultra,waffles
```

The report includes animation-frame intervals, WebGL submission intervals, rolling game frame time, peak draws and triangles, JavaScript heap and tracked WebGL memory for fitting, walking, crouching and returning. The memory estimate excludes native driver and browser overhead. Phone layouts are emulated. The lead uses simplified obstacle volumes, so close poses can briefly intersect the coat.
