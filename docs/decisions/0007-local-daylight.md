# A local clock for the café sky

The café uses the player’s device clock on every tier. The authored 24-hour arc rises at 06:00 and sets at 18:00 local civil time. It models a shared café orientation without collecting the player’s location. A continuous cloud schedule blends between seeded samples of the local calendar date. Overcast light is softer, sunset warms the window and the moon becomes the directional light at night. This is an atmospheric simulation independent of live weather services.

The render clock samples on entry, at minute boundaries and when a tab becomes visible again. It can redraw an idle title or lookdev view. Simulation, resident behavior and saves stay independent of wall-clock time. Ultra recomputes bounced light every minute near sunrise and sunset, and every five minutes or a change in cloud-cover band during the rest of the day. Its directional light and sky follow the current minute between solves. On the other tiers, colored diffuse light, room probes and local pools of warm pendant light relight the existing atlas. The static atlas retains its original occlusion.

The window and garden share one directional sky. The renderer reuses the six faces of the authored sky primitive around the camera. The garden pines and window frames remain in world space, so they occlude the same clouds, sun and moon from both sides of the window.

## Reviewing the cycle

Open `?lookdev=cafe&view=window` for the window or `?lookdev=cafe&view=outdoor` for the garden. Both support orbiting. Select `tier=ultra` to see the runtime light transport. Append `time=HH:MM` and `weather=clear` or `weather=overcast` for repeatable comparisons. Ordinary visits use local time and the café’s evolving weather.

The matched views cover 06:30 sunrise, clear and overcast noon, 17:30 sunset and midnight. A second pair compares the room at noon and midnight on both Ultra and the baked Desktop tier. [Window](../../review/m3-lighting/phase2-window-daylight.webp) · [Garden](../../review/m3-lighting/phase2-outdoor-daylight.webp) · [Interior lighting](../../review/m3-lighting/phase2-room-day-night.webp)

All 14 production captures completed without a browser error or failed asset request. Across the Ultra captures, the worker solved the room in 841–958 ms. Translating the test camera by (50, 20, −40) metres produced the same sky pixels at the same orientation. Seven viewing directions showed continuous coverage. [Capture measurements](../../review/m3-lighting/phase2-metrics.json)

## Incandescent night interiors

At midnight the three pendants emit four times their former light at a calibrated 2700 K. A broad, pale return from the ceiling lifts the ambient level enough to see the tables, seats and floor between the lamps. Ultra traces the light against the room surfaces. The other tiers use the same warm hue and pendant positions, with the contribution fading at the room boundary. Daytime retains the original lighting.

Ultra keeps separate interior and exterior irradiance in the same four textures. At night the worker traces the original lighting on the 598 boundary probes used by outdoor receivers, alongside the 1,170 probes used for the brighter room. This adds 37,440 bytes of Ultra GPU storage, bringing the four textures to 74,880 bytes total. The number of shader samples and draw calls stays the same. The outdoor field also prevents the brighter room from lighting the pine trees seen through the window.

In the matched clear-midnight room view, the sampled floor and furniture reached 6.13 times their former display luminance on Ultra and 2.16 times on baked Desktop. The Ultra garden at midnight and both noon control images matched the previous build pixel for pixel. The tests used Chromium software WebGL. [Room comparison](../../review/m3-night-lighting/night-before-after.webp) · [Window and garden](../../review/m3-night-lighting/night-window-exterior.webp) · [Measurements and capture conditions](../../review/m3-night-lighting/night-comparison.json)
