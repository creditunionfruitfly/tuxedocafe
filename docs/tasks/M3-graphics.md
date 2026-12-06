# M3 lighting and facial detail

The graphics work follows the approved resident fur shader on `18ebd6b`. It uses the existing M3 allocation and the desktop and phone budgets in README.

1. **Engine, Ultra and cat shadows.** Add a selectable desktop tier with runtime raycast global illumination from the café’s natural light sources. Demonstrate window visibility, colored indirect light, and moving cat shadows on every tier above Low. Record full-frame measurements and capture the same café camera on the baked and Ultra paths.
2. **Engine, local daylight.** Drive the sun, moon, visible sky, exterior and interior illumination from the player’s local clock. Capture clear daylight, overcast, sunset and moonlight under reproducible conditions. Keep wall-clock time in the rendering layer.
3. **Artist, resident faces.** Use each description in `data/cats.json` to find real reference photographs. Record the credited sources and the anatomical details they informed. Compare all eight residents at matched angles and verify their coat registration, eye colors, facial morphs and LODs.

The review includes the editable work, rendered comparisons, budget measurements and `npm run check && npm run build && npm run test:e2e`. Art exports also go through `npm run assets`.
