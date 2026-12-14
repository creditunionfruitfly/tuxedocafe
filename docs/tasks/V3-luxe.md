# V3 Luxe release candidate
Role: Master
Goal: Integrate V3-residents, V3-linden and V3-engine from baseline 30a0bb4. Deliver connected material and typography assets, photographic reference boards, look-dev, animation compatibility and matched review. Open a green PR with independent sign-offs, leave main alone and keep local Vite running.
Files: V3 task files and paths listed there, docs/budget.md, docs/luxe*, art/review/luxe/**, tools/provenance/**, .github/pull_request_template.md, CI workflow, package scripts, Vite and Playwright configs, .gitattributes, .gitignore, art and audio build/validation scripts and related performance and capture tools.
Plan: Freeze the baseline. Build sources, geometry, surfaces and runtime independently. Integrate, run review and adjust. Validate the offline build and open the release PR for owner review.
Acceptance: npm run assets && npm run check && npm run audio:check && npm run sim:economy && npm run build && npm run test:e2e
Budget: hold all approved Luxe tier limits. Model tier: GPT-6 Sol.
