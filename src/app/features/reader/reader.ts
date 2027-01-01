import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, type SafeResourceUrl } from '@angular/platform-browser';
import { AtralumeButton } from '@osmanjimenez/atralume/button';
import { FilesService } from '../../core/files';
import { FuentraStore } from '../../core/store';
import { TtsService } from '../../core/tts';
import { highlightKeywordsInHtml } from '../../domain/discovery';
import { summarizeArticleLocally } from '../../domain/inoreader-tools';
import type { AccentPalette, OpenMode, ReaderFont, ThemeMode } from '../../domain/models';
import { FnIconComponent } from '../../shared/icon';

@Component({
  selector: 'fn-reader',
  standalone: true,
  imports: [FormsModule, AtralumeButton, FnIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (article(); as art) {
      <div class="reader-shell">
        <div class="progress-track" aria-hidden="true">
          <div class="progress-fill" [style.transform]="'scaleX(' + scrollProgress() + ')'"></div>
        </div>

        <header class="reader-bar">
          <div class="bar-left">
            <button type="button" class="fn-icon-btn" (click)="close()" aria-label="Volver a la lista">
              <fn-icon name="back" [size]="20" />
            </button>
            <div class="mode-switch" role="tablist" aria-label="Modo de visualización del artículo">
              <button
                type="button"
                class="mode-btn"
                [class.active]="viewMode() === 'reader'"
                (click)="setViewMode('reader')"
              >
                Lector
              </button>
              <button
                type="button"
                class="mode-btn"
                [class.active]="viewMode() === 'fulltext'"
                (click)="setViewMode('fulltext')"
              >
                Completo
              </button>
              @if (hasRealUrl()) {
                <button
                  type="button"
                  class="mode-btn"
                  [class.active]="viewMode() === 'web'"
                  (click)="setViewMode('web')"
                >
                  Web interna
                </button>
              }
            </div>
          </div>

          <div class="bar-actions">
            <button
              type="button"
              class="fn-icon-btn"
              [class.active]="tts.speaking() && tts.activeArticleId() === art.id"
              [disabled]="!tts.supported"
              (click)="toggleSpeech()"
              aria-label="Escuchar artículo en voz alta"
              title="Escuchar en voz alta"
            >
              <fn-icon name="volume" [size]="18" />
            </button>
            <button
              type="button"
              class="fn-icon-btn"
              [class.active]="showTypography()"
              (click)="showTypography.set(!showTypography()); showNoteBox.set(false)"
              aria-label="Tipografía y apariencia"
              title="Personalizar lectura"
            >
              <fn-icon name="font" [size]="18" />
            </button>
            <button
              type="button"
              class="fn-icon-btn"
              [class.active]="showNoteBox()"
              (click)="openNoteDrawer()"
              aria-label="Guardar cita o nota"
              title="Guardar cita o nota"
            >
              <fn-icon name="notes" [size]="18" />
            </button>
            <button
              type="button"
              class="fn-icon-btn"
              [class.active]="art.queued"
              (click)="store.toggleQueue(art.id)"
              aria-label="Añadir o quitar de cola de lectura"
              title="Cola de lectura"
            >
              <fn-icon name="clock" [size]="18" />
            </button>
            <button
              type="button"
              class="fn-icon-btn"
              [class.active]="art.bookmarked"
              (click)="store.toggleBookmark(art.id)"
              aria-label="Guardar en favoritos"
              title="Favorito"
            >
              <fn-icon [name]="art.bookmarked ? 'bookmark-fill' : 'bookmark'" [size]="18" />
            </button>
            <button
              type="button"
              class="fn-icon-btn"
              (click)="shareArticle()"
              aria-label="Compartir artículo"
              title="Compartir"
            >
              <fn-icon name="share" [size]="18" />
            </button>
          </div>
        </header>

        @if (tts.speaking() && tts.activeArticleId() === art.id) {
          <div class="tts-bar">
            <span class="tts-label">Lectura en voz alta</span>
            <div class="tts-controls">
              <button type="button" class="fn-chip" (click)="cycleTtsRate()">
                <span class="tabular">{{ store.settings().ttsRate }}×</span>
              </button>
              <button type="button" class="fn-icon-btn" (click)="tts.togglePause()" aria-label="Pausar o continuar">
                <fn-icon [name]="tts.paused() ? 'volume' : 'pause'" [size]="18" />
              </button>
              <button type="button" class="fn-icon-btn" (click)="tts.stop()" aria-label="Detener lectura">
                <fn-icon name="stop" [size]="16" />
              </button>
            </div>
          </div>
        }

        @if (showTypography()) {
          <section class="panel-popover fn-card" aria-label="Ajustes de lectura">
            <div class="pop-row">
              <span class="pop-label">Superficie</span>
              <div class="pop-chips">
                @for (t of themes; track t.id) {
                  <button
                    type="button"
                    class="fn-chip"
                    [class.active]="store.settings().theme === t.id"
                    (click)="store.updateSettings({ theme: t.id })"
                  >
                    {{ t.label }}
                  </button>
                }
              </div>
            </div>
            <div class="pop-row">
              <span class="pop-label">Color de acento</span>
              <div class="pop-chips">
                @for (ac of accents; track ac.id) {
                  <button
                    type="button"
                    class="accent-dot-btn"
                    [class.active]="store.settings().accent === ac.id"
                    [style.--swatch]="ac.hex"
                    [attr.aria-label]="ac.label"
                    [title]="ac.label"
                    (click)="store.updateSettings({ accent: ac.id })"
                  ></button>
                }
              </div>
            </div>
            <div class="pop-row">
              <span class="pop-label">Tipografía</span>
              <div class="pop-chips">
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
            <div class="pop-row">
              <span class="pop-label">
                Tamaño <span class="tabular">{{ store.settings().readerFontSize }}px</span> · Ancho y alineación
              </span>
              <div class="pop-chips">
                <button type="button" class="fn-chip" (click)="adjustFontSize(-1)">A−</button>
                <button type="button" class="fn-chip" (click)="adjustFontSize(1)">A+</button>
                <button type="button" class="fn-chip" (click)="cycleLineHeight()">
                  Interlineado {{ store.settings().readerLineHeight }}
                </button>
                <button type="button" class="fn-chip" (click)="cycleWidth()">
                  Ancho: {{ widthLabel() }}
                </button>
                <button
                  type="button"
                  class="fn-chip"
                  [class.active]="store.settings().readerAlign === 'justify'"
                  (click)="toggleAlign()"
                >
                  {{ store.settings().readerAlign === 'justify' ? 'Justificado' : 'Izquierda' }}
                </button>
              </div>
            </div>
          </section>
        }

        @if (showNoteBox()) {
          <section class="panel-popover fn-card" aria-label="Añadir nota de lectura">
            <div class="fn-kicker">Cuaderno · Marginalia</div>
            <textarea
              class="fn-textarea"
              rows="2"
              placeholder="Cita destacada del artículo (opcional)..."
              [(ngModel)]="noteQuote"
            ></textarea>
            <textarea
              class="fn-textarea"
              rows="2"
              placeholder="Tu reflexión o comentario..."
              [(ngModel)]="noteComment"
            ></textarea>
            <div class="note-actions">
              <button type="button" class="fn-btn" (click)="showNoteBox.set(false)">Cerrar</button>
              <button
                type="button"
                atrButton
                appearance="filled"
                size="medium"
                data-note-save [disabled]="!noteQuote.trim() && !noteComment.trim()"
                (click)="saveNote()"
              >
                Guardar nota
              </button>
            </div>
          </section>
        }

        @if (viewMode() === 'web' && safeWebUrl(); as iframeUrl) {
          <div class="web-pane">
            <div class="web-bar">
              <span class="web-url" [title]="art.link">{{ art.link }}</span>
              <div class="web-bar-btns">
                <button type="button" class="fn-chip" (click)="setViewMode('fulltext')">
                  Modo texto completo
                </button>
                <a class="fn-chip" [href]="art.link" target="_blank" rel="noopener noreferrer">
                  Abrir externa ↗
                </a>
              </div>
            </div>
            <div class="web-notice">
              Vista web integrada. Si el sitio bloquea marcos embebidos (X-Frame-Options), usa <strong>Modo texto completo</strong> o <strong>Abrir externa</strong>.
            </div>
            <iframe
              class="web-frame"
              [src]="iframeUrl"
              [title]="art.title"
              sandbox="allow-scripts allow-forms allow-popups"
              referrerpolicy="no-referrer"
            ></iframe>
          </div>
        } @else {
          <div class="reader-scroll" (scroll)="onScroll($event)">
            <article
              class="reader-body"
              [class.font-serif]="store.settings().readerFont === 'serif'"
              [class.font-sans]="store.settings().readerFont === 'sans'"
              [class.font-humanist]="store.settings().readerFont === 'humanist'"
              [class.font-dyslexia]="store.settings().readerFont === 'dyslexia'"
              [class.font-mono]="store.settings().readerFont === 'mono'"
              [class.width-narrow]="store.settings().readerWidth === 'narrow'"
              [class.width-wide]="store.settings().readerWidth === 'wide'"
              [class.align-justify]="store.settings().readerAlign === 'justify'"
              [style.font-size.px]="store.settings().readerFontSize"
              [style.line-height]="store.settings().readerLineHeight"
            >
              <div class="art-meta-top">
                <span class="feed-pill" [style.border-color]="feedColor()">
                  <span class="feed-dot" [style.background]="feedColor()"></span>
                  {{ feedTitle() }}
                </span>
                <span class="tabular">{{ art.readingMinutes }} min de lectura</span>
              </div>

              <h1 class="art-title" [attr.data-article-id]="art.id">{{ art.title }}</h1>

              <div class="art-byline">
                @if (art.author) {
                  <span>{{ art.author }}</span> ·
                }
                <time>{{ formatDate(art.publishedAt) }}</time>
              </div>

              <div class="tag-row">
                @for (tag of art.userTags ?? []; track tag) {
                  <button type="button" class="tag-badge user" (click)="store.removeUserTag(art.id, tag)" title="Quitar etiqueta">
                    #{{ tag }} ×
                  </button>
                }
                @for (tag of art.autoTags; track tag) {
                  <span class="tag-badge auto">#{{ tag }}</span>
                }
                @for (cat of art.categories; track cat) {
                  <span class="tag-badge">{{ cat }}</span>
                }
                @if (!addingTag()) {
                  <button type="button" class="tag-badge add-tag" (click)="addingTag.set(true)">+ Etiqueta</button>
                } @else {
                  <span class="tag-input-wrap">
                    <input
                      type="text"
                      class="tag-input"
                      placeholder="Nombre..."
                      [(ngModel)]="newTagText"
                      (keyup.enter)="submitTag(art.id)"
                      (keyup.escape)="addingTag.set(false)"
                    />
                    <button type="button" class="tag-badge add-tag" (click)="submitTag(art.id)">OK</button>
                  </span>
                }
              </div>

              @if (summaryBullets().length > 0) {
                <section class="intel-card fn-card">
                  <button type="button" class="intel-head" (click)="showSummary.set(!showSummary())">
                    <span class="fn-kicker">Resumen rápido local · Sin nube</span>
                    <span class="intel-toggle">{{ showSummary() ? 'Ocultar' : 'Ver puntos clave' }}</span>
                  </button>
                  @if (showSummary()) {
                    <ul class="intel-list">
                      @for (b of summaryBullets(); track b) {
                        <li>{{ b }}</li>
                      }
                    </ul>
                  }
                </section>
              }

              @if (art.editHistory?.length) {
                <section class="intel-card fn-card">
                  <div class="fn-kicker">Historial de ediciones ({{ art.editHistory!.length }} revisiones previas)</div>
                  @for (rev of art.editHistory!; track rev.savedAt) {
                    <div class="rev-item">
                      <strong>{{ rev.title }}</strong>
                      <span class="rev-date">{{ rev.savedAt.slice(0, 16).replace('T', ' ') }}</span>
                    </div>
                  }
                </section>
              }

              @if (art.enclosure?.type?.startsWith('audio/')) {
                <div class="enclosure-card fn-card">
                  <div class="enclosure-head">
                    <fn-icon name="headphones" [size]="18" />
                    <span>Audio adjunto (Podcast)</span>
                  </div>
                  <audio controls [src]="art.enclosure!.url" class="enclosure-audio"></audio>
                </div>
              }

              @if (art.imageUrl && store.settings().showImages) {
                <img class="hero-img" [src]="art.imageUrl" [alt]="art.title" loading="lazy" />
              }

              <div class="fn-prose" [innerHTML]="renderedHtml()"></div>

              <footer class="reader-footer">
                <div class="footer-btns">
                  <button type="button" class="fn-btn" (click)="setViewMode('fulltext')">
                    <fn-icon name="file-text" [size]="16" />
                    Texto completo
                  </button>
                  @if (hasRealUrl()) {
                    <button type="button" class="fn-btn" (click)="setViewMode('web')">
                      <fn-icon name="external" [size]="16" />
                      Web interna
                    </button>
                  }
                  <button
                    type="button"
                    class="fn-btn"
                    (click)="store.setArticleRead(art.id, !art.read)"
                  >
                    <fn-icon [name]="art.read ? 'eye-off' : 'eye'" [size]="16" />
                    {{ art.read ? 'Marcar no leído' : 'Marcar leído' }}
                  </button>
                  <button
                    type="button"
                    class="fn-btn"
                    (click)="store.copyArticleMarkdown(art)"
                  >
                    <fn-icon name="notes" [size]="16" />
                    Copiar Markdown
                  </button>
                  @if (hasRealUrl()) {
                    <a class="fn-btn" [href]="translateUrl()" target="_blank" rel="noopener noreferrer">
                      Traducir ↗
                    </a>
                    <a class="fn-btn" [href]="art.link" target="_blank" rel="noopener noreferrer">
                      <fn-icon name="external" [size]="16" />
                      Navegador externo
                    </a>
                  }
                </div>

                <div class="prev-next-row">
                  <button
                    type="button"
                    class="fn-btn"
                    [disabled]="!prevArticleId()"
                    (click)="navigateRelative(-1)"
                  >
                    ← Anterior
                  </button>
                  <button
                    type="button"
                    class="fn-btn primary"
                    [disabled]="!nextArticleId()"
                    (click)="navigateRelative(1)"
                  >
                    Siguiente →
                  </button>
                </div>

                @if (articleNotes().length) {
                  <div class="article-notes">
                    <div class="fn-kicker">Tus notas en este artículo ({{ articleNotes().length }})</div>
                    @for (n of articleNotes(); track n.id) {
                      <div class="mini-note fn-card">
                        @if (n.quote) {
                          <blockquote>“{{ n.quote }}”</blockquote>
                        }
                        @if (n.comment) {
                          <p>{{ n.comment }}</p>
                        }
                      </div>
                    }
                  </div>
                }
              </footer>
            </article>
          </div>
        }
      </div>
    }
  `,
  styles: [
    `
      .reader-shell {
        display: flex;
        flex-direction: column;
        height: 100%;
        min-height: 0;
        background: var(--fn-bg);
      }
      .progress-track {
        height: 3px;
        background: var(--fn-border);
        width: 100%;
        flex-shrink: 0;
      }
      .progress-fill {
        height: 100%;
        background: var(--fn-primary);
        transform-origin: left center;
        transition: transform 90ms linear;
      }
      .reader-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 6px 10px;
        border-bottom: 1px solid var(--fn-border);
        background: var(--fn-surface);
        flex-shrink: 0;
        flex-wrap: wrap;
      }
      .bar-left,
      .bar-actions {
        display: flex;
        align-items: center;
        gap: 3px;
      }
      @media (pointer: coarse) { .bar-actions { flex-wrap: wrap; } .mode-btn { min-height:48px; } }
      .mode-switch {
        display: inline-flex;
        border: 1px solid var(--fn-border);
        border-radius: 9px;
        overflow: hidden;
        background: var(--fn-surface-2);
      }
      .mode-btn {
        border: none;
        background: transparent;
        padding: 5px 9px;
        font-size: 0.76rem;
        font-weight: 700;
        color: var(--fn-ink-muted);
      }
      .mode-btn.active {
        background: var(--fn-surface);
        color: var(--fn-primary);
      }
      .tts-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 6px 14px;
        background: var(--fn-primary-soft);
        border-bottom: 1px solid var(--fn-border);
        font-size: 0.85rem;
        font-weight: 600;
        color: var(--fn-primary);
      }
      .tts-controls {
        display: flex;
        align-items: center;
        gap: 4px;
      }
      .panel-popover {
        margin: 10px 14px 0;
        padding: 14px;
        display: flex;
        flex-direction: column;
        gap: 10px;
        flex-shrink: 0;
      }
      .pop-row {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .pop-label {
        font-size: 0.78rem;
        font-weight: 700;
        color: var(--fn-ink-muted);
      }
      .pop-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        align-items: center;
      }
      .accent-dot-btn {
        width: 28px;
        height: 28px;
        border-radius: 50%;
        border: 2px solid transparent;
        background: var(--swatch);
        box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.35);
      }
      .accent-dot-btn.active {
        border-color: var(--fn-ink);
        transform: scale(1.12);
      }
      .note-actions {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
      }
      .web-pane {
        flex: 1;
        min-height: 0;
        display: flex;
        flex-direction: column;
      }
      .web-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 6px 12px;
        background: var(--fn-surface-2);
        border-bottom: 1px solid var(--fn-border);
        flex-wrap: wrap;
      }
      .web-url {
        font-size: 0.76rem;
        color: var(--fn-ink-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        max-width: 52ch;
      }
      .web-bar-btns {
        display: flex;
        gap: 6px;
      }
      .web-notice {
        padding: 6px 12px;
        font-size: 0.75rem;
        color: var(--fn-ink-muted);
        background: var(--fn-surface);
        border-bottom: 1px solid var(--fn-border);
      }
      .web-frame {
        flex: 1;
        width: 100%;
        border: none;
        background: #ffffff;
      }
      .reader-scroll {
        flex: 1;
        overflow-y: auto;
        padding: 20px 18px calc(48px + env(safe-area-inset-bottom, 0px));
      }
      .reader-body {
        max-width: 68ch;
        margin: 0 auto;
      }
      .reader-body.width-narrow {
        max-width: 54ch;
      }
      .reader-body.width-wide {
        max-width: 84ch;
      }
      .reader-body.align-justify .fn-prose p {
        text-align: justify;
        hyphens: auto;
      }
      .reader-body.font-serif {
        font-family: Georgia, 'Cambria', 'Times New Roman', serif;
      }
      .reader-body.font-sans {
        font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      }
      .reader-body.font-humanist {
        font-family: 'Trebuchet MS', 'Gill Sans', Optima, sans-serif;
      }
      .reader-body.font-dyslexia {
        font-family: Verdana, Tahoma, sans-serif;
        letter-spacing: 0.04em;
        word-spacing: 0.14em;
      }
      .reader-body.font-mono {
        font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
      }
      .art-meta-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
        font-family: system-ui, sans-serif;
        font-size: 0.8rem;
        color: var(--fn-ink-muted);
        margin-bottom: 12px;
      }
      .feed-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 3px 10px;
        border-radius: 999px;
        border: 1px solid var(--fn-border);
        font-weight: 600;
        color: var(--fn-ink);
      }
      .feed-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
      }
      .art-title {
        margin: 0 0 10px;
        font-size: 1.55em;
        line-height: 1.22;
        letter-spacing: -0.015em;
      }
      .art-byline {
        font-family: system-ui, sans-serif;
        font-size: 0.84rem;
        color: var(--fn-ink-muted);
        margin-bottom: 14px;
      }
      .tag-row {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-bottom: 18px;
        font-family: system-ui, sans-serif;
        align-items: center;
      }
      .tag-badge {
        font-size: 0.76rem;
        font-weight: 600;
        padding: 3px 9px;
        border-radius: 999px;
        border: none;
        background: var(--fn-surface-2);
        color: var(--fn-ink-muted);
      }
      .tag-badge.auto {
        background: var(--fn-accent-soft);
        color: var(--fn-accent);
      }
      .tag-badge.user {
        background: var(--fn-primary-soft);
        color: var(--fn-primary);
      }
      .tag-badge.add-tag {
        border: 1px dashed var(--fn-border);
        background: transparent;
        color: var(--fn-ink);
      }
      .tag-input-wrap {
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }
      .tag-input {
        width: 110px;
        padding: 3px 8px;
        border-radius: 999px;
        border: 1px solid var(--fn-primary);
        background: var(--fn-surface);
        font-size: 0.78rem;
      }
      .hero-img {
        width: 100%;
        max-height: 360px;
        object-fit: cover;
        border-radius: 12px;
        margin-bottom: 18px;
      }
      .enclosure-card {
        padding: 12px 14px;
        margin-bottom: 18px;
        font-family: system-ui, sans-serif;
      }
      .enclosure-head {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 0.84rem;
        font-weight: 700;
        margin-bottom: 8px;
      }
      .enclosure-audio {
        width: 100%;
      }
      .reader-footer {
        margin-top: 28px;
        padding-top: 18px;
        border-top: 1px solid var(--fn-border);
        font-family: system-ui, sans-serif;
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .footer-btns {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .prev-next-row {
        display: flex;
        justify-content: space-between;
        gap: 10px;
        padding-top: 10px;
        border-top: 1px solid var(--fn-border);
      }
      .article-notes {
        margin-top: 6px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .mini-note {
        padding: 12px 14px;
        font-size: 0.9rem;
      }
      .mini-note blockquote {
        margin: 0 0 6px;
        font-style: italic;
        color: var(--fn-ink-muted);
      }
      .mini-note p {
        margin: 0;
      }
      .intel-card {
        padding: 11px 14px;
        margin-bottom: 16px;
        font-family: system-ui, sans-serif;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .intel-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        border: none;
        background: transparent;
        padding: 0;
        width: 100%;
      }
      .intel-toggle {
        font-size: 0.78rem;
        font-weight: 700;
        color: var(--fn-primary);
      }
      .intel-list {
        margin: 0;
        padding-left: 1.2em;
        font-size: 0.88rem;
        line-height: 1.5;
      }
      .intel-list li {
        margin-bottom: 6px;
      }
      .rev-item {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        font-size: 0.82rem;
        color: var(--fn-ink-muted);
      }
      .rev-date {
        font-size: 0.74rem;
        white-space: nowrap;
      }
    `
  ]
})
export class ReaderComponent {
  readonly store = inject(FuentraStore);
  readonly tts = inject(TtsService);
  private readonly files = inject(FilesService);
  private readonly sanitizer = inject(DomSanitizer);

  readonly article = this.store.activeArticle;
  readonly viewMode = signal<OpenMode>('reader');
  readonly showTypography = signal(false);
  readonly showNoteBox = signal(false);
  readonly showSummary = signal(false);
  readonly addingTag = signal(false);
  readonly scrollProgress = signal(0);

  noteQuote = '';
  noteComment = '';
  newTagText = '';

  readonly themes: { id: ThemeMode; label: string }[] = [
    { id: 'light', label: 'Claro' },
    { id: 'sepia', label: 'Sepia' },
    { id: 'dark', label: 'Oscuro' },
    { id: 'oled', label: 'OLED' }
  ];

  readonly accents: { id: AccentPalette; label: string; hex: string }[] = [
    { id: 'vermilion', label: 'Bermellón', hex: '#b83a24' },
    { id: 'cobalt', label: 'Cobalto', hex: '#1d4ed8' },
    { id: 'emerald', label: 'Esmeralda', hex: '#047857' },
    { id: 'amber', label: 'Ámbar', hex: '#b45309' },
    { id: 'plum', label: 'Ciruela', hex: '#7e22ce' },
    { id: 'slate', label: 'Grafito', hex: '#334155' }
  ];

  readonly fonts: { id: ReaderFont; label: string }[] = [
    { id: 'serif', label: 'Editorial Serif' },
    { id: 'sans', label: 'Sans' },
    { id: 'humanist', label: 'Humanista' },
    { id: 'dyslexia', label: 'Lectura clara' },
    { id: 'mono', label: 'Mono' }
  ];

  readonly hasRealUrl = computed(() => {
    const link = this.article()?.link ?? '';
    try { const u=new URL(link); return ['http:','https:'].includes(u.protocol)&&u.hostname!=='fuentra.local'&&u.origin!==location.origin&&!u.username&&!u.password; }catch {return false;}
  });

  readonly safeWebUrl = computed<SafeResourceUrl | null>(() => {
    if (!this.hasRealUrl()) return null;
    const link = this.article()?.link ?? '';
    return this.sanitizer.bypassSecurityTrustResourceUrl(link);
  });

  readonly renderedHtml = computed(() => {
    const art = this.article();
    if (!art) return '';
    const base = this.viewMode() === 'fulltext' ? art.fullTextHtml || art.contentHtml : art.contentHtml;
    const html=this.store.settings().showImages?base:base.replace(/<picture\b[\s\S]*?<\/picture>/gi,"").replace(/<(?:img|source)\b[^>]*>/gi,"").replace(/\sposter\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,"");
    return highlightKeywordsInHtml(html, this.store.settings().highlightKeywords);
  });

  readonly summaryBullets = computed(() => {
    const art = this.article();
    if (!art) return [];
    return summarizeArticleLocally(art.title, art.fullTextHtml || art.contentHtml, 3);
  });

  translateUrl(): string {
    const link = this.article()?.link ?? '';
    return `https://translate.google.com/translate?sl=auto&tl=es&u=${encodeURIComponent(link)}`;
  }

  readonly feedTitle = computed(() => {
    const art = this.article();
    if (!art) return '';
    const f = this.store.feedMap().get(art.feedId);
    return f?.customTitle || f?.title || 'Fuente';
  });

  readonly feedColor = computed(() => {
    const art = this.article();
    if (!art) return 'var(--fn-primary)';
    return this.store.feedMap().get(art.feedId)?.color || 'var(--fn-primary)';
  });

  readonly articleNotes = computed(() => {
    const art = this.article();
    if (!art) return [];
    return this.store.notes().filter((n) => n.articleId === art.id);
  });

  private readonly currentIndex = computed(() => {
    const id = this.article()?.id;
    if (!id) return -1;
    return this.store.filteredArticles().findIndex((a) => a.id === id);
  });

  readonly prevArticleId = computed(() => {
    const idx = this.currentIndex();
    return idx > 0 ? this.store.filteredArticles()[idx - 1]?.id ?? null : null;
  });

  readonly nextArticleId = computed(() => {
    const idx = this.currentIndex();
    const list = this.store.filteredArticles();
    return idx >= 0 && idx < list.length - 1 ? list[idx + 1]?.id ?? null : null;
  });

  constructor() {
    effect(() => {
      const art = this.article();
      if (!art) return;
      this.scrollProgress.set(0);
      const feed = this.store.feedMap().get(art.feedId);
      const preferred: OpenMode =
        feed?.defaultOpenMode ?? (feed?.autoFullText ? 'fulltext' : this.store.settings().defaultOpenMode);
      const hasExternal = /^https?:\/\//i.test(art.link) && !art.link.includes('fuentra.local');
      this.viewMode.set(preferred === 'web' && !hasExternal ? 'reader' : preferred);
    });
  }

  setViewMode(mode: OpenMode): void {
    this.viewMode.set(mode);
    const art = this.article();
    if (mode === 'fulltext' && art && !art.fullTextHtml && this.hasRealUrl()) {
      void this.store.fetchFullArticle(art.id);
    }
  }

  navigateRelative(delta: -1 | 1): void {
    const targetId = delta < 0 ? this.prevArticleId() : this.nextArticleId();
    if (targetId) {
      this.tts.stop();
      void this.store.openArticle(targetId);
    }
  }

  close(): void {
    this.tts.stop();
    this.store.closeArticle();
  }

  onScroll(event: Event): void {
    const el = event.target as HTMLElement;
    const max = el.scrollHeight - el.clientHeight;
    this.scrollProgress.set(max > 0 ? Math.min(1, Math.max(0, el.scrollTop / max)) : 1);
  }

  toggleSpeech(): void {
    const art = this.article();
    if (!art) return;
    if (this.tts.speaking() && this.tts.activeArticleId() === art.id) {
      this.tts.stop();
    } else {
      this.tts.speak(art.id, art.title, art.fullTextHtml || art.contentHtml, this.store.settings().ttsRate);
    }
  }

  async cycleTtsRate(): Promise<void> {
    const rates = [0.85, 1.0, 1.25, 1.5, 1.75, 2.0];
    const cur = this.store.settings().ttsRate;
    const idx = rates.findIndex((r) => Math.abs(r - cur) < 0.05);
    const next = rates[(idx + 1) % rates.length];
    await this.store.updateSettings({ ttsRate: next });
    const art = this.article();
    if (art && this.tts.speaking()) {
      this.tts.speak(art.id, art.title, art.fullTextHtml || art.contentHtml, next);
    }
  }

  async adjustFontSize(delta: number): Promise<void> {
    const next = Math.min(26, Math.max(14, this.store.settings().readerFontSize + delta));
    await this.store.updateSettings({ readerFontSize: next });
  }

  async cycleLineHeight(): Promise<void> {
    const opts = [1.45, 1.65, 1.85, 2.05];
    const idx = opts.findIndex((v) => Math.abs(v - this.store.settings().readerLineHeight) < 0.08);
    await this.store.updateSettings({ readerLineHeight: opts[(idx + 1) % opts.length] });
  }

  async cycleWidth(): Promise<void> {
    const opts: ('narrow' | 'normal' | 'wide')[] = ['narrow', 'normal', 'wide'];
    const idx = opts.indexOf(this.store.settings().readerWidth);
    await this.store.updateSettings({ readerWidth: opts[(idx + 1) % opts.length] });
  }

  widthLabel(): string {
    const w = this.store.settings().readerWidth;
    return w === 'narrow' ? 'Estrecho' : w === 'wide' ? 'Amplio' : 'Normal';
  }

  async toggleAlign(): Promise<void> {
    const next = this.store.settings().readerAlign === 'justify' ? 'left' : 'justify';
    await this.store.updateSettings({ readerAlign: next });
  }

  async submitTag(articleId: string): Promise<void> {
    if (this.newTagText.trim()) {
      await this.store.addUserTag(articleId, this.newTagText);
    }
    this.newTagText = '';
    this.addingTag.set(false);
  }

  openNoteDrawer(): void {
    this.showTypography.set(false);
    const sel = typeof window !== 'undefined' ? window.getSelection()?.toString().trim() ?? '' : '';
    if (sel && !this.noteQuote) {
      this.noteQuote = sel.slice(0, 500);
    }
    this.showNoteBox.set(!this.showNoteBox());
  }

  async saveNote(): Promise<void> {
    const art = this.article();
    if (!art || (!this.noteQuote.trim() && !this.noteComment.trim())) return;
    await this.store.addNote(art, this.noteQuote, this.noteComment);
    this.noteQuote = '';
    this.noteComment = '';
    this.showNoteBox.set(false);
  }

  async shareArticle(): Promise<void> {
    const art = this.article();
    if (!art) return;
    try {
      await this.files.shareLink(art.title, art.link || 'https://store.osmanjimenez.dev/apps/fuentra/');
      this.store.notify('Enlace listo para compartir.');
    } catch {
      this.store.notify('No se pudo abrir el menú de compartir.');
    }
  }

  formatDate(iso: string): string {
    try {
      return new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
    } catch {
      return iso.slice(0, 10);
    }
  }
}
