# Maven studio

The editable Blender project contains the Ultra quad cage, armature, weights, face shapes, custom lid normals and packed material maps. The procedural source of record is `studio.py` plus `paint.py`. Change the guides there to propagate revisions to every level of detail. Raster skin studies provide surface variation while geometry defines the cheekbones, nose, lip rolls, eye caps, brows and eyelids. The eye targets and 12 expression keys are independent.

## Authoring

Use a separate Python 3.11 environment with Blender's `bpy==4.5.3`, `numpy==1.26.4` and `Pillow==13.0.0`. From the repository root, run the following commands.

```sh
python tools/art/maven/blender.py
node tools/art/maven/verify.mjs
```

The Blender script rebuilds the packed project and all four GLBs. Blender uses Z up and metres. The common guide cage is expressed in millimetres with Y up and +Z forward. The custom exporter serializes the same cage with identity rest rotations and sparse expression targets, independent of Blender bone roll. For quick GLB-only iterations run `python tools/art/maven/export.py 1` to rebuild Desktop or omit the level to export all four.

## Runtime

The checked-in GLBs include JPEG colour, tangent normal and packed occlusion, roughness and metallic maps. The renderer builds mip chains on upload. There are two skinned draws sharing one atlas. Ordinary builds use the archived GLBs offline and need no authoring tools. Inspect at `?lookdev=maven`. Keep the 70-joint bind pose identical across all four LODs and reserve at least 180 triangles at each level for held props.
