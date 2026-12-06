# Shared cat surface

The original TypeScript sculpt, rig and registered rest atlas come from revision `5f5090220aa3e94df18b96f11cfa0d311a0d9959`. The gzip file contains the editable full-precision positions, triangle connectivity, seam-split UVs and material/chart assignments. Its sidecar records the uncompressed digest. The frozen bind file records the actual runtime rest transforms.

From the repository root, regenerate a staged candidate and its guides.

```sh
CAT_MASTER_OUT=/tmp/cat-rebuild CAT_MASTER_GUIDES=/tmp/cat-rebuild/guides node art/cats/master/generate.ts
node tools/art/package-master.ts /tmp/cat-rebuild
npm run assets
```

`refine-form.ts` reshapes the keel, rear thighs and paired muzzle pads on registered vertices. LOD0 carries the philtrum and lip relief, LOD1 reduces them, and LOD2 keeps the paired-pad silhouette. `limb-weights.ts` grades the torso-to-limb skin influences around each attachment using distances to the articulated segments. The free legs below 104 mm and the tail root retain their registered skin weights. The simplifier uses registered positions before the local sculpt, preserving the existing vertex and triangle correspondences used by coats and facial morphs. The high-resolution sculpt derives from the original anatomy functions and receives the same local shape edits.

The position and normal guides track the revised surface. Coat paint, mask and flow use the existing atlas. Future surface-snapped fur cards or shells with baked attachments should regenerate positions and normals against the refined mesh. The checkpoint's four archived screenshots describe its historical baseline.

The final resident face study adds a shallow zygomatic cheek shelf, maxillary hollow, bridge relief and an adjacent outer-brow plane. Nose leather, actual lid/socket vertices and the approved lower muzzle stay stationary. `details.ts` seats staggered whisker roots on the final pad triangles and curves their sweeps while retaining bone weights, UVs and subdivisions. Reference photographs, matched production renders and decoded checks are recorded in `review/m3-resident-faces/`. Rebuilding through `npm run assets` also regenerates all 24 resident fur-phase buffers against the revised positions and normals.
