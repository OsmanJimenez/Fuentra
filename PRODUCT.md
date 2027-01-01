# Fuentra — Producto y Benchmark Competitivo

- **Fecha:** 2026-12-31
- **Categoría:** Noticias y lectura
- **Público objetivo:** Lectores técnicos, investigadores y usuarios que siguen blogs, medios independientes y podcasts mediante RSS/Atom/JSON Feed sin depender de algoritmos ni cuentas en la nube.

## Benchmark competitivo (Google Play & Open Source)

| Referente | Fortalezas | Quejas recurrentes |
|---|---|---|
| **Feeder** (OSS, GPLv3) | 100% local, sin cuenta, OPML, blocklist por palabras, texto completo, podcasts. | Interfaz básica sin marginalia/notas, sin analítica de higiene de fuentes ni reglas de priorización/auto-etiquetado. |
| **ReadYou** (OSS) | Estética Material You moderna y lectura limpia. | Menos controles editoriales de densidad, sin cuaderno exportable a Markdown ni higiene de ruido. |
| **Feedly / Inoreader** | Reglas avanzadas y búsqueda rápida. | Cuenta obligatoria, paywalls agresivos para reglas/notas y rastreo en la nube. |

## Alcance comprobable y diferenciadores de Fuentra

- **Alcance local:** RSS 2.0 / Atom 1.0 / JSON Feed 1.1, OPML 2.0 import/export, carpetas, sincronización voluntaria (`CapacitorHttp` nativo en Android), marcado masivo (todo / anteriores / posteriores con Undo), texto completo, blocklist y reproductor de audio adjunto.
- **Diferenciadores Fuentra:**
  1. **Reglas inteligentes multi-acción** (Silenciar, Destacar Prioritario, Guardar automático y Etiquetar).
  2. **Cuaderno de lectura (Marginalia)** con citas, comentarios y exportación directa a **Markdown**.
  3. **Lectura en voz alta con voces del sistema (offline si la voz lo admite)** con control de velocidad + **4 superficies de lectura** (Claro, Sepia, Oscuro, OLED).
  4. **Higiene informativa local:** analítica 100% en dispositivo para detectar fuentes ruidosas con baja tasa de lectura.

## Ecosistema y licencias (costo $0)

- `@angular/*` (MIT), `@osmanjimenez/atralume` (MIT), `@taiga-ui/core` (Apache-2.0), `dexie` (Apache-2.0), `@capacitor/*` (MIT).
- Parser RSS/Atom/JSON Feed, OPML 2.0, sanitizador HTML y motor de reglas escritos en TypeScript puro sin dependencias externas.
- Publicidad futura preparada mediante `AdPolicyService` no-op (desactivada en v1.1).

Versión 1.1: cinco diseños, monitoreo web manual, resúmenes extractivos, boletines y exportación, historial de cambios, autenticación HTTPS directa y límite por fuente visible. Las comparaciones anteriores describen el objetivo editorial, no certifican paridad completa con productos terceros.
