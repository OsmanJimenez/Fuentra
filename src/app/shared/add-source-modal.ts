import { ChangeDetectionStrategy, Component, effect, HostListener, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AtralumeButton } from '@osmanjimenez/atralume/button';
import { FuentraStore } from '../core/store';
import { FnIconComponent } from './icon';

@Component({
  selector: 'fn-add-source-modal',
  standalone: true,
  imports: [FormsModule, AtralumeButton, FnIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.addModalOpen()) {
      <div class="modal-backdrop" (click)="close()">
        <div
          class="modal-card fn-card"
          role="dialog"
          aria-modal="true"
          aria-label="Añadir fuente o contenido"
          data-test="add-source-modal"
          (click)="$event.stopPropagation()"
        >
          <header class="modal-head">
            <div>
              <div class="fn-kicker">Suscripción rápida · 100% local</div>
              <h2>Añadir fuente a Fuentra</h2>
            </div>
            <button type="button" class="fn-icon-btn" (click)="close()" aria-label="Cerrar ventana">
              ✕
            </button>
          </header>

          <div class="modal-tabs" role="tablist">
            <button type="button" class="fn-chip" [class.active]="mode() === 'url'" (click)="setMode('url')">
              URL / Sitio / Social
            </button>
            <button type="button" class="fn-chip" [class.active]="mode() === 'paste'" (click)="setMode('paste')">
              Pegar XML / JSON
            </button>
            <button type="button" class="fn-chip" [class.active]="mode() === 'opml'" (click)="setMode('opml')">
              Importar OPML
            </button>
            <button type="button" class="fn-chip" [class.active]="mode() === 'clip'" (click)="setMode('clip')">
              Recortar artículo
            </button>
          </div>

          @if (mode() === 'url') {
            <div class="modal-form">
              <label class="field">
                <span>URL de feed, sitio web, <code>r/comunidad</code>, <code>usuario/repo</code>, Mastodon o Bluesky</span>
                <input
                  type="text"
                  class="fn-input"
                  placeholder="https://blog.osmanjimenez.dev · angular/angular · r/angular"
                  [(ngModel)]="newUrl"
                  (keyup.enter)="submitUrl()"
                />
              </label>
              <div class="two-col">
                <label class="field">
                  <span>Carpeta</span>
                  <input type="text" class="fn-input" placeholder="General" [(ngModel)]="newFolder" />
                </label>
                <label class="field">
                  <span>Nombre personalizado (opcional)</span>
                  <input type="text" class="fn-input" placeholder="Mi fuente" [(ngModel)]="newCustomTitle" />
                </label>
              </div>
              @if (errorMsg()) {
                <p class="error-msg">{{ errorMsg() }}</p>
              }
              <div class="modal-actions">
                <button type="button" class="fn-btn" (click)="close()">Cancelar</button>
                <button
                  type="button"
                  atrButton
                  appearance="filled"
                  size="medium"
                  [disabled]="busy() || !newUrl.trim()"
                  (click)="submitUrl()"
                >
                  {{ busy() ? 'Consultando...' : 'Suscribir fuente' }}
                </button>
              </div>
            </div>
          }

          @if (mode() === 'paste') {
            <div class="modal-form">
              <label class="field">
                <span>Carpeta</span>
                <input type="text" class="fn-input" placeholder="Importadas" [(ngModel)]="pasteFolder" />
              </label>
              <label class="field">
                <span>Contenido RSS 2.0, Atom 1.0 o JSON Feed 1.1 (offline)</span>
                <textarea
                  class="fn-textarea"
                  rows="5"
                  placeholder="Pega aquí el XML o JSON del feed..."
                  [(ngModel)]="pasteRaw"
                ></textarea>
              </label>
              @if (errorMsg()) {
                <p class="error-msg">{{ errorMsg() }}</p>
              }
              <div class="modal-actions">
                <button type="button" class="fn-btn" (click)="close()">Cancelar</button>
                <button
                  type="button"
                  atrButton
                  appearance="filled"
                  size="medium"
                  [disabled]="busy() || !pasteRaw.trim()"
                  (click)="submitPaste()"
                >
                  Importar artículos
                </button>
              </div>
            </div>
          }

          @if (mode() === 'opml') {
            <div class="modal-form">
              <p class="hint">Importa tus carpetas y suscripciones desde Feeder, Inoreader, Feedly o NetNewsWire.</p>
              <label class="fn-btn upload-btn">
                <fn-icon name="upload" [size]="16" />
                Elegir archivo .opml o .xml
                <input type="file" accept=".opml,.xml,text/xml,application/xml" hidden (change)="onOpmlFile($event)" />
              </label>
              <label class="field">
                <span>O pega el documento OPML</span>
                <textarea class="fn-textarea" rows="4" placeholder="<opml version=&quot;2.0&quot;>..." [(ngModel)]="opmlRaw"></textarea>
              </label>
              @if (errorMsg()) {
                <p class="error-msg">{{ errorMsg() }}</p>
              }
              <div class="modal-actions">
                <button type="button" class="fn-btn" (click)="close()">Cancelar</button>
                <button
                  type="button"
                  atrButton
                  appearance="filled"
                  size="medium"
                  [disabled]="busy() || !opmlRaw.trim()"
                  (click)="submitOpml()"
                >
                  Importar OPML
                </button>
              </div>
            </div>
          }

          @if (mode() === 'clip') {
            <div class="modal-form">
              <p class="hint">Guarda cualquier página web suelta en tu Cola de lectura sin suscribirte al sitio.</p>
              <label class="field">
                <span>URL del artículo</span>
                <input
                  type="url"
                  class="fn-input"
                  placeholder="https://ejemplo.org/articulo"
                  [(ngModel)]="clipUrl"
                  (keyup.enter)="submitClip()"
                />
              </label>
              @if (errorMsg()) {
                <p class="error-msg">{{ errorMsg() }}</p>
              }
              <div class="modal-actions">
                <button type="button" class="fn-btn" (click)="close()">Cancelar</button>
                <button
                  type="button"
                  atrButton
                  appearance="filled"
                  size="medium"
                  [disabled]="busy() || !clipUrl.trim()"
                  (click)="submitClip()"
                >
                  {{ busy() ? 'Guardando...' : 'Guardar en cola' }}
                </button>
              </div>
            </div>
          }
        </div>
      </div>
    }
  `,
  styles: [
    `
      .modal-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(10, 13, 18, 0.58);
        backdrop-filter: blur(4px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        z-index: 80;
      }
      .modal-card {
        width: 100%;
        max-width: 580px;
        max-height: 90dvh;
        overflow-y: auto;
        padding: 20px;
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .modal-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
      }
      .modal-head h2 {
        margin: 2px 0 0;
        font-family: Georgia, serif;
        font-size: 1.3rem;
      }
      .modal-tabs {
        display: flex;
        flex-wrap: wrap;
        gap: 7px;
      }
      .modal-form {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .two-col {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
        gap: 10px;
      }
      .field {
        display: flex;
        flex-direction: column;
        gap: 5px;
        font-size: 0.84rem;
        font-weight: 600;
        color: var(--fn-ink-muted);
      }
      .hint {
        margin: 0;
        font-size: 0.86rem;
        color: var(--fn-ink-muted);
      }
      .upload-btn {
        width: fit-content;
      }
      .error-msg {
        margin: 0;
        color: var(--fn-danger);
        font-size: 0.85rem;
        font-weight: 600;
      }
      .modal-actions {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
        padding-top: 4px;
      }
    `
  ]
})
export class AddSourceModalComponent {
  readonly store = inject(FuentraStore);
  readonly mode = this.store.addModalMode;
  readonly busy = this.store.addModalBusy;
  private previousFocus:HTMLElement|null=null;
  constructor(){effect(()=>{if(this.store.addModalOpen()){this.previousFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;requestAnimationFrame(()=>document.querySelector<HTMLElement>('[data-test="add-source-modal"] input:not([type=file]), [data-test="add-source-modal"] button')?.focus());}else{const prior=this.previousFocus;this.previousFocus=null;requestAnimationFrame(()=>{if(prior?.isConnected)prior.focus();});}});}
  @HostListener("document:keydown",["$event"]) trap(event:KeyboardEvent){if(!this.store.addModalOpen()||event.key!=="Tab")return;const nodes=[...document.querySelectorAll<HTMLElement>('[data-test="add-source-modal"] button:not([disabled]), [data-test="add-source-modal"] input:not([type=file]):not([disabled]), [data-test="add-source-modal"] textarea:not([disabled])')].filter(e=>e.getClientRects().length);if(!nodes.length)return;const first=nodes[0],last=nodes[nodes.length-1],active=document.activeElement;if(event.shiftKey&&(active===first||!nodes.includes(active as HTMLElement))){event.preventDefault();last.focus();}else if(!event.shiftKey&&(active===last||!nodes.includes(active as HTMLElement))){event.preventDefault();first.focus();}}
  readonly errorMsg = signal('');

  newUrl = '';
  newFolder = 'General';
  newCustomTitle = '';
  pasteFolder = 'Importadas';
  pasteRaw = '';
  opmlRaw = '';
  clipUrl = '';

  setMode(m: 'url' | 'paste' | 'opml' | 'clip'): void {
    if(this.busy())return;
    this.errorMsg.set('');
    this.mode.set(m);
  }

  close(): void {
    if(this.busy())return;
    this.errorMsg.set('');
    this.store.closeAddModal();
  }

  async submitUrl(): Promise<void> {
    if(this.busy())return;
    this.errorMsg.set('');
    this.busy.set(true);
    try {
      await this.store.addFeedByUrl(this.newUrl, this.newFolder, this.newCustomTitle);
      this.newUrl = '';
      this.newCustomTitle = '';
      this.busy.set(false);this.close();
    } catch (err) {
      this.errorMsg.set(err instanceof Error ? err.message : 'No se pudo suscribir la fuente.');
    } finally {
      this.busy.set(false);
    }
  }

  async submitPaste(): Promise<void> {
    if(this.busy())return;this.busy.set(true);
    this.errorMsg.set('');
    try {
      await this.store.importRawFeed(this.pasteRaw, this.pasteFolder);
      this.pasteRaw = '';
      this.busy.set(false);this.close();
    } catch (err) {
      this.errorMsg.set(err instanceof Error ? err.message : 'Contenido RSS/Atom/JSON inválido.');
    }finally{this.busy.set(false);}
  }

  async onOpmlFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file||this.busy()) return;
    if(file.size>16*1024*1024){this.errorMsg.set('El OPML supera 16 MiB; divide el archivo antes de importar.');input.value='';return;}
    this.busy.set(true);try{this.opmlRaw=await file.text();}catch{this.errorMsg.set('No se pudo leer el OPML.');return;}finally{input.value='';this.busy.set(false);}
    await this.submitOpml();
  }

  async submitOpml(): Promise<void> {
    if(this.busy())return;this.busy.set(true);
    this.errorMsg.set('');
    try {
      await this.store.importOpmlText(this.opmlRaw);
      this.opmlRaw = '';
      this.busy.set(false);this.close();
    } catch (err) {
      this.errorMsg.set(err instanceof Error ? err.message : 'Documento OPML inválido.');
    }finally{this.busy.set(false);}
  }

  async submitClip(): Promise<void> {
    if(this.busy())return;
    this.errorMsg.set('');
    this.busy.set(true);
    try {
      const art = await this.store.clipWebArticle(this.clipUrl);
      this.clipUrl = '';
      this.busy.set(false);this.close();
      this.store.activeTab.set('feed');
      await this.store.openArticle(art.id);
    } catch (err) {
      this.errorMsg.set(err instanceof Error ? err.message : 'No se pudo guardar el artículo.');
    } finally {
      this.busy.set(false);
    }
  }
}
