# Loadingzone · 1.0.0 RC1

One coordinated candidate from Unleashed 640e3af. No merge, release tag, publication or store submission is part of this run.

## Reproduce

1. Use Node 24, Rust 1.95.0 and the checked-in locks. Run `git lfs pull --include 'public/assets/**'`, `npm ci`, `npm run assets` and the existing CI audio build. Check the protected residents with `shasum -a 256 -c tools/engine/maven/residents.sha256`.
2. Run `npm run check`, `npm run audio:check`, `npm run sim:economy`, `npm run build`, `npm run build:itch`, `npm run build:native`, `npm run test:distribution` and `npm run test:e2e`. The distribution tests require installed Chromium. Preview Pages with `npm run preview`. The embedded ZIP is written under the ignored itch/builds folder. Never serve the project root.
3. Use the native matrix for one commit. On a prepared host run `bash .github/scripts/package.sh macos` or substitute linux, windows, ios or android. Build one target per checkout. Generated projects, icons and installers stay out of Git. Verify the identifier com.hubbadah.tuxedocafe with both store accounts before registration. Confirm hardware WebGL, audio, backgrounding, touch, storage and recovery on physical devices before release.
4. Download only artifacts of the reviewed run. Compare the encrypted file hash against that job's final envelope hash. From the local key holder's machine run `node .github/scripts/candidate.mjs verify path/to/macos.tux FULL_COMMIT` for each platform using its original filename. This authenticates the encrypted bytes, checks commit and package hash, then writes to itch/builds. Verify SHA256SUMS in each subdirectory before installation. The private RSA key stays outside the checkout in ~/.config/tuxedocafe/rc1.pem. Never upload it. Losing it requires a new public key and rebuild.

## Signing gate

Use main-only protected environments signing-windows, signing-macos, signing-android and signing-ios with required reviewers and no self-approval. Provision only the corresponding environment secrets referenced by the Candidate workflow. Use base64 PFX, Apple certificate and mobile profile or Android upload keystore as applicable. Check team, profile expiration, identity and notarization credentials. A separate manual dispatch on reviewed main with signing enabled builds encrypted packages only. Production signing, a new version code for later Android uploads, the release tag and every upload need separate approval.

## Player changes and recovery

C$5 once on first entry, C$10 per hourly bin. No existing balance, relationship, deadline or paid session is reset. The 2,000 seeded three-hour runs assume no spending and prompt collection. Median minutes for coffee, catnip, laser, feather and harness are 0, 2.4, 3.9, 7.2 and 10.8. Hourly income excluding the stipend is C$95.7. Chores occupy 24.1% of play.

Settings offers visit export, preview, explicit replacement and a recovery copy. Keep these files private. Pages downloads a verified complete cache after play becomes available. An interrupted installation retains the prior worker. Historical builds have no worker and their files are excluded from the live allowlist.

On a failed candidate, discard it and keep the current release. If a future Pages release fails, redeploy the last green main SHA via pages.yml. If reverting across the introduction of offline support, also ship a replacement sw.js at the original scope to clear only the game's offline caches and unregister, preserving IndexedDB and localStorage. Pause native rollout, collect a private save backup, and issue a fixed build with a higher store build number. Never roll a newer save back by overwriting it.
