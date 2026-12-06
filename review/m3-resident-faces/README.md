# Resident face study — 2026-12-05

Artist task; baseline `18ebd6b`. Plan: identify and inspect matching real photographs, compare the eight production residents, sculpt bounded shared facial planes, rebuild the checkpoint and resident fur coordinates, then review matched rest and expression captures at Desktop, Phone and Low.

## Real photograph references

These are photographs, not renders. Originals were downloaded to `/tmp/tux-face-refs`, visually inspected, and used only to study anatomy. No photograph pixels, tracing, texture projections or third-party geometry enter the assets. The photographed cats' eye colors, age and exact pigment boundaries do not override resident identity.

| Resident | Photograph, photographer and license | Features observed and limits |
| --- | --- | --- |
| Mochi | [TuxedoCat.png](https://commons.wikimedia.org/wiki/File:TuxedoCat.png), HDeckard, public-domain dedication by author | Short black pelt, small white chin/bib, dark nose. The cheek turns inward toward the nose, with a shallow shelf below the outer eye. Retain Mochi's approved blaze and nose split. |
| Waffles | [Tuxedo Cat.jpg](https://commons.wikimedia.org/wiki/File:Tuxedo_Cat.jpg), LSEagle, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | Short-haired tuxedo, broad white muzzle/blaze and pink nose. The bridge narrows between fuller cheeks; whiskers emerge across the pad and arc away. Preserve the chunky resident build. |
| Pepper | [Tabby cat portrait.jpg](https://commons.wikimedia.org/wiki/File:Tabby_cat_portrait.jpg), Wikipedbeing, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | Brown striped face, pale muzzle, copper nose. The eye-corner stripe crosses a cheek plane; curved whiskers spread from staggered pad roots. Preserve existing forehead M and mascara paint. |
| Biscuit | [Orange Tabby, Staring.jpg](https://commons.wikimedia.org/wiki/File:Orange_Tabby,_Staring.jpg), Whtwtr, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Orange short pelt, pink nose, cream muzzle, under-eye cheek shelves and staggered whisker rows. The upper brow turns around the outer eye. The older photographed cat's green eyes do not inform Biscuit's adult amber-eyed identity. |
| Clementine | [Cuban calico kitten.jpg](https://commons.wikimedia.org/wiki/File:Cuban_calico_kitten.jpg), Emmanuel Huybrechts, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) | Real calico kitten with pale muzzle/blaze and small pink nose. Fine bridge and shallow cheek turn remain legible under fluffy fur; keep the approved kitten head morph and split orange/black face. |
| Juniper | [Bengal Cat Details of Face.jpeg](https://commons.wikimedia.org/wiki/File:Bengal_Cat_Details_of_Face.jpeg), Spacegeckos, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | Listed Bengal face photograph: short pelt, strong eye-to-cheek lines, sloping bridge and rounded whisker pads. Body rosettes are outside this crop. Retain Juniper's approved amber-left/ice-blue-right heterochromia. |
| Pixel | [Bombay Katze of Blue Sinfonie 1.JPG](https://commons.wikimedia.org/wiki/File:Bombay_Katze_of_Blue_Sinfonie_1.JPG), Bombaycats, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | Close black coat, copper eyes and black nose. Grazing light separates the cheek shelf from the nasal wall without pale paint. Preserve the matte black pigment and copper iris maps. |
| Duchess | [Bronco 2405 (5846181871).jpg](https://commons.wikimedia.org/wiki/File:Bronco_2405_(5846181871).jpg), Rocky Mountain Feline Rescue, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) | Cream longhair with full cheek ruff and pale muzzle; the cheek plane supports the longer fur. Photo age and eye hue are not a match. Keep Duchess's senior build, blue eyes and current fur furnishings. |

Secondary Waffles reference: [Black and White Tuxedo Cat Closeup](https://www.photos-public-domain.com/2011/01/29/black-and-white-tuxedo-cat-closeup/), Photos Public Domain/admin, public-domain release stated on page. Inspected for pink nose and white muzzle transition; its longer coat does not inform Waffles's fur length.

## Sculpt and contracts

`art/cats/master/refine-form.ts` now adds a compact zygomatic cheek shelf, a shallow maxillary hollow, restrained bridge relief and an adjacent outer-brow plane. Broad planes survive LOD reduction; small alar relief fades out. These shared rest-space edits inherit each resident's existing build and scale. The brow edit is outside the protected lid/socket radius and never alters the blink/contact rim.

Decoded maximum body displacement is 2.79 / 2.66 / 2.65 mm at LOD0/1/2. The additional check records 236 / 99 / 46 changed referenced face vertices. Protected nose leather, actual socket/lid region and lower muzzle/lip vertices are bitwise stationary. All separate eye, cornea and dental positions remain identical.

`details.ts` seats six whiskers per side in three staggered rows and two depth columns by intersecting the final sculpt's actual triangles. The shafts have individual lengths and smooth outward/backward curved sweeps. Existing tube subdivisions, UVs, material, joint indices/weights and whisker bones are retained. The decoded LOD0/1 whisker groups change 288/216 positions and their normals; LOD2 retains its existing omission of separate whisker geometry. The contract check explicitly permits only these expected whisker position/normal edits; every other detail remains stationary.

The task's full export contract checker confirms unchanged indexed topology, UVs, material/primitive layout, joint order, inverse binds, morph names and position deltas. It is the existing mesh-review checker with only the expected whisker position/normal exemption. Geometric normals and morph normal deltas are rebuilt on the new surface. Triangle counts remain **28,699 / 11,679 / 3,736**; no new draw, texture or geometry allocation is introduced.

The checkpoint and guides were packaged using `tools/art/package-master.ts`, then restored through `npm run assets`. The normal pipeline regenerated **24/24** resident phase buffers from the new decoded positions/normals and unchanged flow atlases. All 24 hashes changed against an independently rebuilt baseline; total allocation remains **1,324,544 bytes**. See `fur-phase.json` and `geometry.json`.

## Actual render evidence

`desktop-rest.jpg`, `phone-rest.jpg` and `low-rest.jpg` show every resident in matched front and three-quarter pairs, before then after. The expression boards show blink, snarl, whiskers-forward and grooming pairs. These are actual runtime renders, not reference photographs or generated illustrations. The closed-mouth line and eye aperture stay consistent with baseline; the visible differences are the cheek/bridge/brow planes and staggered curved whiskers, clearest on Biscuit, Pepper, Waffles and Pixel. Existing Low-tier polygonal lid edges are unchanged.

`detail-whiskers.jpg` shows Waffles neutral, Biscuit whiskers-forward and Pepper grooming before/after. `detail-brow.jpg` shows Pixel three-quarter and Biscuit frontal before/after. These small boards paste the original **640 × 480 captures without resizing**, so pad seating, curved shafts, upper brow, blink rim and closed lip can be inspected at native resolution.

Raw captures remain in `/tmp/tux-faces-before` and `/tmp/tux-faces-after`: eight residents × three tiers × front, three-quarter, side, blink, snarl, whiskers-forward, grooming and drinking diagnostics. All use the production resident loader, café lights, materials, postprocessing and each revision's matching regenerated fur coordinates. The review stage centers the face with a 30-degree field of view; it hides Duchess's separate fur cards in both revisions to expose the actual shared face. The final shot coordinates are identical across revisions.

Validation: `npm run assets`; `npm run check` (38 files, 178 tests); `node tools/art/resident-faces/contracts.mjs /tmp/tux-faces-baseline /tmp/tux-faces-candidate`; `node tools/art/resident-faces/check.mjs /tmp/tux-faces-baseline /tmp/tux-faces-candidate`; matched Playwright captures (zero page/GL errors at all three tiers). `npm run check` first needed the standard ignored audio prerequisites copied from the matching root checkout; no audio source was changed.

Parent Engine owns the separately committed Juniper lookdev build application fix. The face captures use the normal resident loader and therefore already apply the café's resident builds. Device timing is not claimed from software Chromium; triangle/draw/allocation contracts are unchanged.
