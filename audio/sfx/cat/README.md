# Cat recordings

This set was created at the owner's request in their paid ElevenLabs Creator workspace using Safari. It includes 56 one-shots and seven loops. Of 150 downloaded candidates from 43 v3 generations, 63 were selected. The sidecar beside each original records the exact prompt, influence, and source take number. The last two digits of the filename indicate playback order within the selected set.

Run `node tools/audio/import-sfx.ts` with the originals checked out and FFmpeg with libopus, AAC and ebur128 on PATH, or set `FFMPEG` to the executable. The importer verifies source hashes before rebuilding. The committed encodes used FFmpeg 9.0. The originals and runtime copies use Git LFS. CI fetches only the runtime copies and verifies the original object IDs against their sidecars.

For a new selection, supply the session's JSON receipt as the first argument. It includes `date`, `plan`, `model`, `influence` in percent, and a `takes` map from each manifest stem to its selected source take numbers. Each optional `overrides` entry maps a stem to its revised `prompt` and `influence`. The initial prompts come from README. Keep the original provenance with any future partial delivery.

## Playback checks

Run `npm run audio:check -- --milestone=M7` to require all sources, both formats, level records and matching hashes. Then run `npm run build` and `npm run preview`. Open `?listen=cat` under the café base path to review every take, including a loop boundary. Change side, distance, or codec to compare playback. Use `?flags=cats` for the café. The [trigger inventory](../../../docs/decisions/cat-foley.md) describes when each sound can be heard.

The importer uses a 12 Hz high-pass, 10 ms of pre-roll where available, a 20 ms loop crossfade and 50 ms of codec guard audio. It measures the decoded files against a ceiling of −20 LUFS momentary and −1 dBTP. The preview auditions these leveled originals without game variation. In the café, the manifest's `gainDb` keeps breathing and grooming quieter than calls, before distance attenuation and the effects volume control.
