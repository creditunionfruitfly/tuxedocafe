# M5 cat foley pass

Master dispatches three parts. Read README sections Audio and music spec, Platforms and tiers, Performance budgets, and for the behavior hooks Cats behavior. Use the existing cats feature switch for gameplay. Keep downloads after start, below 1 MB per codec, and decoded buffers around 30 MB. Target less than 0.5 ms per frame for audio on phones. Use Standard, within the M5 share. Log actual usage only if available.

## M5-foley-import

Role: composer

Prepare the 63 takes selected in the owner's ElevenLabs workspace for this pass. Work in audio/sfx/cat, public/assets/audio/sfx/cat and tools/audio (importer, checks and tests). Read tools/provenance/sidecar.ts. Preserve the manifest event names. Verify with npm run audio:check -- --milestone=M7 and npm run check.

## M5-foley-player

Role: engine

Implement positional Web Audio, seeded takes, loop lifecycle, mix and captions. Work in src/audio, src/main.ts, src/core/events.ts, src/ui (audio controls and captions), src/save/visit.ts, index.html and matching tests. Read src/core/{assets,rng,tiers}.ts, src/cats/resident.ts, src/scenes/cat-view.ts and the sound manifest. Test both tiers and both formats. Verify with npm run check and npm run test:e2e.

## M5-foley-hooks

Role: engine

Connect real behavior, movement, clip and touch signals to all 31 manifest events. Work in src/cats (brain, resident, mover and sound hooks), src/interaction/closeup.ts, matching unit tests and docs/decisions for the trigger inventory. Read related animation runtime, data/{animation-catalog,cats}.json, src/main.ts, src/core/{events,rng}.ts and the sound manifest. Preserve autonomy and welfare. Distinguish any unavailable upstream gameplay explicitly. Verify with npm run check and deterministic tests of emitted events.
