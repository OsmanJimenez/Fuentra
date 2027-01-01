#!/usr/bin/env bash
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${GITHUB_EVENT_NAME:-}" == pull_request && "${PHOTOLAYRA_OTA_ENABLED:-}" == true && "${PHOTOLAYRA_OTA_FIXTURE:-}" == false ]]
ROOT="${RUNNER_TEMP:?}/fuentra-release-smoke"
mkdir -m 700 "$ROOT"
secret="$ROOT/ephemeral.p12"
trap 'rm -f "$secret" "$ROOT"/*.aligned.apk' EXIT
keytool -genkeypair -storetype PKCS12 -keystore "$secret" -storepass ephemeralSmokeOnly -keypass ephemeralSmokeOnly -alias ephemeral -keyalg RSA -keysize 2048 -validity 1 -dname 'CN=Disposable Fuentra CI smoke only' >/dev/null 2>&1
TOOLS="${ANDROID_HOME:?}/build-tools/36.0.0"
APP=android/app/build/outputs/apk/release/app-release-unsigned.apk
mapfile -t tests < <(find android/app/build/outputs/apk/androidTest/release -maxdepth 1 -type f -name '*.apk')
[[ ${#tests[@]} == 1 ]]
for name in app test; do
  source="$APP"
  [[ "$name" != test ]] || source="${tests[0]}"
  "$TOOLS/zipalign" -f -P 16 4 "$source" "$ROOT/$name.aligned.apk"
  "$TOOLS/apksigner" sign --ks "$secret" --ks-type PKCS12 --ks-key-alias ephemeral --ks-pass pass:ephemeralSmokeOnly --key-pass pass:ephemeralSmokeOnly --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true --v4-signing-enabled false --out "$ROOT/$name.apk" "$ROOT/$name.aligned.apk"
  "$TOOLS/apksigner" verify --print-certs "$ROOT/$name.apk" > "$ROOT/$name.cert"
  "$TOOLS/aapt" dump badging "$ROOT/$name.apk" > "$ROOT/$name.badging"
done
app_cert=$(awk -F ': ' '/Signer #1 certificate SHA-256 digest:/{print $2; exit}' "$ROOT/app.cert")
test_cert=$(awk -F ': ' '/Signer #1 certificate SHA-256 digest:/{print $2; exit}' "$ROOT/test.cert")
[[ "$app_cert" =~ ^[a-f0-9]{64}$ && "$app_cert" == "$test_cert" && "$app_cert" != "${ANDROID_SIGNING_CERT_SHA256:?}" ]]
expected_version=$(node -p "require('./app-factory.json').version")
expected_code=$(awk '/^[[:space:]]*versionCode[[:space:]]+[0-9]+/{print $2; exit}' android/app/build.gradle)
grep -q "package: name='dev.osmanjimenez.fuentra' versionCode='$expected_code' versionName='$expected_version'" "$ROOT/app.badging"
! grep -q 'application-debuggable' "$ROOT/app.badging"
"$TOOLS/aapt" dump permissions "$ROOT/app.apk" > "$ROOT/app.permissions"
! grep -E 'android.permission.(READ_EXTERNAL_STORAGE|WRITE_EXTERNAL_STORAGE|MANAGE_EXTERNAL_STORAGE|READ_MEDIA_|ACCESS_MEDIA_LOCATION|SCHEDULE_EXACT_ALARM|AD_ID|WAKE_LOCK|RECEIVE_BOOT_COMPLETED|FOREGROUND_SERVICE|POST_NOTIFICATIONS)' "$ROOT/app.permissions"
grep -q 'android.permission.INTERNET' "$ROOT/app.permissions"
grep -q 'android.permission.ACCESS_NETWORK_STATE' "$ROOT/app.permissions"
grep -q "package: name='dev.osmanjimenez.fuentra.test'" "$ROOT/test.badging"
"$TOOLS/aapt" dump xmltree "$ROOT/test.apk" AndroidManifest.xml > "$ROOT/test.manifest"
grep -Eq 'android:targetPackage\(0x01010021\)="dev\.osmanjimenez\.fuentra"' "$ROOT/test.manifest"
node --input-type=module - "$ROOT/app.apk" <<'JS'
import {inspectOtaApk} from './scripts/ota-apk-evidence.mjs';
const evidence=inspectOtaApk(process.argv[2]);
if(!evidence.enabled || evidence.channel!=='sideload') throw new Error('Production OTA evidence absent');
JS
# Signing must preserve every application/test payload entry, excluding the
# signature metadata created by apksigner itself.
python3 - "$APP" "$ROOT/app.apk" "${tests[0]}" "$ROOT/test.apk" <<'PY'
import sys, zipfile
for i in (1,3):
    with zipfile.ZipFile(sys.argv[i]) as a, zipfile.ZipFile(sys.argv[i+1]) as b:
        payload=lambda z:{x.filename:z.read(x.filename) for x in z.infolist() if not x.is_dir() and not x.filename.startswith('META-INF/')}
        assert payload(a)==payload(b), 'signed release payload has changed'
PY
# Keep no reusable key or signed APK in Actions artifacts; only the AOSP logs.
