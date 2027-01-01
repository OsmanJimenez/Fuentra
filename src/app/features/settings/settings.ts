import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AtralumeButton } from '@osmanjimenez/atralume/button';
import { FuentraStore } from '../../core/store';
import { FuentraOta } from '../../core/ota';
import { safeCustomCss } from '../../domain/privacy-policy';
import type { AccentPalette, OpenMode, ReaderFont, ThemeMode, ViewDensity } from '../../domain/models';
import { FnIconComponent } from '../../shared/icon';

@Component({
  selector: 'fn-settings',
  standalone: true,
  imports: [FormsModule, AtralumeButton, FnIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="settings-page">
      <header class="page-head">
        <div class="fn-kicker">Preferencias locales</div>
        <h1>Ajustes y respaldos</h1>
      </header>

      <section class="sec fn-card">
        <h2>Apariencia y lectura</h2>
        <div class="group">
          <span class="label">Tema de la aplicación</span>
          <div class="chip-row">
            @for (t of themes; track t.id) {
              <button
                type="button"
                class="fn-chip" [attr.data-theme-choice]="t.id"
                [class.active]="store.settings().theme === t.id"
                (click)="store.updateSettings({ theme: t.id })"
              >
                {{ t.label }}
              </button>
            }
          </div>
        </div>

        <div class="group">
          <span class="label">Color de acento</span>
          <div class="chip-row">
            @for (ac of accents; track ac.id) {
              <button
                type="button"
                class="fn-chip"
                [class.active]="store.settings().accent === ac.id"
                (click)="store.updateSettings({ accent: ac.id })"
              >
                <span class="swatch-dot" [style.background]="ac.hex"></span>
                {{ ac.label }}
              </button>
            }
          </div>
        </div>

        <div class="group">
          <span class="label">Modo predeterminado al abrir un artículo</span>
          <div class="chip-row">
            @for (m of openModes; track m.id) {
              <button
                type="button"
                class="fn-chip"
                [class.active]="store.settings().defaultOpenMode === m.id"
                (click)="store.updateSettings({ defaultOpenMode: m.id })"
              >
                {{ m.label }}
              </button>
            }
          </div>
        </div>

        <div class="group">
          <span class="label">Densidad predeterminada</span>
          <div class="chip-row">
            @for (d of densities; track d.id) {
              <button
                type="button"
                class="fn-chip"
                [class.active]="store.settings().density === d.id"
                (click)="store.updateSettings({ density: d.id })"
              >
                {{ d.label }}
              </button>
            }
          </div>
        </div>

        <div class="group">
          <span class="label">Entradas por consulta de nuevas fuentes (no elimina artículos guardados)</span>
          <div class="chip-row">
            @for (cap of retentionOptions; track cap.val) {
              <button
                type="button"
                class="fn-chip"
                [class.active]="store.settings().maxItemsPerFeed === cap.val"
                (click)="store.updateSettings({ maxItemsPerFeed: cap.val })"
              >
                {{ cap.label }}
              </button>
            }
          </div>
        </div>

        <div class="group">
          <span class="label">Tipografía de lectura</span>
          <div class="chip-row">
            @for (f of fonts; track f.id) {
              <button
                type="button"
                class="fn-chip"
                [class.active]="store.settings().readerFont === f.id"
                (click)="store.updateSettings({ readerFont: f.id })"
              >
                {{ f.label }}
              </button>
            }
          </div>
        </div>

        <div class="toggles">
          <label class="toggle-line">
            <span>Ocultar noticias duplicadas entre fuentes</span>
            <input
              type="checkbox"
              [ngModel]="store.settings().hideDuplicates"
              (ngModelChange)="store.updateSettings({ hideDuplicates: $event })"
            />
          </label>
          <label class="toggle-line">
            <span>Mostrar imágenes en tarjetas y artículos</span>
            <input
              type="checkbox"
              [ngModel]="store.settings().showImages"
              (ngModelChange)="store.updateSettings({ showImages: $event })"
            />
          </label>
          <label class="toggle-line">
            <span>Mostrar extracto / resumen en la lista</span>
            <input
              type="checkbox"
              [ngModel]="store.settings().showExcerpts"
              (ngModelChange)="store.updateSettings({ showExcerpts: $event })"
            />
          </label>
          <label class="toggle-line">
            <span>Mostrar tiempo estimado de lectura</span>
            <input
              type="checkbox"
              [ngModel]="store.settings().showReadingTime"
              (ngModelChange)="store.updateSettings({ showReadingTime: $event })"
            />
          </label>
          <label class="toggle-line">
            <span>Mostrar etiquetas en tarjetas</span>
            <input
              type="checkbox"
              [ngModel]="store.settings().showTagsInList"
              (ngModelChange)="store.updateSettings({ showTagsInList: $event })"
            />
          </label>
          <label class="toggle-line">
            <span>Respuesta háptica en Android</span>
            <input
              type="checkbox"
              [ngModel]="store.settings().haptics"
              (ngModelChange)="store.updateSettings({ haptics: $event })"
            />
          </label>
        </div>
      </section>

      <section class="sec fn-card">
        <h2>Resaltado automático de palabras clave (estilo Inoreader)</h2>
        <p class="muted">
          Escribe palabras separadas por coma y Fuentra las resaltará automáticamente dentro de cada artículo mientras lees.
        </p>
        <div class="relay-row">
          <input
            type="text"
            class="fn-input"
            placeholder="Ej. local-first, Angular, RSS, seguridad"
            [ngModel]="keywordsDraft()"
            (ngModelChange)="keywordsDraft.set($event)"
          />
          <button type="button" class="fn-btn" (click)="saveKeywords()">Guardar</button>
        </div>
      </section>

      <section class="sec fn-card">
        <h2>CSS Personalizado (estilo Inoreader)</h2>
        <p class="muted">
          Personaliza tipografía, márgenes o bloques de lectura con tu propio CSS local (sin <code>&#64;import</code> externo).
        </p>
        <div class="chip-row">
          <button type="button" class="fn-chip" (click)="applyCssPreset('classic')">Periódico clásico</button>
          <button type="button" class="fn-chip" (click)="applyCssPreset('code')">Código técnico</button>
          <button type="button" class="fn-chip" (click)="applyCssPreset('clear')">Restablecer</button>
        </div>
        <textarea
          class="fn-textarea"
          rows="4"
          placeholder=".fn-prose p { text-indent: 1.2em; }"
          [ngModel]="customCssDraft()"
          (ngModelChange)="customCssDraft.set($event)"
        ></textarea>
        <div class="btn-row">
          <button type="button" class="fn-btn" (click)="saveCustomCss()">Aplicar CSS</button>
        </div>
      </section>

      <section class="sec fn-card">
        <h2>Sincronización web (opcional)</h2>
        <p class="muted">
          En Android, Fuentra consulta tus fuentes RSS/Atom directamente desde el dispositivo. En navegadores web,
          algunos sitios bloquean solicitudes directas por CORS; si cuentas con un proxy propio puedes configurarlo
          aquí (vacío por defecto). El proxy sólo se emplea para fuentes públicas; las autenticadas requieren HTTPS directo sin redirecciones. Las imágenes remotas pueden consultarse al mostrar sus tarjetas o artículos; puedes desactivarlas en Apariencia.
        </p>
        <div class="relay-row">
          <input
            type="url"
            class="fn-input"
            placeholder="Opcional: https://mi-proxy.ejemplo/?url={url}"
            [ngModel]="relayDraft()"
            (ngModelChange)="relayDraft.set($event)"
          />
          <button
            type="button"
            class="fn-btn"
            (click)="saveRelay()"
          >
            Guardar
          </button>
        </div>
      </section>

      <section class="sec fn-card">
        <h2>Portabilidad y copias de seguridad</h2>
        <p class="muted">OPML no incluye campos de contraseña, pero las URLs de fuentes pueden contener tokens privados. El respaldo JSON no está cifrado e incluye datos de biblioteca y las credenciales locales de fuentes privadas, si existen. Guárdalo sólo en un lugar de confianza.</p>
        <div class="btn-row">
          <button type="button" class="fn-btn" (click)="store.exportOpmlFile()">
            <fn-icon name="download" [size]="16" />
            Exportar OPML 2.0
          </button>
          <button type="button" class="fn-btn" (click)="exportBackup()">
            <fn-icon name="download" [size]="16" />
            Exportar respaldo JSON
          </button>
          <label class="fn-btn">
            <fn-icon name="upload" [size]="16" />
            Restaurar JSON
            <input type="file" accept=".json,application/json" hidden (change)="onBackupFile($event)" />
          </label>
          <button type="button" class="fn-btn" (click)="store.purgeReadArticles()">
            Limpiar artículos leídos
          </button>
          <button type="button" class="fn-btn" (click)="store.reloadStarterPack()">
            Recargar ejemplos editoriales
          </button>
        </div>
      </section>

      @if (ota.enabled()) {
        <section class="sec fn-card" aria-label="Actualizaciones firmadas de Fuentra">
          <h2>Actualizaciones de Fuentra</h2>
          <p class="muted">Versión web {{ ota.webVersion() }} · Android 1.1.0. Las actualizaciones firmadas se comprueban únicamente cuando tú lo decides. No sustituyen una actualización de Android.</p>
          <p role="status" aria-live="polite">{{ ota.message() }}</p>
          @if (ota.offer(); as offer) { <p>{{ offer.version }} · {{ (offer.bytes / 1048576).toFixed(2) }} MiB</p> }
          <div class="btn-row">
            @if (ota.state()?.pending) {
              <button class="fn-btn" data-ota-activate type="button" [disabled]="ota.busy()" (click)="ota.activate(draftsClean)">Reiniciar e instalar</button>
            } @else if (ota.offer()) {
              <button class="fn-btn" data-ota-download type="button" [disabled]="ota.busy()" (click)="ota.download()">Descargar y verificar</button>
            } @else {
              <button class="fn-btn" data-ota-check type="button" [disabled]="ota.busy()" (click)="ota.check()">Buscar actualización</button>
            }
          </div>
        </section>
      }
      <section class="sec fn-card danger-sec">
        <h2>Zona de limpieza</h2>
        @if (!confirmClear()) {
          <button type="button" class="fn-btn danger" (click)="confirmClear.set(true)">
            Borrar todos los datos locales
          </button>
        } @else {
          <p class="muted">
            Se eliminarán todas las fuentes, artículos, reglas y notas guardadas en este dispositivo.
          </p>
          <div class="btn-row">
            <button type="button" class="fn-btn" (click)="confirmClear.set(false)">Cancelar</button>
            <button type="button" atrButton appearance="filled" size="small" (click)="clearAll()">
              Confirmar borrado
            </button>
          </div>
        }
      </section>

      <footer class="about">
        <span>Fuentra 1.1.0 · 100% local-first, sin cuentas ni anuncios.</span>
        <a href="privacy.html" target="_self" rel="noopener noreferrer">Política de privacidad</a>
      </footer>
    </div>
  `,
  styles: [
    `
      .settings-page {
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding: 14px 16px calc(32px + env(safe-area-inset-bottom, 0px));
        width: 100%;
        max-width: 1120px;
        margin: 0 auto;
      }
      @media (min-width: 900px) {
        .settings-page {
          padding: 22px 28px 40px;
        }
      }
      .page-head h1 {
        margin: 2px 0 0;
        font-size: 1.45rem;
        font-family: Georgia, serif;
      }
      .sec {
        padding: 16px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .sec h2 {
        margin: 0;
        font-size: 1.04rem;
        font-family: Georgia, serif;
      }
      .group {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .label {
        font-size: 0.82rem;
        font-weight: 700;
        color: var(--fn-ink-muted);
      }
      .chip-row,
      .btn-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .toggles {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding-top: 6px;
        border-top: 1px solid var(--fn-border);
      }
      .toggle-line {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        font-size: 0.9rem;
      }
      .muted {
        margin: 0;
        font-size: 0.86rem;
        color: var(--fn-ink-muted);
        line-height: 1.45;
      }
      .relay-row {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
      }
      .relay-row .fn-input {
        flex: 1 1 240px;
      }
      .about {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: 8px;
        font-size: 0.82rem;
        color: var(--fn-ink-muted);
        padding: 4px 2px;
      }
      .about a {
        color: var(--fn-primary);
        font-weight: 600;
      }
      .swatch-dot {
        width: 12px;
        height: 12px;
        border-radius: 50%;
      }
    `
  ]
})
export class SettingsComponent {
  readonly store = inject(FuentraStore);
  readonly ota=inject(FuentraOta);
  readonly draftsClean=()=>!this.confirmClear()&&this.relayDraft().trim()===this.store.settings().corsRelayUrl&&this.keywordsDraft().split(',').map(s=>s.trim()).filter(s=>s.length>=2).join(',')===this.store.settings().highlightKeywords.join(',')&&this.customCssDraft()===this.store.settings().customCss;
  readonly confirmClear = signal(false);
  readonly relayDraft = signal(this.store.settings().corsRelayUrl);
  readonly keywordsDraft = signal(this.store.settings().highlightKeywords.join(', '));
  readonly customCssDraft = signal(this.store.settings().customCss);

  readonly themes: { id: ThemeMode; label: string }[] = [
    { id: 'system', label: 'Sistema' },
    { id: 'light', label: 'Claro' },
    { id: 'sepia', label: 'Sepia' },
    { id: 'dark', label: 'Oscuro' },
    { id: 'oled', label: 'Negro OLED' }
  ];

  readonly accents: { id: AccentPalette; label: string; hex: string }[] = [
    { id: 'vermilion', label: 'Bermellón', hex: '#b83a24' },
    { id: 'cobalt', label: 'Cobalto', hex: '#1d4ed8' },
    { id: 'emerald', label: 'Esmeralda', hex: '#047857' },
    { id: 'amber', label: 'Ámbar', hex: '#b45309' },
    { id: 'plum', label: 'Ciruela', hex: '#7e22ce' },
    { id: 'slate', label: 'Grafito', hex: '#334155' }
  ];

  readonly openModes: { id: OpenMode; label: string }[] = [
    { id: 'reader', label: 'Lector RSS' },
    { id: 'fulltext', label: 'Texto completo' },
    { id: 'web', label: 'Web interna' }
  ];

  readonly retentionOptions = [
    { val: 150, label: '150' },
    { val: 300, label: '300' },
    { val: 500, label: '500' },
    { val: 1000, label: '1.000' },
    { val: 0, label: 'Todas (máx. 5000)' }
  ];

  readonly densities: { id: ViewDensity; label: string }[] = [
    { id: 'hero', label: 'Portada' },
    { id: 'magazine', label: 'Revista' },
    { id: 'grid', label: 'Mosaico' },
    { id: 'editorial', label: 'Editorial' },
    { id: 'compact', label: 'Compacta' }
  ];

  readonly fonts: { id: ReaderFont; label: string }[] = [
    { id: 'serif', label: 'Editorial Serif' },
    { id: 'sans', label: 'Sans' },
    { id: 'humanist', label: 'Humanista' },
    { id: 'dyslexia', label: 'Lectura clara' },
    { id: 'mono', label: 'Mono' }
  ];

  async saveKeywords(): Promise<void> {
    const list = this.keywordsDraft()
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);
    await this.store.updateSettings({ highlightKeywords: list });
    this.store.notify(list.length ? `${list.length} palabras clave activas para resaltado.` : 'Resaltado desactivado.');
  }

  applyCssPreset(preset: 'classic' | 'code' | 'clear'): void {
    if (preset === 'classic') {
      this.customCssDraft.set('.fn-prose p { text-indent: 1.3em; margin-bottom: 0.9em; }\n.art-title { letter-spacing: -0.025em; }');
    } else if (preset === 'code') {
      this.customCssDraft.set('.fn-prose pre { border: 1px solid var(--fn-border); font-size: 0.86em; }\n.fn-prose code { color: var(--fn-primary); }');
    } else {
      this.customCssDraft.set('');
    }
    void this.saveCustomCss();
  }

  async saveCustomCss(): Promise<void> {
    if(safeCustomCss(this.customCssDraft())===null){this.store.notify("CSS no aplicado: no se permiten importaciones, URLs, escapes ni funciones que carguen recursos.");return;}
    await this.store.updateSettings({ customCss: this.customCssDraft() });
    this.store.notify(this.customCssDraft().trim() ? 'CSS personalizado aplicado.' : 'CSS personalizado restablecido.');
  }

  async exportBackup(): Promise<void> {
    if(this.store.feeds().some(f=>!!f.basicAuth)&&!window.confirm("El JSON contiene credenciales sin cifrar. ¿Exportar el respaldo completo?"))return;
    await this.store.exportBackupFile();
  }

  async saveRelay(): Promise<void> {
    await this.store.updateSettings({ corsRelayUrl: this.relayDraft().trim() });
    this.store.notify('Preferencia de proxy guardada.');
  }

  async onBackupFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await this.store.restoreBackupText(text);
    } catch (err) {
      this.store.notify(err instanceof Error ? err.message : 'Respaldo inválido.');
    } finally {
      input.value = '';
    }
  }

  async clearAll(): Promise<void> {
    await this.store.clearAllLocalData();
    this.confirmClear.set(false);
  }
}
