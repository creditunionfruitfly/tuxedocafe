# Resident coat and eye textures

Seventeen original built-in image-generation runs created eight iris maps,
eight coat atlases and one shared fur microstructure source. Exact templates and
resident variables are in `eye-prompts.json`, `body-prompts.json` and
`fur-micro-prompt.json`. The cat identities, colors and lengths follow
`data/cats.json`; no third-party artwork was used.

The tool returned 1254 × 1254 native images. The desktop 2048² body copies are
technical resamples, not native 2K generation. Phone bodies are 1024², irises
512², shared normals 512², roughness and strand reference 256².
Encoded source chunks include byte counts, SHA256 hashes and provenance.
`generate.ts` verifies and decodes these files without network or Python in CI.
`prepare.py` is the authoring path; its NumPy/SciPy/Pillow dependencies are not
runtime dependencies. The café loads the reworked residents’ GPU-ready
body, normal and iris maps on demand. JPEG and PNG maps provide fallbacks.

## Mochi's coat and face

Mochi's body maps use the current master UV0 atlas from
`art/cats/checkpoints/latest/atlas.json.json`. The white blaze follows the nose
bridge and tapers between the eyes. White spotting in the red mask channel
includes the blaze, two small muzzle patches, chin and chest bib, and socks.
The pink split between the charcoal nose lobes is leather pigment in the albedo.

`mochi/body-{2048,1024}.ktx2` and `mochi/eye-512.ktx2` use sRGB ETC1S.
`mochi/coat-{2048,1024}.ktx2`, `mochi/flow-1024.ktx2`, and
`mochi/strand-256.ktx2` use linear UASTC. All have full mip chains. The flow
map stores a rest-space tangent in RGB. Remap to `[-1, 1]`, normalize and
skin the direction with the rest of the surface. The strand map tiles in both
axes with fibers running in V. Sample the red channel for density.

## Juniper's coat and eyes

Juniper’s approved master UVs and coat are archived in the KTX2 files from
`Juniper_Body_Review.zip` (commit `a762ff6`). Her fur refinement uses that
archive’s 2048 body and coat mask and 1024 flow map. Both JPEG fallbacks and
both ETC1S bodies use the same refined paint. After `npm run assets`, verify
their registration with `python3 tools/art/check-juniper-registration.py`
using NumPy, Pillow and the KTX-Software CLI. The body and estimated
tangent-space normal use 2048² textures on desktop and 1024² on phones. The
left iris is amber and the right iris is ice blue, both at 512². The low LOD
selects the iris from the eye joint on the single batched globe mesh.

Inspect the coat with `?lookdev=cat&cat=juniper` and the face with
`?lookdev=cat&cat=juniper&view=face`. The RGBA masks, rest-space flow and
strand density maps are available for the fur renderer.

## Pixel's coat and eyes

Pixel's solid black coat is authored on the current master atlas by
`paint-pixel.py`. The black pigment is #0E0D11 with minute rest-space fur
grain. Nose, pads and inner-ear leather are dark anatomical pigments in the
atlas. The finish is mostly matte, with a soft upper-coat reflection and faint
rim from #3A3542 at 0.22 sheen. The original registered iris fibers are graded to
copper #C9772A and a dark #7A3E12 limbus. The iris is shared by both eyes at all
LODs.

The GPU-ready body and normal are 2048² on desktop and 1024² on phones, with
one 512² iris. Coat masks, rest-space flow and strand density use linear UASTC.
The mask stores zero in R, G and B and 3–5 mm of fur in A, divided by 35.
Inspect with `?lookdev=cat&cat=pixel`. Add `&view=face` for the eyes or
`&pose=walk` for a frozen stride on the shared walk clip.

## Biscuit's classic tabby coat

`paint-biscuit.py` paints the shared master in rest space. The #D88A3D base
carries #B0612A flank bullseyes, a shoulder butterfly and rings along the
curved tail. A #F2C48D wash fades into the chin and belly. The registered
iris fibers are graded to #D99A2B with a #8C5718 limbus and a vertical slit.
The café uses the adult build at 1.04 scale, the 0.25 bodyFat morph and a
soft grazing sheen at 0.3.

Body and normal maps are 2048² on desktop and 1024² on phones. The RGBA
mask stores cream wash, tabby markings, zero partition and fur length
divided by 35. Length blends from 6 mm on the body to 12 mm on the chest,
11 mm on the cheeks and 9 mm on the tail. Coat, flow and strand maps are
ready for the fur renderer. Inspect with `?lookdev=cat&cat=biscuit` and
add `&view=face`, `&view=shoulders` or `&pose=walk`.

## Pepper’s mackerel tabby coat and face

`paint-pepper.py` paints the #8A6E4C coat with #2B2219 bands and #B39A73
agouti ticking directly on the restored master. The #EFE6D6 wash is limited
to the chin and inner legs. The dorsal line feeds curved flank stripes, with
continuous throat necklaces, face and leg markings, tail rings and a dark tip.
The adult build uses 0.95 scale, 1.03× ear length and 0.25 coat sheen.

The 2048² desktop and 1024² phone body maps ship as sRGB ETC1S with JPEG
fallbacks. Linear RGBA masks encode pale pigment, stripes, zero in blue and
fur length divided by 35 mm. Nominal fur lengths are 5 mm on the body, 10 mm
on the chest, 9 mm on the cheeks and 8 mm on the tail.

The nose has #AF6441 copper leather from the mackerel reference, with a
dark lower rim and softly blended upper edge. Buddy’s outdoor photo guides
the #8C9271 olive iris, #64674E limbus and narrow daylight slit. The original
iris fibers carry the sampled colors across the centered 512 px eye UV.
The viewer loads the ETC1S iris, with PNG fallback. Source swatches and file
hashes are in `pepper-reference.json`. Inspect `?lookdev=cat&cat=pepper`
with `&view=face`, `&view=chest`, `&view=shoulders` or `&pose=walk`.

## Waffles's tuxedo coat

`paint-waffles.py` paints the #1C1B20 coat and #F5F2EB spotting in rest
space. White runs from the muzzle and nose-bridge blaze to the bib and
belly. The cuffs reach the middle of the forearms and sit above the hind
hocks. The nose uses the roster's pink leather and the eyes use the shared
512 px gold #D8B23A iris with a #8A6420 limbus and narrow vertical pupil.
The chunky build applies the existing torso morph at 1.0 scale and 1.06×
head girth. Coat sheen is 0.3.

Nominal lengths are 6 mm on the body, 14 mm on the chest, 12 mm on the
cheeks and 10 mm on the tail. The belly fringe increases toward the edge of
the white panel. The body and normal maps ship at 2048² and 1024². The linear
coat mask stores white spotting in R and length divided by 35 mm in A. Flow,
strand and coat maps are ready for the future fur-shell renderer. The current
material shows the color and fiber relief on the surface.

Inspect `?lookdev=cat&cat=waffles` with `&view=face`, `&view=chest`,
`&view=belly` or `&pose=walk`. After restoring the master checkpoint, run
`python3 art/cats/textures/paint-waffles.py OUTPUT` to recreate the editable
maps. Add `--registration-v1` and use a separate output directory to bake the
earlier atlas packing for comparison.

## Clementine's calico coat

`paint-clementine.py` paints black #1B1A1E and orange #D9853A patches
on the shared master in rest space. The orange left ear and cheek face
the black right ear and cheek across a white #F6F2EA blaze. White also
covers the muzzle, bib, belly and legs. The orange patches alone carry
faint tabby markings. The kitten build uses a 1.0 resident scale
multiplier, the headKitten morph, wider eye sockets and shorter legs.
Coat sheen is 0.2.

The 512 px radial iris uses #9DB0A0 with a #5F7A86 limbus and a vertical
slit. Body and tangent-space normal maps ship at 2048² and 1024². White
spotting, tabby, orange pigment and fur length divided by 35 mm occupy
R, G, B and A respectively. Length is 6 mm on the body, 10 mm on the
chest, 9 mm on the cheeks and 8 mm on the tail.

Inspect `?lookdev=cat&cat=clementine` with `&view=face`, `&view=chest`,
`&view=back`, `&view=belly` or `&pose=walk`. After restoring the master
checkpoint, run `python3 art/cats/textures/paint-clementine.py OUTPUT`
to regenerate the editable maps. Add `--registration-v1` with a separate
output directory to compare the earlier UV packing.

## Duchess's cream longhair

`paint-duchess.py` follows fur growth on the master atlas in rest space,
with a pale ruff, softly blended pink nose leather and faint cream rings on
the tail only. The blue iris uses #7FB8C9 and a #3E6E84 limbus around a
daylight slit. Fur lengths blend from 28 mm on the body to 35 mm at the
chest, 30 mm at the cheeks, 32 mm at the britches and 34 mm on the tail.

The café applies the senior body morph at 1.02 scale. Smooth pelt volume
supports the ruff and plume. The ruff, plume, britches, cheeks and ear
furnishings use soft-edged ribbons skinned to the master rig.
Duchess adds one draw and up to 888, 308 or 248 triangles
at the Desktop, Phone and Low tiers respectively.

Inspect `?lookdev=cat&cat=duchess` with `&view=face`, `&view=chest`,
`&view=tail` or `&pose=walk`. Restore the master checkpoint, then run
`python3 art/cats/textures/paint-duchess.py OUTPUT` to recreate the
editable body, normal, mask, flow, strand and iris maps.

## UV registration and normals

Body UV v increases down the PNG; three.js uses `flipY=false`. Hidden seams,
anatomical chart labels, densities and final atlas hashes come from the master
mesh notes. Final facial sculpting preserves the generated paint through the
exact rest-surface transfer described in `REGISTRATION.md`. `painted-v1/`
retains the original registered coat bitmaps and native generation hashes.
The final transfer report records source/target identities and measured errors.
Semantic masks are regenerated from the final rest-position and normal guides.

The original maps use three-pixel nearest-surface bleed. Their white non-fur
texels preserve anatomical vertex tints on batched LODs. Biscuit's atlas
carries its own leather pigment and pads up to eight texels to the nearest
island edge for mip filtering.
Iris UVs use a centered radial front cap, limbus radius 0.42, with dark bleed.
Each eye is separate spherical geometry behind the open eyelid aperture; cornea
geometry supplies highlights. The images contain no painted corneal glints.

Albedo and iris maps are sRGB. Normal, roughness, coat RGBA and strand maps are
linear data. Shared normals are OpenGL tangent-space (+Y), estimated from
band-limited generated microstructure, with flat normals outside fur charts.
They describe microstructure only; exported geometric normals, tangents and
morph normal deltas remain authoritative. Roughness is also estimated, not a
measured scan. Runtime normal strength is deliberately restrained.

## Rendering handoff

`coat.png` channels are R white spotting, G tabby/rosettes, B orange-black split,
A fur length divided by 35 mm. Preserve anatomical fur flow across mirrored limbs
and hidden seams. These masks are available on demand; the current standard
material samples the original generated albedo. The next fur renderer should
sample masks, palette and master flow attributes, add root/tip variation and
clumped shells/cards, and avoid baking lighting into coat color. Pixel needs
short, close-lying strands; Juniper needs subtle
Bengal glitter. Their geometric scale/proportion and eye parameters remain
resident data rather than destructive edits to the shared master rig.

Validate both desktop and Low phone, all eight residents, all three LODs, neutral
and animated faces, blink closure, seam continuity, clay and textured modes.
Behavior, welfare and SFX playback are subsequent work; this asset phase emits
typed animation events silently.

## Luxe resident paint and rest sculpt

Luxe layers new paint on the registered Tranquility sources described above.
The current nose for Mochi is warm dark rose-charcoal with a central black stripe
following a shallow heart-shaped cleft. Juniper keeps separate left amber and
right blue irises. The old source directories remain editable inputs. The
`sources/luxe-*` chunks are the generated outputs selected in `sources.json`.

For an ordinary offline build, run `npm run assets`. To reauthor the 64 Luxe
maps, run the following from the project root with the Basis Universal 1.16.3
command-line encoder. The authoring script uses the development install of
sharp 0.35.5. The encoder is only needed to change the archived art.

```sh
BASISU=/path/to/basisu node art/cats/textures/luxe.mjs
npm run assets
npm run check
```

The optional trailing arguments to `luxe.mjs` are resident IDs. Each run starts
from the original source chunks to avoid cumulative compression loss. The
painter reconstructs rest coordinates from the full-precision triangle atlas,
breaks up markings, shades folds around the lids and leather, lays in whisker
follicles and pads texture island margins. The same paint feeds the 1024 and
2048 sRGB ETC1S bodies and JPEG fallbacks. The 1024 linear UASTC flow carries
a regional comb correction. The 1024 linear coat contains the revised regional
masks and hair length, including changes around cheeks and chest. The archived
2048 coat is an earlier reference and the renderer samples the 1024 coat.

The 256 linear UASTC tile packs tapered coverage, cluster height and roughness
in RGB. The shader transports the cluster normal perturbation on top of the
registered resident normals, so the additional highlight variation costs no
extra sampler. Every compressed output contains a full mip chain.

`art/cats/luxe.ts` evaluates the same millimetre-based shape field in the
client and the offline phase build. It transports split normals with a local
tangent plane, carries expression displacements through the field and keeps
the registered fur triangle order. It also seats the globes, curves the
whiskers and binds a small internal orbital separator to the head. Rebuild
all 24 phase buffers after changing this field or the flow maps. No skeleton
or animation archive changes are required.
