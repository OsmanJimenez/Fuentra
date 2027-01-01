# Fuentra — Brand Kit y Diseño UX/UI

- **Nombre comercial:** Fuentra
- **Tagline:** *Tus fuentes, a tu ritmo.*
- **Dirección estética:** Prensa editorial contemporánea con enfoque en lectura cómoda y baja fatiga visual.

## Paletas semánticas (4 superficies)

- **Claro ("Prensa"):** fondo `#faf8f4`, superficie `#ffffff`, tinta `#1a1d21`, primario bermellón `#b83a24`, acento bosque `#2d6a4f`.
- **Sepia ("Papel"):** fondo `#f4ecd8`, superficie `#faf3e3`, tinta `#382c1e`, primario `#9c341e`.
- **Oscuro ("Noche"):** fondo `#12151a`, superficie `#1b2028`, tinta `#eceff4`, primario `#f07152`.
- **OLED ("Negro OLED"):** fondo `#000000`, superficie `#0d0f12`, tinta `#f3f4f6`, primario `#f07152`.

## Estándar Anti-WebView y Responsive

- Cero `<select>`, `alert()`, `confirm()` o `prompt()`. Todos los filtros usan chips táctiles, controles segmentados y confirmaciones inline con snackbar **Deshacer (`Undo`)**.
- **Móvil (`< 900px`):** barra inferior de 5 destinos (`Lectura`, `Fuentes`, `Cuaderno`, `Resumen`, `Ajustes`) con `env(safe-area-inset-bottom)` y lector a pantalla completa con manejo nativo del botón Atrás.
- **Escritorio (`>= 900px` / `>= 1120px`):** sidebar lateral con carpetas y vista dividida **Master-Detail** (lista de artículos + lector abierto en paralelo).
- Tipografía editorial `Georgia` para titulares/prosa con opción de cambiar a `Sans` o `Mono`, tamaño `15–24px`, interlineado `1.5–1.9` y cifras tabulares (`tabular-nums`).
