#!/usr/bin/env bash
# Run only on a trusted signing machine with the existing release keystore.
# This script never creates credentials, installs the APK or publishes anything.
set -euo pipefail
set +x
: "${ANDROID_HOME:?Android SDK required}"
: "${OMI_KEYSTORE_PATH:?Existing keystore required}"
: "${OMI_KEY_ALIAS:?Release alias required}"
: "${OMI_STORE_PASSWORD:?Set store password in the signing environment}"
: "${OMI_KEY_PASSWORD:?Set key password in the signing environment}"
: "${OMI_GOOGLE_SHA1:?Expected Android OAuth certificate fingerprint required}"
tools="$ANDROID_HOME/build-tools/36.0.0"
input=${1:-android/app/build/outputs/apk/release/app-release-unsigned.apk}
output=${2:-Omi-Android.apk}
expected=$(printf '%s' "$OMI_GOOGLE_SHA1" | tr -d ':' | tr 'A-F' 'a-f')
[[ $expected =~ ^[a-f0-9]{40}$ ]] || { echo 'Invalid OAuth fingerprint' >&2; exit 1; }
[[ -s "$input" && -s "$OMI_KEYSTORE_PATH" && ! -e "$output" && ! -L "$output" ]] || { echo 'Check input APK, keystore and unused output path' >&2; exit 1; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
"$tools/aapt" dump badging "$input" > "$work/badge"
grep -Fq "package: name='com.omi'" "$work/badge"
"$tools/zipalign" -P 16 -f 4 "$input" "$work/aligned.apk"
"$tools/apksigner" sign --ks "$OMI_KEYSTORE_PATH" --ks-key-alias "$OMI_KEY_ALIAS" \
  --ks-pass env:OMI_STORE_PASSWORD --key-pass env:OMI_KEY_PASSWORD \
  --out "$work/signed.apk" "$work/aligned.apk"
"$tools/zipalign" -c -P 16 4 "$work/signed.apk"
"$tools/apksigner" verify --verbose --print-certs "$work/signed.apk" > "$work/report"
actual=$(sed -n 's/^Signer #1 certificate SHA-1 digest: //p' "$work/report" | tr 'A-F' 'a-f')
[[ "$actual" == "$expected" ]] && ! grep -q 'CN=Android Debug' "$work/report" || {
  echo 'Wrong signing certificate for Android Google login' >&2; exit 1;
}
( set -C; cat "$work/signed.apk" > "$output" )
echo 'Signature and OAuth certificate match. Test Google sign-in on a device before publishing.'
