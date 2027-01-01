# Distribución independiente y actualizaciones firmadas de Fuentra

## Contrato
- Aplicación Android: `dev.osmanjimenez.fuentra`; nativeBuild/versionCode 2, Android 1.1.0; origen HTTPS localhost; IndexedDB `fuentra_local_db`, Dexie schema 2, respaldos schemaVersion 1. No se modifica el esquema en OTA.
- Pages `/Fuentra/`, Store `/apps/fuentra/`, native `/`. Store conserva su origen y datos. Otras instalaciones deben exportar/verificar JSON. APK de otro certificado o ID no es actualización in-place.
- Anclas públicas RSA-2048 PKCS#1, P-256 SPKI y huella SHA256 certificado en `owner-public.json`. Las claves privadas jamás están en Git, Actions, APK, evidencia o logs. No se inventa un certificado ni se usa debug como sustituto.
- Generador runtime oficial PhotoLayra commit 5e1d99373d723168928b467c95310a789f3610b1, SHA256 b5b37c45da0f61222afd137bde8d38d30fcdbdf4cc31de0b21b3eab8c8ebfd29; materializa 16 fuentes de f30005f2372175a83c423879577baba595af85ed con integridad. Capgo 9.1.9 fijado por lock e intervención local-only (MPL-2.0): fuente original [Capgo](https://github.com/Cap-go/capacitor-updater/tree/05efe99e85c69fd44f07831b0fa6996a3c266fac), [generador y parches revisados](https://github.com/OsmanJimenez/PhotoLayra/blob/5e1d99373d723168928b467c95310a789f3610b1/scripts/materialize-ota-runtime.mjs). No API de Capgo Cloud ni autoUpdate/telemetría/preview/URL modificable.
- Manifiesto fijo HTTPS Pages, release inmutable GitHub, firma independiente P-256, checksum V4/RSA y SHA256 de ciphertext/plaintext, límites y rechazo de replay nativo. El usuario inicia consulta, descarga y activación por separado. Activar exige Ajustes sin borradores, acciones/lectura externa/edición/sync pendientes, app visible y 7 tablas comparadas contra DB durable. En arranque, DB/shell/origen sin SW se verifican antes de reportar salud; el bundle no saludable hace rollback nativo.

## Primera APK no depurable y baseline
1. PR con árbol exacto: CI `web`, `android`, `ota-fixture` y `release-smoke` verdes, incluido AOSP real API35. `release-smoke` usa el build minificado no depurable con las anclas públicas de producción, firmado exclusivamente con un certificado desechable de CI; no publica APK ni conserva la clave. Fixture PR-only: claves efímeras sólo memoria, baseline 1.1.0 r1 (no oferta), good 1.1.1 r2 y bad 1.1.2 r3. Nunca publicar APK de fixture.
2. El push a main exacto genera la candidata unsigned automáticamente (sin secretos ni publicación); también se puede disparar CI manual con `build_owner_candidate=true`. Descarga artefactos `fuentra-owner-unsigned` (app release unsigned + release-target test, unsigned-manifest.json) y `fuentra-store-web`. Verifica SHA de cada. No hay secretos de Actions.
3. Propietario firma localmente ambos APK con mismo certificado persistente y comprueba payload ZIP sin entradas de firma antes/después; valida apksigner, package, nativeBuild 2, no debuggable. Prueba AOSP prefirmada de ambos bytes exactos en entorno QA privado. No distribuir test APK. Firma attestation sólo tras éxito.
4. Baseline auténtico: extraer exactamente los assets web de APK final y producir bundle 1.1.0 r1. En entorno local con generador fijado ya materializado y claves privadas protegidas fuera del árbol:

```sh
node scripts/materialize-ota-runtime.mjs --unit
# Variables FUENTRA_OTA_RSA_PRIVATE_FILE y FUENTRA_OTA_EC_PRIVATE_FILE
# apuntan a PEM privados, nunca al interior del repositorio.
node scripts/sign-baseline.mjs /ruta/Fuentra-1.1.0.apk <sourceCommit> /ruta/salida
```

El manifesto baseline dura 29 días, compatible con límite nativo máximo 30. La APK confirma firma/compatibilidad, compara versión y muestra "La versión instalada ya está al día", no instala ese mismo bundle. No publicar una versión ficticia. Revisar expiración antes de 29 días o publicar una actualización real.
5. Attestation ECDSA P-256 DER, base64url. Payload UTF8 canonical JSON de una sola línea (orden exacto):
```json
{"schema":"fuentra-owner-aosp-v1","sourceCommit":"<40 hex>","buildRunId":"<run id exacto>","appSha256":"<64 hex>","testSha256":"<64 hex>","certificateSha256":"<64 hex>","qaLogSha256":"<64 hex>","aospApi":35,"tests":1,"result":"pass","testedAt":"<ISO8601>"}
```
Firmar bytes concatenados ASCII `FUENTRA-OWNER-AOSP-v1\n` + payload exacto (dominio distinto al manifesto OTA), SHA-256. Envoltorio `{"payload":"<base64url>","signature":"<base64url DER>"}`. No incluir URLs ni datos privados del QA.
6. Branch `release/staging-<sourceCommit primeros 12>` sobre main exacto únicamente `release-input/`: Fuentra-1.1.0.apk, Fuentra-store.zip, store-manifest.json, qa-attestation.json, Fuentra-ota-1.1.0-r1.zip.enc, ota-manifest.json. Workflow verifica attestation, exacto run de CI, payload unsigned, certificado, native OTA, permisos, espejo ZIP, baseline exacto de assets de APK. Publica release OTA y pointer CAS, luego release beta `v1.1.0-beta.<sha12>` inmutable, verifica bytes públicos y solicita deploy Pages. No tag latest ni test APK.
7. Verifica HTTPS público de APK, checksums, Store mirror, Pages, privacidad, llms y `/updates/manifest.json` exacto. Configurar GitHub Pages Source = GitHub Actions una vez; si ya usa una rama, comprobar configuración antes de adoptar otro flujo. No editar DNS ni sobrescribir ramas sin autorización.

## Futuras web OTA (sin APK nueva si el contrato nativo no cambia)
- Un PR de cambio compatible debe aprobar web/Android/OTA fixture y smoke release minificado en árbol exacto. `fuentra-ota-web` contiene el build base / y su manifesto SHA. Guardar exacto run id y commit main (árbol igual al PR). Sólo cambios UI `src/app/features/`, estilos, `public/` (sin updates), docs/tests; cambios core, DB, runtime, nativo/dependencias/build exigen nueva APK.
- Con el ZIP exacto de ese run y claves owner locales fuera de Git:

```sh
node scripts/sign-web-ota.mjs /ruta/Fuentra-ota-web.zip <sourceCommit> <versionWebMayor> <revisionMayor> /ruta/salida <qaRunId> <tagAPKInstalada>
```

- Branch `ota/staging-<sha12>-r<revision>` basada en main, sólo `ota-input/` con los tres archivos generados. El workflow valida tree PR + cuatro jobs verdes, manifiesto firmado, versión/revisión crecientes, anclas/nativo instalado, compareNative conservador, contenido descifrado igual al artefacto root CI y release inmutable. Sólo entonces actualiza pointer dedicado `ota-manifest/sideload` por compare-and-swap y solicita deploy Pages exacto.
- No escribir manifiesto al Store ni permitir que una web arbitraria suministre URL/clave/version. Si cambio de APK o DB, no es OTA.
