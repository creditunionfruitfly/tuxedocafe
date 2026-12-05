# Cat asset checkpoint

This archive preserves the actual exported meshes, all 67 clips, expressions, UV guides and four historical comparison images. The images document the October 2026 baseline. The December 2026 refinement and its regeneration procedure are described in ../../master/README.md. Source identities and exact SHA256 hashes are in `manifest.json`.

Run `node tools/art/restore-cat-archive.ts art/cats/checkpoints/latest/manifest.json` from the repo root to restore the exact files without CI. The original seventeen texture images have their own archive at `art/cats/textures/originals/manifest.json`. Prepared runtime textures decode with `node art/cats/textures/generate.ts`.

The archive uses text-encoded asset sources, consistent with ADR 0002, so GitHub stores every byte without requiring a separate binary upload or LFS fetch. These authoring files do not ship to players.
