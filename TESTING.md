# Fuentra 1.1.0 — verificación

## Evidencia local de la candidata
- TypeScript estricto; 17 pruebas Node de dominio, incluyendo RSS/Atom/JSON Feed, CDATA con entidades de una sola capa, HTML code seguro, portadas 1440x810 vs píxel 1x1 real, OPML, reglas, búsqueda, historial de edición, límites, privacidad/auth sin proxy ni redirección, CSS sin recursos externos.
- Validación de RSS de muestra técnica completo: 266 ítems únicos, 951/951 bloques de código y 267/267 imágenes inline preservados respecto al contenido fuente, con las capas XML/HTML correctas. No se incluyen artículos reales en el repo.
- Chromium real: migración build anterior→Store mismo origen, las siete tablas íntegramente iguales, nota/favorito/tema, SW cache ajena conservada, lectura offline, backup JSON a otro origen y restauración íntegra. 266 entradas sintéticas importadas por UI, cambio de cuerpo RSS persistente, límite 150 visible, no borra artículos, auth HTTP rechazado, CSS remoto bloqueado, CSS local aplicado.
- Cinco viewports 320/390/768/1024/1440 × claro/oscuro, sin overflow y target lector 48px en móvil. E2E del propietario conserva 5 layouts, +Fuente/+Añadir, importación XML, validador, etiquetas, cuaderno, ajustes y persistencia. Cuatro APIs simuladas (sin datos externos), error parcial visible.
- Capturas del navegador Chromium reales: lectura, sepia, fuentes, notas, resumen, oscuro. No se afirma que correspondan a teléfono físico.
- Build Angular Pages/Store/root nativo bajo límite máximo 1.5MB; aviso de tamaño inicial >950kB permanece documentado. Cap sync ordinario y owner público (5 plugins), 16 fuentes upstream exactas, patch Capgo correcto, contrato crypto local efímero verificado incluyendo tamper y assets APK sintético.
- **Pendiente a la entrega RC:** AOSP CI exacta y owner-signed AOSP. No declarar Android probado físicamente ni APK pública hasta verificaciones finales. Las llaves de fixture no se distribuyen; las claves privadas reales no se usan en CI.

Delta editorial actualizado: modal global (URL/pegar/OPML/recorte), foco y bloqueo de acciones durante OTA; cinco diseños, agrupación, árbol, reglas de cola/marcar leído, límite 0 (todas hasta 5000) con advertencia y preferencias anteriores intactas.
