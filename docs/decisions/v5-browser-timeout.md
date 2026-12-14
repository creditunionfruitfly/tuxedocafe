# V5 · Allow time for the full software WebGL suite

Accepted for the V5 candidate on 2026-12-14.

## Context

[CI run 49381832573](https://github.com/creditunionfruitfly/tuxedocafe/actions/runs/49381832573) hit the 30-minute job deadline after 99 of 114 browser cases. All four Unleashed cases had passed. The runner spent over two minutes preparing the build, then ran the desktop and phone projects sequentially in software WebGL. The same suite took 24.2 minutes locally.

## Decision

Allow 45 minutes for jobs running the full Playwright suite in pull request CI, Pages build, live smoke and release snapshot workflows. The same tests must pass in every applicable environment. Keep one worker to avoid simultaneous software rendering and retain the existing per-test deadlines and retry policy.

## Consequences

A slow runner has headroom to finish and upload evidence. A stuck job can consume up to 15 more runner minutes. The deployment job retains its own 15-minute deadline. Playable download, runtime, memory, rendering and project spending targets are unchanged.
