# Shared cat mesh · local visual review

Start with Mochi. The first sheet shows the brisket, front leg and hindquarters at rest and in motion. The animation pairs use the same game clips, camera, coat and café lighting. [Mochi before and after](01-mochi.jpg) · [Walk to sit, 2.7 s](07-walk-to-sit.webp) · [Muzzle front and profile](02-muzzle.jpg)

| Other views | What to inspect |
| --- | --- |
| [Wireframe and UV grid](03-topology.jpg) | Edge deformation, island registration, muzzle and limb junctions |
| [Mochi, Waffles, Pepper and Biscuit](04-residents.jpg) | Coat boundaries, eye placement and resident builds |
| [Clementine, Juniper, Pixel and Duchess](05-residents.jpg) | Kitten proportions, Juniper’s two irises, dark coat and longhair landmarks |
| [LOD comparison](06-lods.jpg) | Desktop, Phone and Low from 0.65, 1.20 and 2.10 m |
| [Coat growth directions](08-coat-flow.jpg) | Arrowheads on the skinned surface at 34% walk |
| [Expression comparison](09-expressions.jpg) | Authored blink, whisker and muzzle shapes across the cast |

## Source and baseline

The baseline is `8f6b16564ca24e90478accc2b81dfe86ede47f85`. The local branch is `artist/shared-cat-mesh-refinement`. The baseline checkout contained export archives. The editable procedural sculpt was recovered from repository revision `5f5090220aa3e94df18b96f11cfa0d311a0d9959`. Its full-precision atlas matches the baseline archive by SHA-256. The exporter uses the shipped rig’s bind transforms and the original registered vertices for LOD reduction. The unedited source was checked against the decoded baseline exports before sculpting.

The artist edits `art/cats/master/refine-form.ts` and `limb-weights.ts` against that source. The generator writes staged GLBs and guides, the packager updates the checkpoint, and `npm run assets` restores the game meshes to `public/assets/art/cats/cat_master_lod{0,1,2}.glb`. A cold source rebuild reproduced the bytes of all three reviewed game GLBs, the high-resolution source export and the updated guides. [Editable source and build commands](../../art/cats/master/README.md)

## Diagnosis and changes

| Area | Cause visible in the baseline | Local correction and result |
| --- | --- | --- |
| Brisket and foreleg | The throat volume projected ahead of the keel at rest. Across one 3 mm inner-elbow edge, upper/foreleg influence jumped from zero to 54%. On the reaching stride the chest pulled into a flat triangular sheet. | Recessed the throat locally, supported the lateral pectorals and graded weights along the actual shoulder and foreleg segments. Maximum measured edge stretch at the front join on the 34% walk frame fell from 23.69× to 5.01×. A shorter fold remains on extension. |
| Hindquarters and tail base | The underside of the hamstring volume hung below the outer thigh in bind pose. A sharp hip-to-leg weight boundary pinched the thigh as the stifle bent. | Lifted the low rear pole, returned mass to the outer thigh and graded the hip and shin weights. Maximum measured edge stretch at the hind join fell from 9.70× to 4.25× in walk and from 21.34× to 7.25× in sit. The free lower legs below 104 mm and the tail’s skin weights retain their baseline values. |
| Muzzle | The reduced mesh flattened the paired whisker pads. The upper-lip shelf faced upward and exposed a sliver of oral lining in the neutral frontal view. | Shaped the pads around the existing nose, recessed the center philtrum and pitched the upper-lip rim into a shallow closed seam. LOD1 carries reduced relief. LOD2 keeps the pad silhouette and drops the subpixel crease. |

No faces or loops were added. Corrections use bounded displacements of the existing vertices. A section cut anchored to the chest bone measured 132.1 → 135.5 cm² on the 34% walk frame and 121.4 → 123.8 cm² in sit. The corresponding haunch sections measured 139.7 → 143.4 cm² and 134.7 → 137.5 cm². These are local section areas through the posed mesh.

## Coats, animation and export contracts

Every UV coordinate, seam split, triangle index, chart assignment and surface label matches the baseline. The albedos, mask channels, texture flow maps and mesh fur attributes retain their original data. Only the position and normal authoring guides and the positions in the atlas geometry were refreshed. The chart and surface guide pixels match the originals.

The decoded meshes retain the 65 joints, hierarchy, inverse bind matrices, eye geometry, materials, primitive order, 14 morph target names and their position deltas. Normals and morph normals were regenerated on the edited surface. All rest triangles kept their orientation and area above zero, normals stayed within 0.00041 of unit length and the UV tangent frames were nonsingular. The café derives the normal-map tangent frame in the material shader. Neither export has an explicit tangent accessor.

| LOD | Game tier | Triangles | Repository cap | Exported vertices | Draw primitives |
| --- | --- | ---: | ---: | ---: | ---: |
| 0 | Desktop / High | 28,699 | 60,000 | 16,402 | 13 |
| 1 | Phone / Mobile High | 11,679 | 24,000 | 7,450 | 9 |
| 2 | Low | 3,736 | 8,000 | 2,590 | 2 |

Counts match the baseline. Vertices include the distinct position buffers for the eyes, whiskers and other detail primitives. The repository defines triangle caps and has no separate exported-vertex cap. The Phone GLB grew by 1,432 bytes to 747,116 bytes, and the Low GLB grew by 744 bytes to 423,332 bytes.

Desktop captures use front, side and rear three-quarter views in bind, idle (50%), walk (34%), sit (50%), crouch (46%), leap (55%) and landing (34%). The harness loads the café renderer, lights, cast, materials and exported game clips. A diagnostic mixer samples exact times. Clay, wireframe and grid reveal the underlying mesh. Resident builds remain active, including Duchess’s body volume, with her ribbon fur hidden. The head-relative close-ups raise the actor 45 cm in both revisions to clear the floor during drink and grooming.

The neutral mouth reads closed in the café portrait. Strict intersections between non-adjacent opposing lip triangles were checked at rest and at 30 Hz through drink, face groom and flank groom, including clip endpoints. Each of the eight resident builds passed all 214 samples on all three shared-mesh LODs, for 5,136 posed checks. The portrait checks covered both eye insets. Additional matched captures exercised the authored blink, whiskers-forward and snarl peaks on every resident.

The flow overlay decodes the seven residents’ linear rest-space flow textures and uses Pepper’s vertex flow. It skins the vectors, projects them onto the shaded surface and draws them over the moving coat. Across 6,174 matched samples, none reversed. Per-resident 95th-percentile angular change was 6.0°–7.0°. As a separate test, projection onto individual flat triangle planes turned more than 90° at three samples around the corrected front and hind joins. The skinned source vectors at those points changed by at most 5.4°. The large change came from the orientation of those posed faces. Future flat-card roots attached there should use the approved surface frame.

Existing UV-space masks and coat paint carry forward. Regenerate any cached object-space follicle or card positions, attachment frames, outward offsets, skin weights and position-dependent masks at the edited regions against the approved geometry. Duchess’s existing cards are generated from the loaded surface.

## Verification and limits

- `npm run assets` restored the candidate checkpoint and verified 103 cat maps. The three exports passed glTF Validator with zero errors and warnings. Semantic skin, blink and budget checks passed. Juniper’s registration check passed on the four shipping albedos, with 99th-percentile color differences of at most 2/255 against the approved reference.
- `npm run check` passed 166 tests, type checking, ESLint and provenance. `npm run build` passed. The local production smoke suite passed 47 tests across Desktop and Phone landscape with five project-specific skips.
- The café selects the resident mesh when a quality tier loads. There is no camera-distance swap to trigger. All three tiers were rendered from the three marked distances. The matched views showed no new coat seam or clipping. A physical phone and hardware frame timing were not tested. The captures use Chromium with SwiftShader.
- A foreleg fold remains visible in the reaching stride. Some authored bind and leap frames hold the feet clear of the floor in both versions. The animation tracks are identical.

## Reproduce the comparisons

After installing the project dependencies and running `npm run assets`, restore the baseline into a temporary directory. These commands leave the active checkout on the review branch.

```sh
root=$(pwd)
work=$(mktemp -d)
git archive 8f6b16564ca24e90478accc2b81dfe86ede47f85 art/cats/checkpoints/latest | tar -x -C "$work"
(cd "$work" && node "$root/tools/art/restore-cat-archive.ts" art/cats/checkpoints/latest/manifest.json)
before="$work/public/assets/art/cats"
after="$root/public/assets/art/cats"
node tools/art/check-cat-weights.ts
node tools/engine/mesh-review/check-contracts.mjs "$before" "$after"
```

Start `npm run dev -- --host 127.0.0.1 --port 4182 --strictPort` in a second terminal. The capture commands use Playwright Chromium. The flow overlay also uses the KTX-Software `ktx` binary, and the sheets use Python with Pillow.

```sh
for tier in desktop phone low; do
  node tools/engine/mesh-review/capture.mjs "$before" "$work/frames/before/$tier" "$tier"
  node tools/engine/mesh-review/capture.mjs "$after" "$work/frames/final/$tier" "$tier"
done
for subset in mouth expressions; do
  node tools/engine/mesh-review/capture.mjs "$before" "$work/frames/before/desktop" desktop "$subset"
  node tools/engine/mesh-review/capture.mjs "$after" "$work/frames/final/desktop" desktop "$subset"
done
node tools/engine/mesh-review/capture-flow.mjs "$before" "$after" "$work/flow"
python3 tools/engine/mesh-review/sheets.py "$work/frames" "$work/sheets" --flow "$work/flow" --expressions
```
