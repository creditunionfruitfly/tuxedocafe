# V3 Luxe outdoor release
Role: Master
Goal: Ship the owner-approved Linden Row and the outdoor vista seen through the café windows. The eight Tranquility residents and their textures at 30a0bb4 are final.
Files: V3-linden and V3-engine task paths, docs/budget.md, docs/luxe.md, art/review/luxe/**, .github/pull_request_template.md, CI and Pages workflows, package scripts, Vite and Playwright configs, .gitignore, art and audio validation scripts. Compare the original V3 resident paths with 30a0bb4 for release verification.
Plan: Keep the outdoor changes. Verify all Tranquility cat files, profile the combined build, run the checks, obtain independent review and merge the green release. Verify the Pages deployment and live smoke tests.
Acceptance: npm run assets && npm run check && npm run audio:check && npm run sim:economy && npm run build && npm run test:e2e
Budget: hold existing tier limits. Model tier: GPT-6 Sol.
