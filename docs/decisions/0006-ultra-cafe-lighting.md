# Desktop Ultra lighting and cat shadows

Desktop Ultra is selected in Visual quality or with `?tier=ultra`. Use `?tier=ultra&flags=cats` to include the residents. It shares the desktop mesh and texture profile. The regular benchmark measures the baked scene and can select up to Desktop high.

## Light transport

On entry, a worker builds a bounding-volume hierarchy from the transformed triangles in the loaded café. The shop window opens to the sky between its mullions. The roof, side walls and closed entry door block rays. The garden trees and window frames cast shadows. The painted sky serves as the exterior light boundary. The room’s emissive pendant surfaces also contribute.

The worker traces 96 directions at each of 1,170 locations, with up to three diffuse surface bounces. It also samples the visible solid angle of the broad 4 × 2 m skylight outside the window and the room’s emissive geometry. The authored daylight source supplies 550 W at full intensity. The window frames, walls and furniture occlude those samples. Skin, fur, furnishings and the hand interpolate directional irradiance and broad glossy reflections from the same four half-float textures (37,440 bytes). Direct sunlight uses the shadow map, preserving the moving silhouettes of the cats.

The BVH contains fixed geometry. Cats, the hand and carried bowls receive bounced light as they move. Their movement does not trigger a new bounce solve. Ultra loads the worker on demand and skips the café bake and its probe file. If a worker fails at startup, the café restores its original materials and loads the baked path.

## Cat shadows by tier

On Desktop high, Desktop default, Mobile high and Mobile medium, a shared 256² texture projects the current pose of the eight rigs onto upward-facing receivers. It uses the first receiving surface along the light direction, so a cat on a table casts onto the table. Capsule projections follow the head, chest, legs, ears and tail. The texture uses 256 KiB of GPU memory and adds zero draws. The projection softens features smaller than a texel and omits vertical walls. Low allocates no cat shadow texture. Ultra uses the actual skinned shadow map.

## Full-cast measurements

Measured in Chromium with SwiftShader at 1024 × 640, with all eight residents and the hand loaded in the entry view. The counts include the renderer’s shadow and output passes.

| Tier | Draw calls | Submitted triangles |
| --- | ---: | ---: |
| Ultra | 339 | 747,789 |
| Desktop default | 235 | 518,197 |
| Phone | 138 | 237,593 |
| Low | 82 | 173,989 |

Ultra’s worker built and solved the 141,504-triangle static room in 881 ms on this machine. The Phone control run disabled only the new shadow atlas. Both runs submitted 138 draws and 237,593 triangles. Updating the eight shadow poses took 0.116 ms on average. Software GPU medians were 102.4 ms in the control and 101.8 ms with shadows. Physical phone performance is unverified. The existing full-cast scene still exceeds the 80-draw Phone budget and the 300,000-triangle desktop budget. Ultra also exceeds the 300-draw desktop budget. [Earlier full-cast measurements](0005-resident-fur.md)

Compare the matched room views and the same Mochi pose with the shadow toggled. A second sheet shows how the shadow responds when Mochi moves or the light turns. [Room and shadow comparison](../../review/m3-lighting/phase1-room-shadow.webp) · [Mochi in motion](../../review/m3-lighting/phase1-shadow-motion-low.webp) · [Measurement conditions and samples](../../review/m3-lighting/phase1-metrics.json)

The subsequent full-frame budget decision admits the measured Ultra shadow passes and retains the existing lower-tier targets. [Current full-frame ceiling](0008-full-frame-ceiling.md)
