#!/usr/bin/env bash
set -euo pipefail
platform=$1
kind=${2:-candidate}
tauri() { npm run tauri -- "$@"; }
seal() { node .github/scripts/candidate.mjs seal "$@"; }
mkdir -p candidate
node .github/scripts/candidate.mjs lock
if [[ $platform = ios || $platform = android ]]; then
  tauri "$platform" init --ci --skip-targets-install
  node .github/scripts/orientation.mjs "$platform"
fi
npm run icons
case "$platform" in
  windows)
    tauri build --ci --bundles nsis --target x86_64-pc-windows-msvc -- --locked
    node -e "const exe=require('node:fs').readFileSync('src-tauri/target/x86_64-pc-windows-msvc/release/tuxedocafe.exe'); if(exe.readUInt16LE(exe.readUInt32LE(60)+4)!==0x8664) throw Error('Expected AMD64')"
    installer=(src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/*.exe)
    if [[ $kind = sign ]]; then
      signtool=$(find '/c/Program Files (x86)/Windows Kits/10/bin' -path '*/x64/signtool.exe' | sort -V | tail -1)
      printf '%s' "$WINDOWS_PFX" | base64 -d > "$RUNNER_TEMP/sign.pfx"
      MSYS2_ARG_CONV_EXCL='*' "$signtool" sign /f "$RUNNER_TEMP/sign.pfx" /p "$WINDOWS_PASSWORD" /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 "${installer[0]}"
      MSYS2_ARG_CONV_EXCL='*' "$signtool" verify /pa "${installer[0]}"
    fi
    seal windows "${installer[0]}"
    ;;
  linux)
    tauri build --ci --bundles appimage -- --locked
    image=(src-tauri/target/release/bundle/appimage/*.AppImage)
    file "${image[0]}" | grep x86-64
    "${image[0]}" --appimage-extract >/dev/null
    test -x squashfs-root/AppRun
    seal linux "${image[0]}"
    ;;
  macos)
    tauri build --ci --target universal-apple-darwin --bundles app -- --locked
    app=(src-tauri/target/universal-apple-darwin/release/bundle/macos/*.app)
    for arch in x86_64 arm64; do
      lipo "${app[0]}/Contents/MacOS/tuxedocafe" -verify_arch "$arch"
    done
    test "$(plutil -extract CFBundleIdentifier raw "${app[0]}/Contents/Info.plist")" = com.hubbadah.tuxedocafe
    if [[ $kind = sign ]]; then
      xcrun stapler validate "${app[0]}"
    else
      codesign --force --deep --sign - "${app[0]}"
    fi
    codesign --verify --deep --strict "${app[0]}"
    ditto -c -k --keepParent "${app[0]}" candidate/universal.zip
    seal macos candidate/universal.zip
    ;;
  android)
    tauri android build --ci --target aarch64 x86_64 --apk --aab
    root=src-tauri/gen/android/app/build/outputs
    apk=$(find "$root" -name '*unsigned.apk' | head -1)
    aab=$(find "$root" -name '*.aab' | head -1)
    sdk="$ANDROID_HOME/build-tools/35.0.0"
    "$sdk/aapt" dump badging "$apk" > candidate/android.txt
    version=$(node -p "require('./package.json').version")
    grep -F "name='com.hubbadah.tuxedocafe'" candidate/android.txt | grep -F "versionName='$version'"
    if [[ $kind = sign ]]; then
      printf '%s' "$ANDROID_KEYSTORE" | base64 -d > "$RUNNER_TEMP/upload.jks"
      jarsigner -keystore "$RUNNER_TEMP/upload.jks" -storepass:env ANDROID_PASSWORD -keypass:env ANDROID_KEY_PASSWORD "$aab" "$ANDROID_ALIAS"
      jarsigner -verify "$aab"
      seal play "$aab"
    else
      keytool -genkeypair -keystore "$RUNNER_TEMP/test.p12" -storepass android -alias test -dname 'CN=Tuxedo Cafe RC' -keyalg RSA -validity 90
      "$sdk/apksigner" sign --ks "$RUNNER_TEMP/test.p12" --ks-pass pass:android --out candidate/test.apk "$apk"
      "$sdk/apksigner" verify candidate/test.apk
      seal android candidate/test.apk
    fi
    ;;
  ios)
    if [[ $kind = sign ]]; then
      tauri ios build --ci --target aarch64 --archive-only
      archive=$(find src-tauri/gen/apple -name '*.xcarchive' -type d | head -1)
      test "$(plutil -extract CFBundleIdentifier raw "$archive"/Products/Applications/*.app/Info.plist)" = com.hubbadah.tuxedocafe
      codesign --verify --deep --strict "$archive"/Products/Applications/*.app
      ditto -c -k --keepParent "$archive" candidate/device.zip
      seal device candidate/device.zip
    else
      tauri ios build --ci --target aarch64-sim --no-sign --archive-only
      app=$(find src-tauri/gen/apple -path '*/Products/Applications/*.app' -type d | head -1)
      test "$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")" = com.hubbadah.tuxedocafe
      test "$(plutil -extract DTPlatformName raw "$app/Info.plist")" = iphonesimulator
      ditto -c -k --keepParent "$app" candidate/simulator.zip
      seal ios candidate/simulator.zip
    fi
    ;;
  *) exit 2;;
esac
git diff --exit-code -- src-tauri/Cargo.lock
