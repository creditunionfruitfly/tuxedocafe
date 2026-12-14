# V3 Luxe runtime
Role: Engine
Goal: Integrate the approved Luxe traffic, fixture and vehicle lighting, material response and window scenery. Review shared cat shader changes and integration.
Files: src/scenes/{downtown,street-map,cafe,lookdev,cat-view}.ts, src/main.ts, src/render/**, src/cats/**, src/interaction/{contact,guided,closeup}.ts, tests/{unit,e2e}/** for affected features, tools/engine/**. Read art/env/sidewalk/**, core assets, tiers, flags, clock, downtown and resident data. Coordinate review tools, look-dev and resident hooks with Master.
Acceptance: npm run check && npm run build && npm run test:e2e. Use master/v3-luxe for integration only. No merge or deployment.
Budget: existing tier limits, 80 phone draws, 300 desktop, 400 Ultra, 900k submitted triangles. Model tier: GPT-6 Sol.
