# Krasivaya Barista
Role: Master
Plan from 27a4c45. Coordinate V4-art, V4-engine and V4-audio in parallel. Own data/flags.json, dialogue and motion data, docs, provenance, fonts, portrait studies, café aisle and bake in art/env/cafe, tools/art and data/cafe-layout.json. Integrate the role work in src/main.ts, src/{interaction,scenes,ui,render,core,anim}/**, tests/{unit,e2e}, tools/engine, index.html and build plumbing. Read the V3 and T2 handoffs, matching config, scripts, preview and CI files, and the referenced café, resident, sound, economy and street interfaces and assets as needed for integration and hash checks.
1. Protect resident and outdoor assets, prepare role contracts and flag. Profile baseline.
2. Request owner review of first textured turntable, face angles and portrait before final art. Continue game integration during review.
3. Verify the six tiers, gameplay, accessibility and provenance. Run npm run assets, npm run check, npm run audio:check, npm run sim:economy, npm run build and npm run test:e2e.
4. Collect independent role sign-offs and open a single green release PR. Leave main, deployment and the release branch untouched pending owner approval.
Budget: 80 Phone draws, 300 Desktop/High, 400 Ultra, 900k triangles, 20 MB playable. Model tier GPT-6.
