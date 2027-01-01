# Fuentra 1.1.0

Lector local-first RSS 2.0, Atom 1.0 y JSON Feed 1.1 para Web y Android. No exige cuenta ni servidor de Fuentra, y no incorpora anuncios ni analítica de uso.

## Funciones

- Carpetas y suscripciones; OPML 2.0, búsqueda avanzada/guardada, reglas locales (incluye enviar a cola o marcar leído), favoritos, cola, etiquetas y lectura sin conexión de contenido ya descargado.
- Cinco diseños de lista (portada, revista, mosaico, editorial y compacto), agrupación por fecha o fuente, árbol de suscripciones en escritorio y ventana global para añadir fuentes/pegar feed/importar OPML/recortar, tema y tipografía ajustables, CSS personalizado sin recursos externos, notas Markdown, audio adjunto y TTS con voces disponibles en el dispositivo. La disponibilidad offline de una voz depende del sistema.
- Descubrimiento voluntario en directorios GitHub, Apple Podcasts, Bluesky, mastodon.social y Feedly (Android, si admite acceso sin clave); sugerencias de monitores Google News RSS, HNRSS y DEV.to, seguimiento manual de cambios web, importación de boletines EML, historial de edición y resumen extractivo local. Exportación RSS/JSON Feed y boletín Markdown. No hay IA remota ni servicio de sincronización automática.
- En una biblioteca nueva, las fuentes usan Todas (hasta 5000 entradas por consulta por seguridad); en Ajustes se puede elegir el límite predeterminado y en Fuentes ajustar cada fuente. El límite global anterior se conserva hasta que tú lo ajustes. Las entradas ofrecidas/consideradas se muestran y el límite no borra artículos ya guardados. Las respuestas de más de 32 millones de caracteres se rechazan explícitamente para evitar procesar cargas gigantes. Los límites antiguos permanecen. RSS con descripciones resumidas no incluye automáticamente el cuerpo: el modo texto completo necesita solicitarlo, cuando el sitio lo permite.
- Los artículos completos o resúmenes recibidos se conservan localmente. Imágenes externas pueden requerir red y consultar sus proveedores; desactiva Mostrar imágenes si no las quieres. Fuentes privadas usan HTTPS directo sin proxy o redirección. Las credenciales son locales, no cifradas; el respaldo JSON completo puede incluirlas. OPML omite campos de contraseña pero las URLs pueden contener tokens privados.

## Versiones y almacenamiento

- Pages: https://osmanjimenez.github.io/Fuentra/ (base `/Fuentra/`).
- Store: https://store.osmanjimenez.dev/apps/fuentra/ (base `/apps/fuentra/`), espejo exacto para conservar el origen y DB ya existentes.
- Android: paquete `dev.osmanjimenez.fuentra`, HTTPS localhost, native versionCode 2, versionName 1.1.0, sideload. La APK usa firma persistente del propietario. No es Play.
- IndexedDB `fuentra_local_db`, esquema Dexie 2 (7 tablas) y respaldos schemaVersion 1. El mismo origen conserva sus datos; Pages, Android y Store son orígenes distintos. Exporta y verifica JSON antes de migrar entre ellos. No se promete actualizar una hipotética APK previa con ID en mayúsculas ni certificado distinto.
- Las actualizaciones web firmadas de Android se comprueban explícitamente; no cambian esquema/nativo. Una versión baseline firmada de los bytes instalados no se ofrece como actualización. Los paquetes posteriores necesitan revision y versión crecientes, HTTPS y firma/digests verificados, activación con DB durable y rollback si el shell local no pasa salud.

## Desarrollo

```sh
npm ci
npm run typecheck
npm test
npm run build -- --base-href /Fuentra/
npm run build -- --base-href /apps/fuentra/
npm run android:sync
```

El build nativo usa base / y modo OTA desactivado por defecto; la compilación candidata owner de main incorpora sólo las anclas públicas verificadas. No se generan ni guardan llaves privadas en Actions. Véase [contrato de distribución](docs/RELEASE.md). La privacidad completa está en `public/privacy.html`. Las modificaciones de Capgo 9.1.9 MPL-2.0 usan el generador upstream inmutable, con su fuente y parches fijados por SHA; ver `ota-runtime-pin.json` y `docs/RELEASE.md`.
