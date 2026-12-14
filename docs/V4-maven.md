# Maven at Tuxedo Café

The release branch starts at Linden Row `27a4c45`. For the local review, run `npm run dev` and open `/tuxedocafe/?flags=maven&time=13:00`. The flag defaults off. The counter layout and daylight bake are shared. No settings or save migration is needed.

## Playing

Choose **Maven** to approach her, tap her when nearby, or press **E** within 1.65 m. Use the three choices on the pie, number keys, or Tab and Enter. Escape dismisses the current panel. The four orders use the café's normal confirmation and wallet. Catnip is charged on valid placement. Staff cover the chore clock during conversations, busy periods, travel delays and asset failures. Returning from Linden Row resumes the indoor view of the same shift.

Each resident can initiate or decline a visit during optional floor trips. Maven reserves a landing before offering support. A resident who wants space can end the interaction. The existing resident models, recorded audio and clips are unchanged.

## Studio

Open `/tuxedocafe/?lookdev=maven&tier=ultra`. Drag to orbit, scroll or pinch to zoom, and use H to toggle the controls. Choose a tier to see its actual export. Use **Face** for Profile, Above and Front. The **Above** control reproduces the steep inspection angle with `&view=face&angle=0&elevation=55&play=0`. The face and costume can be examined with wireframe or clay materials. **Expressions** pairs the illustrations with the rig. **Motions** plays each animation, including starts and stops.

The following studio views use an isolated cast and ledger. They do not write to the visit. Restart repeats the same initial conditions.

| Query | What to look for |
| --- | --- |
| `&view=cuddle` | Approach, supported lift, hold, descent and independent departure |
| `&view=chores` | Water at 13 s, food at 21 s and litter at 36 s, subject to actual traffic and staff cover |
| `&view=aisle` | Residents approaching the staff route, yielding and replanning |

### Walk study

Use `&view=motions&clip=walk&angle=90` for the profile, then compare 55° and 0°. Watch the elbow as the wrist passes the apron and again as the hand changes direction. The shoulder leads the swing opposite the stepping foot. The forearm, wrist and fingers follow in sequence. The arc narrows for slow steps and turns. The settings in `data/maven-motion.json` use degrees for rotations and phase offsets, and seconds for the speed response.

At 1.16 m/s, sampling both arms on the shipped rig at 30 Hz over frames 58–360 gave the ranges below. Elbow bend is the angle between the upper arm and forearm, with zero at full extension.

| Measure | Earlier walk (`fde883c`) | Revised walk |
| --- | ---: | ---: |
| Elbow bend | 30.5–73.0° | 14.1–25.7° |
| Largest change in one step of the simulation | 10.64° | 1.36° |
| Palm travel from back to front | 43 cm | 42 cm |

Run `node_modules/.bin/vitest run tests/unit/maven-motion.test.ts` to check bend, palm clearance, reach and foot timing at 0.48 and 1.16 m/s.

## Authoring and verification

The editable model is `art/maven/Maven.blend`. Changes to the parametric source live in `art/maven/studio.py` and `art/maven/paint.py`. Run `python tools/art/maven/blender.py` with Blender 4.5's bpy, NumPy and Pillow to regenerate the Blender file and the four runtime GLBs. Normal builds use the checked-in runtime files and validate the bind matrices, morphs, textures and budgets in `npm run assets`. The geometry and rig are original. The portrait sheet and complexion study use generated artwork guided by the owner's reference. The reference itself stays local. The voice bank uses original formant synthesis. Rebuild it with `node tools/audio/maven-bank.ts` and FFmpeg.

Use `npm run assets`, `npm run check`, `npm run audio:check`, `npm run sim:economy`, `npm run build` and `npm run test:e2e`. To repeat the longer simulations and protect the Tranquility cast and Linden Row outputs, run the following after building assets on the same platform.

```sh
MAVEN_MINUTES=60 node_modules/.bin/vitest run tests/unit/maven-shift*.test.ts
shasum -a 256 -c tools/engine/maven/residents.sha256
```

For comparison, use two separate production preview servers on the same machine. The commands below assume the baseline on 4391 and candidate on 4393, with a Metal-capable Chromium installation. The PR reports the measurements. Phone viewports emulate layout and tier settings on the test Mac. WebGL allocations plus JS heap estimate memory and exclude driver overhead. Frame samples are animation callback intervals over 120 frames per view. Start-up compilation can take longer.

```sh
node tools/engine/luxe/profile.mjs http://127.0.0.1:4391/tuxedocafe/ /tmp/before
node tools/engine/maven/profile.mjs http://127.0.0.1:4393/tuxedocafe/ /tmp/after low phone mobile-high desktop high ultra
LIVE_URL=http://127.0.0.1:4393/tuxedocafe/ EVIDENCE_DIR=/tmp/angles node tools/engine/maven/review.mjs ultra,turntable desktop,turntable phone,turntable low,turntable ultra,face,neutral,90 ultra,face,welcoming,45,idle,0,38
```
