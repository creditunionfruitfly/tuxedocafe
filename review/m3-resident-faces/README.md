# Resident face study

The eight residents share a sculpt. The reference photographs guided the cheekbone, brow and bridge and the way whiskers emerge from the pad. Each cat keeps its resident proportions, coat landmarks and eye colors. Compare the approved fur build at `18ebd6b` with the new sculpt. [All eight faces](desktop-rest.jpg) · [Whisker detail](detail-whiskers.jpg) · [Brow detail](detail-brow.jpg)

## Photographic references

| Resident | Observations used in the sculpt | Photograph and credit |
| --- | --- | --- |
| Mochi | In the short black pelt, the cheek turns inward toward the dark nose and a shallow shelf sits below the outer eye. Mochi keeps her small white chin, bib and nose split. | [TuxedoCat.png](https://commons.wikimedia.org/wiki/File:TuxedoCat.png), HDeckard, public-domain dedication |
| Waffles | A broad white muzzle makes the curved whiskers and their staggered roots easy to see. The nose bridge narrows between the cheeks. Waffles keeps the broad blaze, pink nose and chunky build. | [Tuxedo Cat.jpg](https://commons.wikimedia.org/wiki/File:Tuxedo_Cat.jpg), LSEagle, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| Pepper | A dark eye-corner stripe follows the cheek toward the pale muzzle. Whiskers spread from several roots on the pad. Pepper keeps the forehead M and eye stripes. | [Tabby cat portrait](https://commons.wikimedia.org/wiki/File:Tabby_cat_portrait.jpg), Wikipedbeing, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| Biscuit | The cream muzzle shows staggered whisker rows. The upper brow curves around the outer eye and the cheek sits just below it. Biscuit keeps the adult build and amber eyes. | [Orange Tabby, Staring](https://commons.wikimedia.org/wiki/File:Orange_Tabby,_Staring.jpg), Whtwtr, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Clementine | A fine bridge and shallow cheek turn are visible in the fluffy calico kitten. Clementine keeps the kitten head shape, pale muzzle and orange-and-black face. | [Cuban calico kitten](https://commons.wikimedia.org/wiki/File:Cuban_calico_kitten.jpg), Emmanuel Huybrechts, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| Juniper | The short Bengal pelt exposes the sloping bridge, eye-to-cheek plane and rounded whisker pads. Juniper keeps the amber left eye and ice-blue right eye. | [Bengal Cat Details of Face](https://commons.wikimedia.org/wiki/File:Bengal_Cat_Details_of_Face.jpeg), Spacegeckos, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Pixel | Grazing light on the black face reveals the cheek shelf and nasal wall. Those forms can read on Pixel with the existing dark pigment, black nose and copper eyes. | [Bombay Katze of Blue Sinfonie](https://commons.wikimedia.org/wiki/File:Bombay_Katze_of_Blue_Sinfonie_1.JPG), Bombaycats, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| Duchess | A cream ruff wraps around the cheek and frames a pale muzzle. Duchess keeps her senior build, blue eyes and long coat. | [Bronco 2405](https://commons.wikimedia.org/wiki/File:Bronco_2405_(5846181871).jpg), Rocky Mountain Feline Rescue, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |

A second tuxedo close-up helped locate the pink nose against the white muzzle for Waffles. Photo credits describe the references. All distributed art and review screenshots come from the project's own geometry and textures. [Black and White Tuxedo Cat Closeup, Photos Public Domain](https://www.photos-public-domain.com/2011/01/29/black-and-white-tuxedo-cat-closeup/)

## Sculpt and export

The editable body source adds a shallow shelf at the cheekbone, a hollow above the whisker pad and relief along the bridge and outer brow. Six whiskers on each side intersect the finished pad in three staggered rows and two depth columns. Each shaft sweeps back by a slightly different amount. The existing whisker skeleton continues to drive them. [Face sculpt](../../art/cats/master/refine-form.ts) · [Whisker construction](../../art/cats/master/details.ts)

| LOD | Body vertices moved | Greatest movement | Whisker vertices moved | Triangles | Exported vertices | Primitives |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 236 | 2.79 mm | 288 | 28,699 | 16,402 | 13 |
| 1 | 99 | 2.66 mm | 216 | 11,679 | 7,450 | 9 |
| 2 | 46 | 2.65 mm | 0 | 3,736 | 2,590 | 2 |

The export checks compare topology, UVs, materials, joint indices and weights, the 65-bone bind pose, and morph names and position deltas against the baseline. Nose leather, eyelid contact surfaces, lower muzzle, lips, eyes, corneas and teeth match at the vertex level. Normals and morph normals follow the new surface. Low retains its simpler eye rim and whisker-free silhouette. [Geometry measurements](geometry.json)

The normal asset build restores the sculpt and guides from the checkpoint and regenerates all 24 fitted fur-coordinate buffers on the original flow atlases. Their combined size is 1,324,544 bytes. The compressed cat meshes grew by 192, 68 and 52 bytes respectively. [Fur buffer comparison](fur-phase.json)

## Render review

Each revision has 192 matched captures covering eight residents, three tiers and eight views or poses. The same café materials, camera, lighting and expression frames are used for each pair. The diagnostic view hides Duchess’s separate overlay cards in both revisions so the shared cheek is visible. The game keeps the cards. The two detail boards include the original 640 × 480 pixels of each capture.

| Tier | Front and three-quarter views | Blink, snarl, whiskers forward and grooming |
| --- | --- | --- |
| Desktop | [Rest](desktop-rest.jpg) | [Expressions](desktop-expressions.jpg) |
| Phone | [Rest](phone-rest.jpg) | [Expressions](phone-expressions.jpg) |
| Low | [Rest](low-rest.jpg) | [Expressions](low-expressions.jpg) |

The full set also covers profile and drinking. The capture reports show zero page or WebGL errors on all three tiers. These are software Chromium measurements. [Baseline capture report](before-render.json) · [Revised capture report](after-render.json)

To repeat the geometry check, rebuild with `npm run assets`, then compare an exported directory from each revision.

```sh
node tools/engine/mesh-review/check-contracts.mjs BASELINE_GLB_DIR CANDIDATE_GLB_DIR --faces
node tools/art/resident-faces/check.mjs BASELINE_GLB_DIR CANDIDATE_GLB_DIR
```
