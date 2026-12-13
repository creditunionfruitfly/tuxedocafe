# Lifebreather integration and release
Role: Master

Implement the approved plan in separate role branches. Coordinate M5-lifebreather-social, M5-lifebreather-models and LB-3-petting. Cover exterior and Perks (README Rendering, Hand, Chores and Asset pipeline), environmental audio and requests (README Audio), performance (README tiers and budgets), verification and release (README Playtest builds). Use the named tasks' contracts plus data/*.json, src/main.ts, core/{assets,events,flags,tiers}, scenes, input, rendering, audio and UI integrations, tools/art, art/env/sidewalk, art/perks and their public outputs, audio/sfx, related tests and Playwright configs, assets/build/provenance scripts, CI workflows, docs/budget.md. Keep the normal route gated until all tiers meet §5. Model tier Sol.

Run npm run assets, npm run audio:check, npm run check, npm run build, npm run test:e2e and verify Pages and npm run test:live on release. Record hardware and emulation separately. Do not count a software rasterizer as a physical phone.
