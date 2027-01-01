import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AtralumeButton } from '@osmanjimenez/atralume/button';
import { FeedDiscoveryService, type DiscoveryCategory, type LiveSearchResult } from '../../core/discovery';
import { FuentraStore } from '../../core/store';
import { checkOpmlDocument, validateFeedDocument, type FeedValidationReport, type OpmlCheckReport } from '../../domain/inoreader-tools';
import type { Feed, OpenMode, RuleAction, RuleField } from '../../domain/models';
import { FnIconComponent } from '../../shared/icon';

@Component({
  selector: 'fn-sources',
  standalone: true,
  imports: [FormsModule, AtralumeButton, FnIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="sources-page">
      <header class="page-head">
        <div>
          <div class="fn-kicker">Suscripciones y filtrado</div>
          <h1>Fuentes y Reglas</h1>
        </div>
        <div class="head-btns">
          <button type="button" class="fn-btn" (click)="store.exportOpmlFile()">
            <fn-icon name="download" [size]="16" />
            OPML
          </button>
          <button type="button" atrButton appearance="filled" size="small" (click)="showAddPanel.set(!showAddPanel())">
            {{ showAddPanel() ? 'Cerrar' : '+ Añadir' }}
          </button>
        </div>
      </header>

      <div class="seg-tabs" role="tablist">
        <button type="button" class="fn-chip" [class.active]="subTab() === 'feeds'" (click)="subTab.set('feeds')">
          Fuentes ({{ store.feeds().length }})
        </button>
        <button type="button" class="fn-chip" [class.active]="subTab() === 'discover'" (click)="subTab.set('discover')">
          Descubrir (Gratis)
        </button>
        <button type="button" class="fn-chip" [class.active]="subTab() === 'rules'" (click)="subTab.set('rules')">
          Reglas ({{ store.rules().length }})
        </button>
        <button type="button" class="fn-chip" [class.active]="subTab() === 'tools'" (click)="subTab.set('tools')">
          Herramientas RSS
        </button>
      </div>

      @if (showAddPanel()) {
        <section class="add-panel fn-card" data-test="add-source-panel">
          <div class="seg-tabs">
            <button type="button" class="fn-chip" [class.active]="addMode() === 'url'" (click)="addMode.set('url')">
              URL RSS / Atom / JSON
            </button>
            <button type="button" class="fn-chip" [class.active]="addMode() === 'paste'" (click)="addMode.set('paste')">
              Pegar XML / JSON
            </button>
            <button type="button" class="fn-chip" [class.active]="addMode() === 'opml'" (click)="addMode.set('opml')">
              Importar OPML
            </button>
          </div>

          @if (addMode() === 'url') {
            <div class="form-grid">
              <label class="field">
                <span>URL del sitio/feed, <code>r/comunidad</code>, <code>usuario/repo</code> o Substack</span>
                <input
                  type="text"
                  class="fn-input"
                  placeholder="https://blog.ejemplo.org · r/angular · angular/angular"
                  [(ngModel)]="newUrl"
                />
              </label>
              <div class="two-col">
                <label class="field">
                  <span>Carpeta / Etiqueta</span>
                  <input type="text" class="fn-input" placeholder="Tecnología" [(ngModel)]="newFolder" />
                </label>
                <label class="field">
                  <span>Nombre personalizado (opcional)</span>
                  <input type="text" class="fn-input" placeholder="Mi blog favorito" [(ngModel)]="newCustomTitle" />
                </label>
              </div>
              @if (addError()) {
                <p class="error-msg">{{ addError() }}</p>
              }
              <div class="form-actions">
                <button
                  type="button"
                  atrButton
                  appearance="filled"
                  size="medium"
                  [disabled]="adding() || !newUrl.trim()"
                  (click)="submitUrl()"
                >
                  {{ adding() ? 'Consultando...' : 'Suscribir fuente' }}
                </button>
              </div>
            </div>
          }

          @if (addMode() === 'paste') {
            <div class="form-grid">
              <label class="field">
                <span>Carpeta</span>
                <input type="text" class="fn-input" placeholder="Importadas" [(ngModel)]="pasteFolder" />
              </label>
              <label class="field">
                <span>Contenido RSS, Atom o JSON Feed (100% offline)</span>
                <textarea
                  class="fn-textarea"
                  rows="5"
                  placeholder="Pega aquí el XML de un feed RSS/Atom o un JSON Feed..."
                  [(ngModel)]="pasteRaw"
                ></textarea>
              </label>
              @if (addError()) {
                <p class="error-msg">{{ addError() }}</p>
              }
              <div class="form-actions">
                <button
                  type="button"
                  atrButton
                  appearance="filled"
                  size="medium"
                  [disabled]="!pasteRaw.trim()"
                  (click)="submitPaste()"
                >
                  Importar artículos
                </button>
              </div>
            </div>
          }

          @if (addMode() === 'opml') {
            <div class="form-grid">
              <p class="hint">
                Compatible con archivos OPML 2.0 exportados desde Feeder, NetNewsWire, Feedly o Inoreader.
              </p>
              <label class="fn-btn upload-label">
                <fn-icon name="upload" [size]="16" />
                Seleccionar archivo .opml o .xml
                <input type="file" accept=".opml,.xml,text/xml,application/xml" hidden (change)="onOpmlFile($event)" />
              </label>
              <label class="field">
                <span>O pega el contenido OPML directamente</span>
                <textarea class="fn-textarea" rows="4" placeholder="<opml version=&quot;2.0&quot;>..." [(ngModel)]="opmlRaw"></textarea>
              </label>
              @if (addError()) {
                <p class="error-msg">{{ addError() }}</p>
              }
              <div class="form-actions">
                <button
                  type="button"
                  atrButton
                  appearance="filled"
                  size="medium"
                  [disabled]="!opmlRaw.trim()"
                  (click)="submitOpml()"
                >
                  Importar OPML
                </button>
              </div>
            </div>
          }
        </section>
      }

      @if (subTab() === 'feeds') {
        @if (store.folders().length === 0) {
          <section class="empty fn-card">
            <p>No tienes fuentes suscritas todavía.</p>
            <button type="button" class="fn-btn" (click)="store.reloadStarterPack()">
              Cargar paquete editorial de ejemplo
            </button>
          </section>
        } @else {
          @for (folder of store.folders(); track folder.name) {
            <section class="folder-group">
              <div class="folder-head">
                <button type="button" class="folder-btn" (click)="store.selectFolder(folder.name)">
                  <fn-icon name="folder" [size]="16" />
                  <span>{{ folder.name }}</span>
                </button>
                <span class="tabular folder-count">{{ folder.unread }} sin leer</span>
              </div>

              <div class="feeds-grid">
                @for (feed of folder.feeds; track feed.id) {
                  <div class="feed-item fn-card">
                    <div class="feed-main">
                      <button type="button" class="feed-open" (click)="store.selectFeed(feed.id)">
                        <span class="color-bar" [style.background]="feed.color"></span>
                        <div class="feed-info">
                          <div class="feed-name">{{ feed.customTitle || feed.title }}</div>
                          <div class="feed-meta">
                            <span>{{ feed.format.toUpperCase() }}</span> ·
                            <span class="tabular">{{ unreadFor(feed.id) }} sin leer</span>
                            @if (feed.lastImportOffered !== undefined) { <span class="mini-label">{{ feed.lastImportProcessed }} consideradas de {{ feed.lastImportOffered }} ofrecidas @if ((feed.lastImportProcessed ?? 0) < feed.lastImportOffered) { · Límite aplicado: ajusta la fuente }</span> }
                            @if (feed.lastError) {
                              · <span class="err-tag">Aviso de red</span>
                            }
                          </div>
                        </div>
                      </button>

                      <div class="feed-btns">
                        <button
                          type="button"
                          class="fn-icon-btn"
                          (click)="store.syncFeed(feed.id)"
                          aria-label="Sincronizar esta fuente"
                          title="Sincronizar"
                        >
                          <fn-icon name="refresh" [size]="16" />
                        </button>
                        <button
                          type="button"
                          class="fn-icon-btn"
                          (click)="toggleEditFeed(feed)"
                          aria-label="Editar fuente"
                          title="Ajustes de fuente"
                        >
                          <fn-icon name="settings" [size]="16" />
                        </button>
                        <button
                          type="button"
                          class="fn-icon-btn"
                          (click)="store.deleteFeed(feed.id)"
                          aria-label="Eliminar fuente"
                          title="Eliminar"
                        >
                          <fn-icon name="trash" [size]="16" />
                        </button>
                      </div>
                    </div>

                    @if (editingFeedId() === feed.id) {
                      <div class="feed-editor">
                        <div class="two-col">
                          <label class="field">
                            <span>Nombre visible</span>
                            <input type="text" class="fn-input" [(ngModel)]="editFeedTitle" />
                          </label>
                          <label class="field">
                            <span>Carpeta</span>
                            <input type="text" class="fn-input" [(ngModel)]="editFeedFolder" />
                          </label>
                        </div>
                        <div class="chips-block">
                          <span class="mini-label">Al abrir artículos de esta fuente:</span>
                          <div class="chip-row">
                            <button type="button" class="fn-chip" [class.active]="editFeedOpenMode === 'reader'" (click)="editFeedOpenMode = 'reader'">Lector RSS</button>
                            <button type="button" class="fn-chip" [class.active]="editFeedOpenMode === 'fulltext'" (click)="editFeedOpenMode = 'fulltext'">Texto completo</button>
                            <button type="button" class="fn-chip" [class.active]="editFeedOpenMode === 'web'" (click)="editFeedOpenMode = 'web'">Web interna</button>
                          </div>
                        </div>
                        <div class="toggle-row">
                          <label class="check-label">
                            <input type="checkbox" [(ngModel)]="editFeedSync" />
                            Incluir en sincronización global
                          </label>
                        </div>
                        <label class="field"><span>Entradas por actualización (1–5000)</span><input type="number" min="1" max="5000" step="1" class="fn-input" [(ngModel)]="editFeedMaxItems" /></label>
                        <label class="field">
                          <span>Autenticación HTTP Basic opcional (usuario:contraseña · solo local)</span>
                          <input
                            type="password"
                            class="fn-input"
                            placeholder="usuario:contraseña · HTTPS directo"
                            [(ngModel)]="editFeedAuth"
                          />
                          <small>Se guardan localmente sin cifrar. Sólo HTTPS directo, sin proxy ni redirecciones; el respaldo JSON puede incluirlas.</small>
                        </label>
                        <div class="form-actions">
                          <button type="button" class="fn-btn" (click)="editingFeedId.set(null)">Cancelar</button>
                          <button type="button" atrButton appearance="filled" size="small" (click)="saveFeedEdit(feed.id)">
                            Guardar cambios
                          </button>
                        </div>
                      </div>
                    }
                  </div>
                }
              </div>
            </section>
          }
        }
      }

      @if (subTab() === 'discover') {
        <section class="discover-box fn-card">
          <div class="fn-kicker">Buscador en vivo · directorios públicos sin clave</div>
          <p class="hint">
            Cuando buscas, tu consulta se envía a los servicios seleccionados (pueden limitar o rechazar peticiones). <strong>Apple Podcasts</strong>, <strong>GitHub Releases</strong>, <strong>Bluesky</strong>, <strong>Mastodon</strong>, <strong>Google News / HN / DEV.to</strong> (sugerencias RSS sin verificar) y Feedly en Android; o pega cualquier sitio web (ej. <code>blog.osmanjimenez.dev</code>) para autodescubrir su RSS.
          </p>

          <div class="discover-search-row">
            <input
              type="search"
              class="fn-input"
              placeholder="Busca un tema, podcast, creador, repo o pega una URL (ej. blog.osmanjimenez.dev)..."
              [(ngModel)]="liveQuery"
              (keyup.enter)="runLiveDiscovery()"
            />
            <button
              type="button"
              atrButton
              appearance="filled"
              size="medium"
              [disabled]="searchingLive() || !liveQuery.trim()"
              (click)="runLiveDiscovery()"
            >
              {{ searchingLive() ? 'Buscando...' : 'Buscar en vivo' }}
            </button>
          </div>

          <div class="seg-tabs" role="group" aria-label="Filtrar servicios de búsqueda">
            @for (cat of discoveryCategories; track cat.id) {
              <button
                type="button"
                class="fn-chip"
                [class.active]="discoverCategory() === cat.id" [disabled]="searchingLive()"
                (click)="setDiscoverCategory(cat.id)"
              >
                {{ cat.label }}
              </button>
            }
          </div>

          @if (!hasSearched() && liveResults().length === 0) {
            <div class="quick-topics">
              <span class="mini-label">Búsquedas rápidas en vivo:</span>
              <div class="seg-tabs">
                @for (topic of quickTopics; track topic) {
                  <button type="button" class="fn-chip" (click)="searchQuickTopic(topic)">
                    {{ topic }}
                  </button>
                }
              </div>
            </div>
          }

          @if (liveError()) {
            <p class="error-msg">{{ liveError() }}</p>
          }

          @if (liveResults().length > 0) {
            <div class="results-meta">
              <span class="tabular">{{ liveResults().length }} resultados y sugerencias RSS</span>
            </div>
            <div class="discover-grid">
              @for (r of liveResults(); track r.url) {
                <div class="discover-card fn-card">
                  <div class="disc-top">
                    <span class="rule-badge">{{ r.badge }}</span>
                    <span class="disc-lang">{{ r.folder }}</span>
                  </div>
                  <div class="disc-head">
                    @if (r.artwork && store.settings().showImages) {
                      <img class="disc-avatar" [src]="r.artwork" alt="" loading="lazy" referrerpolicy="no-referrer" />
                    }
                    <strong class="disc-title">{{ r.title }}</strong>
                  </div>
                  <p class="hint disc-desc">{{ r.description }}</p>
                  <div class="form-actions disc-footer">
                    <button
                      type="button"
                      class="fn-btn"
                      [class.primary]="!isSubscribed(r.url)"
                      [disabled]="isSubscribed(r.url) || adding()"
                      (click)="subscribeQuick(r.url, r.folder, r.title)"
                    >
                      {{ isSubscribed(r.url) ? 'Suscrita ✓' : '+ Suscribir' }}
                    </button>
                  </div>
                </div>
              }
            </div>
          }
        </section>
      }

      @if (subTab() === 'tools') {
        <section class="discover-box fn-card">
          <div class="fn-kicker">Monitor de Cambios Web (Web Feeds · Track Changes)</div>
          <p class="hint">
            Sigue cualquier página web sin RSS para detectar localmente cambios de contenido cuando sincronices.
          </p>
          <div class="two-col">
            <input type="url" class="fn-input" placeholder="https://ejemplo.org/precios" [(ngModel)]="webMonitorUrl" />
            <input type="text" class="fn-input" placeholder="Nombre del monitor (opcional)" [(ngModel)]="webMonitorTitle" />
          </div>
          <div class="form-actions">
            <button
              type="button"
              atrButton
              appearance="filled"
              size="small"
              [disabled]="adding() || !webMonitorUrl.trim()"
              (click)="createWebMonitor()"
            >
              Crear monitor web
            </button>
          </div>
        </section>

        <section class="discover-box fn-card">
          <div class="fn-kicker">Newsletters (.eml / .html) y Distribución (Output Feeds)</div>
          <div class="seg-tabs">
            <label class="fn-btn">
              <fn-icon name="upload" [size]="16" />
              Importar Newsletter (.eml / .html)
              <input type="file" accept=".eml,.html,.htm,.txt" hidden (change)="onNewsletterFile($event)" />
            </label>
            <button type="button" class="fn-btn" (click)="store.exportOutputRssFile()">
              <fn-icon name="download" [size]="16" />
              Output RSS 2.0
            </button>
            <button type="button" class="fn-btn" (click)="store.exportOutputJsonFeedFile()">
              <fn-icon name="download" [size]="16" />
              Output JSON Feed
            </button>
            <button type="button" class="fn-btn" (click)="store.exportDigestMarkdownFile()">
              <fn-icon name="download" [size]="16" />
              Boletín Markdown
            </button>
          </div>
        </section>

        <section class="discover-box fn-card">
          <div class="fn-kicker">Validador de Feeds RSS/Atom/Podcast y Verificador OPML</div>
          <textarea
            class="fn-textarea"
            rows="4"
            placeholder="Pega aquí un XML de feed (RSS/Atom), JSON Feed o un documento OPML para validarlo..."
            [(ngModel)]="validatorInput"
          ></textarea>
          <div class="form-actions">
            <button type="button" class="fn-btn" [disabled]="!validatorInput.trim()" (click)="runOpmlCheck()">
              Verificar OPML
            </button>
            <button type="button" atrButton appearance="filled" size="small" [disabled]="!validatorInput.trim()" (click)="runFeedValidate()">
              Validar Feed / Podcast
            </button>
          </div>
          @if (feedReport(); as rep) {
            <div class="hint">
              @if (rep.valid) {
                <strong>✓ Feed válido ({{ rep.format?.toUpperCase() }})</strong> · {{ rep.title }} · {{ rep.itemCount }} artículos · {{ rep.withAudio }} audios/podcasts.
                @for (w of rep.warnings; track w) {
                  <div>⚠ {{ w }}</div>
                }
              } @else {
                <span class="error-msg">✗ {{ rep.error }}</span>
              }
            </div>
          }
          @if (opmlReport(); as op) {
            <div class="hint">
              @if (op.valid) {
                <strong>✓ OPML válido</strong> · {{ op.feedCount }} fuentes en {{ op.folders.length }} carpetas ({{ op.folders.join(', ') }}).
              } @else {
                <span class="error-msg">✗ {{ op.error }}</span>
              }
            </div>
          }
        </section>
      }

      @if (subTab() === 'rules') {
        <section class="rule-builder fn-card">
          <div class="fn-kicker">Nueva regla automática</div>
          <div class="two-col">
            <label class="field">
              <span>Nombre de la regla</span>
              <input type="text" class="fn-input" placeholder="Ej. Priorizar Angular y RSS" [(ngModel)]="ruleName" />
            </label>
            <label class="field">
              <span>Palabras clave (separadas por coma)</span>
              <input type="text" class="fn-input" placeholder="angular, rss, rendimiento" [(ngModel)]="rulePattern" />
            </label>
          </div>
          <div class="chips-block">
            <span class="mini-label">Buscar en:</span>
            <div class="chip-row">
              @for (f of ruleFields; track f.id) {
                <button type="button" class="fn-chip" [class.active]="ruleField === f.id" (click)="ruleField = f.id">
                  {{ f.label }}
                </button>
              }
            </div>
          </div>
          <div class="chips-block">
            <span class="mini-label">Acción:</span>
            <div class="chip-row">
              @for (a of ruleActions; track a.id) {
                <button type="button" class="fn-chip" [class.active]="ruleAction === a.id" (click)="ruleAction = a.id">
                  {{ a.label }}
                </button>
              }
            </div>
          </div>
          @if (ruleAction === 'tag') {
            <label class="field">
              <span>Nombre de la etiqueta automática</span>
              <input type="text" class="fn-input" placeholder="Lectura obligada" [(ngModel)]="ruleTagValue" />
            </label>
          }
          <div class="form-actions">
            <button
              type="button"
              atrButton
              appearance="filled"
              size="medium"
              [disabled]="!rulePattern.trim()"
              (click)="createRule()"
            >
              Crear y aplicar regla
            </button>
          </div>
        </section>

        <div class="rules-list">
          @for (r of store.rules(); track r.id) {
            <div class="rule-card fn-card">
              <div class="rule-info">
                <div class="rule-title">
                  <span class="rule-badge" [attr.data-action]="r.action">{{ actionLabel(r.action) }}</span>
                  <strong>{{ r.name }}</strong>
                </div>
                <div class="rule-meta">
                  Patrón: <code>{{ r.pattern }}</code> · Campo: {{ r.field }}
                  @if (r.tagValue) {
                    · Etiqueta: #{{ r.tagValue }}
                  }
                </div>
              </div>
              <div class="rule-btns">
                <button type="button" class="fn-chip" [class.active]="r.enabled" (click)="store.toggleRule(r.id)">
                  {{ r.enabled ? 'Activa' : 'Pausada' }}
                </button>
                <button type="button" class="fn-icon-btn" (click)="store.deleteRule(r.id)" aria-label="Eliminar regla">
                  <fn-icon name="trash" [size]="16" />
                </button>
              </div>
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      .sources-page {
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding: 16px 16px calc(28px + env(safe-area-inset-bottom, 0px));
        width: 100%;
        max-width: 1320px;
        margin: 0 auto;
      }
      @media (min-width: 900px) {
        .sources-page {
          padding: 22px 28px 36px;
        }
      }
      .page-head {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
      }
      .page-head h1 {
        margin: 2px 0 0;
        font-size: 1.45rem;
        font-family: Georgia, serif;
      }
      .head-btns {
        display: flex;
        gap: 8px;
        align-items: center;
      }
      .seg-tabs,
      .chip-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .add-panel,
      .rule-builder {
        padding: 16px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .form-grid {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .two-col {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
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
      .form-actions {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
      }
      .error-msg {
        margin: 0;
        color: var(--fn-danger);
        font-size: 0.85rem;
        font-weight: 600;
      }
      .hint {
        margin: 0;
        font-size: 0.86rem;
        color: var(--fn-ink-muted);
      }
      .upload-label {
        width: fit-content;
      }
      .folder-group {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .folder-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      .folder-btn {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        border: none;
        background: transparent;
        font-weight: 700;
        font-size: 0.94rem;
        padding: 4px 0;
      }
      .folder-count {
        font-size: 0.8rem;
        color: var(--fn-ink-muted);
      }
      .feeds-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
        gap: 10px;
      }
      .feed-item {
        padding: 10px 12px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .feed-main {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .feed-open {
        display: flex;
        align-items: center;
        gap: 10px;
        border: none;
        background: transparent;
        text-align: left;
        flex: 1;
        min-width: 0;
        padding: 0;
      }
      .color-bar {
        width: 4px;
        height: 36px;
        border-radius: 99px;
        flex-shrink: 0;
      }
      .feed-info {
        min-width: 0;
      }
      .feed-name {
        font-weight: 700;
        font-size: 0.94rem;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .feed-meta {
        font-size: 0.78rem;
        color: var(--fn-ink-muted);
      }
      .err-tag {
        color: var(--fn-warn);
        font-weight: 700;
      }
      .feed-btns {
        display: flex;
        align-items: center;
      }
      .feed-editor {
        padding-top: 10px;
        border-top: 1px solid var(--fn-border);
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .toggle-row {
        display: flex;
        flex-wrap: wrap;
        gap: 14px;
        font-size: 0.85rem;
      }
      .check-label {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .chips-block {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .mini-label {
        font-size: 0.8rem;
        font-weight: 700;
        color: var(--fn-ink-muted);
      }
      .rules-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .rule-card {
        padding: 12px 14px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
      }
      .rule-title {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-bottom: 4px;
      }
      .rule-badge {
        font-size: 0.72rem;
        font-weight: 700;
        padding: 2px 8px;
        border-radius: 999px;
        background: var(--fn-primary-soft);
        color: var(--fn-primary);
      }
      .rule-badge[data-action='mute'] {
        background: var(--fn-surface-2);
        color: var(--fn-ink-muted);
      }
      .rule-badge[data-action='tag'],
      .rule-badge[data-action='bookmark'] {
        background: var(--fn-accent-soft);
        color: var(--fn-accent);
      }
      .rule-meta {
        font-size: 0.82rem;
        color: var(--fn-ink-muted);
      }
      .rule-btns {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .empty {
        padding: 28px;
        text-align: center;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
      }
      .discover-box {
        padding: 16px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .discover-search-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
      }
      .discover-search-row .fn-input {
        flex: 1 1 220px;
      }
      .discover-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(265px, 1fr));
        gap: 12px;
        align-items: stretch;
      }
      .discover-card {
        padding: 14px;
        display: flex;
        flex-direction: column;
        gap: 8px;
        height: 100%;
      }
      .disc-head {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
      }
      .disc-avatar {
        width: 34px;
        height: 34px;
        border-radius: 8px;
        object-fit: cover;
        flex-shrink: 0;
        background: var(--fn-surface-2);
      }
      .disc-title {
        font-size: 0.94rem;
        line-height: 1.25;
        overflow: hidden;
        text-overflow: ellipsis;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
      }
      .disc-desc {
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        line-height: 1.4;
      }
      .disc-footer {
        margin-top: auto;
        padding-top: 6px;
      }
      .quick-topics {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding-top: 4px;
      }
      .results-meta {
        font-size: 0.8rem;
        font-weight: 700;
        color: var(--fn-ink-muted);
      }
      .disc-top {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 6px;
      }
      .disc-lang {
        font-size: 0.72rem;
        font-weight: 700;
        color: var(--fn-ink-muted);
      }
    `
  ]
})
export class SourcesComponent {
  readonly store = inject(FuentraStore);
  private readonly discovery = inject(FeedDiscoveryService);
  readonly subTab = signal<'feeds' | 'discover' | 'rules' | 'tools'>('feeds');
  readonly discoverCategory = signal<DiscoveryCategory>('all');
  readonly hasSearched = signal(false);
  readonly feedReport = signal<FeedValidationReport | null>(null);
  readonly opmlReport = signal<OpmlCheckReport | null>(null);
  webMonitorUrl = '';
  webMonitorTitle = '';
  validatorInput = '';
  readonly searchingLive = signal(false);
  readonly liveError = signal('');
  readonly liveResults = signal<LiveSearchResult[]>([]);

  liveQuery = '';

  readonly discoveryCategories: { id: DiscoveryCategory; label: string }[] = [
    { id: 'all', label: 'Todo en vivo' },
    { id: 'topics', label: 'Noticias y temas' },
    { id: 'podcasts', label: 'Podcasts RSS' },
    { id: 'github', label: 'GitHub Releases' },
    { id: 'social', label: 'Bluesky / Mastodon' },
    { id: 'site', label: 'Sitio web / URL' }
  ];

  readonly quickTopics = ['Tecnología', 'Inteligencia Artificial', 'Angular', 'Ciencia', 'Diseño UX', 'Ciberseguridad', 'blog.osmanjimenez.dev'];

  readonly showAddPanel = signal(false);
  readonly addMode = signal<'url' | 'paste' | 'opml'>('url');
  readonly adding = signal(false);
  readonly addError = signal('');
  readonly editingFeedId = signal<string | null>(null);

  constructor() {
    effect(() => {
      if (this.store.openAddSourceRequested()) {
        this.showAddPanel.set(true);
        this.store.openAddSourceRequested.set(false);
      }
    });
  }

  newUrl = '';
  newFolder = 'General';
  newCustomTitle = '';
  pasteFolder = 'Importadas';
  pasteRaw = '';
  opmlRaw = '';

  editFeedTitle = '';
  editFeedFolder = '';
  editFeedSync = true;
  editFeedOpenMode: OpenMode = 'reader';
  editFeedAuth = '';
  editFeedMaxItems=500;

  ruleName = '';
  rulePattern = '';
  ruleField: RuleField = 'any';
  ruleAction: RuleAction = 'priority';
  ruleTagValue = '';

  readonly ruleFields: { id: RuleField; label: string }[] = [
    { id: 'any', label: 'Todo el artículo' },
    { id: 'title', label: 'Solo título' },
    { id: 'author', label: 'Autor' },
    { id: 'content', label: 'Contenido' }
  ];

  readonly ruleActions: { id: RuleAction; label: string }[] = [
    { id: 'priority', label: 'Destacar prioritario' },
    { id: 'mute', label: 'Silenciar (Blocklist)' },
    { id: 'bookmark', label: 'Guardar automático' },
    { id: 'tag', label: 'Etiquetar' }
  ];

  unreadFor(feedId: string): number {
    return this.store.unreadByFeed().get(feedId) ?? 0;
  }

  async submitUrl(): Promise<void> {
    this.addError.set('');
    this.adding.set(true);
    try {
      await this.store.addFeedByUrl(this.newUrl, this.newFolder, this.newCustomTitle);
      this.newUrl = '';
      this.newCustomTitle = '';
      this.showAddPanel.set(false);
    } catch (err) {
      this.addError.set(err instanceof Error ? err.message : 'No se pudo añadir la fuente.');
    } finally {
      this.adding.set(false);
    }
  }

  async submitPaste(): Promise<void> {
    this.addError.set('');
    try {
      await this.store.importRawFeed(this.pasteRaw, this.pasteFolder);
      this.pasteRaw = '';
      this.showAddPanel.set(false);
    } catch (err) {
      this.addError.set(err instanceof Error ? err.message : 'Contenido RSS/Atom/JSON inválido.');
    }
  }

  async onOpmlFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.opmlRaw = await file.text();
    input.value = '';
    await this.submitOpml();
  }

  async submitOpml(): Promise<void> {
    this.addError.set('');
    try {
      await this.store.importOpmlText(this.opmlRaw);
      this.opmlRaw = '';
      this.showAddPanel.set(false);
    } catch (err) {
      this.addError.set(err instanceof Error ? err.message : 'Archivo OPML inválido.');
    }
  }

  toggleEditFeed(feed: Feed): void {
    if (this.editingFeedId() === feed.id) {
      this.editingFeedId.set(null);
      return;
    }
    this.editingFeedId.set(feed.id);
    this.editFeedTitle = feed.customTitle || feed.title;
    this.editFeedFolder = feed.folder || 'General';
    this.editFeedSync = feed.syncEnabled;
    this.editFeedOpenMode = feed.defaultOpenMode ?? (feed.autoFullText ? 'fulltext' : 'reader');
    this.editFeedAuth = feed.basicAuth ?? '';
    this.editFeedMaxItems=feed.maxItems;
  }

  async saveFeedEdit(feedId: string): Promise<void> {
    try { await this.store.updateFeed(feedId, {
      customTitle: this.editFeedTitle.trim() || undefined,
      folder: this.editFeedFolder.trim() || 'General',
      syncEnabled: this.editFeedSync,
      autoFullText: this.editFeedOpenMode === 'fulltext',
      defaultOpenMode: this.editFeedOpenMode,
      maxItems:this.editFeedMaxItems,
      basicAuth: this.editFeedAuth.trim() || undefined
    });
    this.editingFeedId.set(null);
    } catch(err) { this.store.notify(err instanceof Error?err.message:"No se pudo guardar la fuente."); }
  }

  async createRule(): Promise<void> {
    if (!this.rulePattern.trim()) return;
    await this.store.saveRule({
      name: this.ruleName.trim() || `${this.actionLabel(this.ruleAction)}: ${this.rulePattern.trim()}`,
      pattern: this.rulePattern.trim(),
      field: this.ruleField,
      action: this.ruleAction,
      tagValue: this.ruleAction === 'tag' ? this.ruleTagValue.trim() : undefined,
      enabled: true
    });
    this.ruleName = '';
    this.rulePattern = '';
    this.ruleTagValue = '';
  }

  actionLabel(action: RuleAction): string {
    return this.ruleActions.find((a) => a.id === action)?.label ?? action;
  }

  isSubscribed(url: string): boolean {
    const clean = url.toLowerCase();
    return this.store.feeds().some((f) => f.url.toLowerCase() === clean);
  }

  setDiscoverCategory(cat: DiscoveryCategory): void {
    this.discoverCategory.set(cat);
    if (this.liveQuery.trim()) void this.runLiveDiscovery();
  }

  searchQuickTopic(topic: string): void {
    this.liveQuery = topic;
    void this.runLiveDiscovery();
  }

  async runLiveDiscovery(): Promise<void> {
    if (!this.liveQuery.trim()||this.searchingLive()) return;
    this.liveError.set('');
    this.searchingLive.set(true);
    this.hasSearched.set(true);
    try {
      const res = await this.discovery.searchUniversal(
        this.liveQuery,
        this.discoverCategory(),
        this.store.settings().corsRelayUrl
      );
      this.liveResults.set(res);
      if(this.discovery.lastUnavailable) this.liveError.set(this.discovery.lastUnavailable+' directorios no respondieron. Los resultados disponibles se muestran aparte.');
      else if (!res.length) this.liveError.set('Sin resultados para esa búsqueda. Prueba otro término o pega la URL del sitio.');
    } catch (err) {
      this.liveError.set(err instanceof Error ? err.message : 'No se pudo completar la búsqueda en vivo.');
    } finally {
      this.searchingLive.set(false);
    }
  }

  async subscribeQuick(url: string, folder: string, title: string): Promise<void> {
    this.adding.set(true);
    try {
      await this.store.addFeedByUrl(url, folder, title);
    } catch (err) {
      this.store.notify(err instanceof Error ? err.message : 'No se pudo suscribir.');
    } finally {
      this.adding.set(false);
    }
  }

  async createWebMonitor(): Promise<void> {
    if (!this.webMonitorUrl.trim()) return;
    this.adding.set(true);
    try {
      await this.store.addWebChangeMonitor(this.webMonitorUrl, this.webMonitorTitle);
      this.webMonitorUrl = '';
      this.webMonitorTitle = '';
      this.subTab.set('feeds');
    } catch (err) {
      this.store.notify(err instanceof Error ? err.message : 'No se pudo crear el monitor web.');
    } finally {
      this.adding.set(false);
    }
  }

  async onNewsletterFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const text = await file.text();
    input.value = '';
    const art = await this.store.importNewsletterText(text);
    this.store.activeTab.set('feed');
    await this.store.openArticle(art.id);
  }

  runFeedValidate(): void {
    this.opmlReport.set(null);
    this.feedReport.set(validateFeedDocument(this.validatorInput));
  }

  runOpmlCheck(): void {
    this.feedReport.set(null);
    this.opmlReport.set(checkOpmlDocument(this.validatorInput));
  }
}
