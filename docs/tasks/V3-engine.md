# V3 Luxe outdoor runtime
Role: Engine
Goal: Integrate Linden Row traffic, lighting, material response, café window scenery and street inspection. Preserve all Tranquility resident rendering.
Files: src/main.ts, src/scenes/{downtown,street-map,cafe,lookdev,inspection}.ts, src/render/{street-lighting,window-row}.ts, tests/{unit,e2e}/** for these features, tools/engine/luxe/**. Read art/env/sidewalk/**, core assets, tiers, flags, clock and downtown data.
Acceptance: npm run check && npm run build && npm run test:e2e
Budget: existing tier limits, 80 phone draws, 300 desktop, 400 Ultra, 900k submitted triangles. Model tier: GPT-6 Sol.
