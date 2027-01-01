#!/usr/bin/env bash
set -euo pipefail
cd android
bash gradlew testDebugUnitTest assembleDebug assembleDebugAndroidTest --no-daemon --max-workers=2
apk=app/build/outputs/apk/debug/app-debug.apk
"$ANDROID_HOME/build-tools/36.0.0/apksigner" verify --print-certs "$apk" > "$RUNNER_TEMP/fuentra-certificate.txt"
"$ANDROID_HOME/build-tools/36.0.0/aapt" dump badging "$apk" > "$RUNNER_TEMP/fuentra-badging.txt"
head -8 "$RUNNER_TEMP/fuentra-badging.txt"
expected_version=$(node -p "require('../app-factory.json').version")
expected_code=$(awk '/^[[:space:]]*versionCode[[:space:]]+[0-9]+/{print $2; exit}' app/build.gradle)
grep -q "package: name='dev.osmanjimenez.fuentra' versionCode='$expected_code' versionName='$expected_version'" "$RUNNER_TEMP/fuentra-badging.txt"
grep -q "application-label:'Fuentra'" "$RUNNER_TEMP/fuentra-badging.txt"
"$ANDROID_HOME/build-tools/36.0.0/aapt" dump permissions "$apk" > "$RUNNER_TEMP/fuentra-permissions.txt"
! grep -E 'android.permission.(READ_EXTERNAL_STORAGE|WRITE_EXTERNAL_STORAGE|MANAGE_EXTERNAL_STORAGE|READ_MEDIA_IMAGES|READ_MEDIA_VISUAL_USER_SELECTED|READ_MEDIA_VIDEO|ACCESS_MEDIA_LOCATION|SCHEDULE_EXACT_ALARM|AD_ID|WAKE_LOCK|RECEIVE_BOOT_COMPLETED|FOREGROUND_SERVICE|POST_NOTIFICATIONS)' "$RUNNER_TEMP/fuentra-permissions.txt"
grep -q 'android.permission.INTERNET' "$RUNNER_TEMP/fuentra-permissions.txt"
grep -q 'android.permission.ACCESS_NETWORK_STATE' "$RUNNER_TEMP/fuentra-permissions.txt"
