import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AtralumeButton } from '@osmanjimenez/atralume/button';
import { FuentraStore } from '../../core/store';
import type { Article, SmartView, TimeRangeFilter, ViewDensity } from '../../domain/models';
import { buildCoverDataUri } from '../../domain/starter-feeds';
import { FnIconComponent } from '../../shared/icon';

@Component({
  selector: 'fn-feed-list',
  standalone: true,
  imports: [FormsModule, AtralumeButton, FnIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="feed-page">
      <header class="feed-header">
        <div class="title-block">
          <div class="fn-kicker">{{ headerKicker() }}</div>
          <h1>{{ headerTitle() }}</h1>
        </div>
        <div class="header-actions">
          <button
            type="button"
            class="fn-icon-btn"
            [class.spinning]="store.syncing()"
            (click)="store.syncAllEnabled()"
            aria-label="Sincronizar fuentes"
            title="Sincronizar fuentes remotas"
          >
            <fn-icon name="refresh" [size]="18" />
          </button>
          <button
            type="button"
            class="fn-icon-btn"
            (click)="store.markAllVisibleRead()"
            aria-label="Marcar visibles como leídos"
            title="Marcar visibles como leídos"
          >
            <fn-icon name="check-all" [size]="18" />
          </button>
          <button
            type="button"
            class="fn-icon-btn"
            [class.active]="showClipper()"
            (click)="showClipper.set(!showClipper())"
            aria-label="Guardar enlace web para leer después"
            title="Recortar página web (Leer después)"
          >
            <fn-icon name="plus" [size]="18" />
          </button>
          <button
            type="button"
            atrButton
            appearance="filled"
            size="small"
            (click)="openAddSource()"
          >
            + Fuente
          </button>
        </div>
      </header>

      @if (showClipper()) {
        <section class="clipper-box fn-card">
          <div class="fn-kicker">Recortador Web · Guardar para leer después</div>
          <div class="clipper-row">
            <input
              type="url"
              class="fn-input"
              placeholder="Pega cualquier URL de artículo (https://...)"
              [(ngModel)]="clipUrl"
              (keyup.enter)="submitClip()"
            />
            <button
              type="button"
              atrButton
              appearance="filled"
              size="small"
              [disabled]="clipping() || !clipUrl.trim()"
              (click)="submitClip()"
            >
              {{ clipping() ? 'Guardando...' : 'Guardar' }}
            </button>
          </div>
        </section>
      }

      <div class="search-density-row">
        <label class="search-box">
          <fn-icon name="search" [size]="16" />
          <input
            type="search"
            class="search-input"
            data-search-input
            placeholder="Buscar · operadores: &quot;frase&quot; -excluir tag: author: max:3"
            [ngModel]="store.searchQuery()"
            (ngModelChange)="store.searchQuery.set($event)"
          />
        </label>
        @if (store.searchQuery().trim()) {
          <button
            type="button"
            class="fn-chip active"
            (click)="store.saveCurrentSearch()"
            title="Guardar esta búsqueda como carpeta inteligente"
          >
            + Guardar búsqueda
          </button>
        }
        <button
          type="button"
          class="fn-chip"
          (click)="toggleSortOrder()"
          title="Cambiar orden cronológico"
        >
          {{ store.settings().sortOrder === 'newest' ? 'Recientes ↓' : 'Antiguos ↑' }}
        </button>
        <div class="density-group" role="group" aria-label="Densidad de lectura">
          @for (d of densities; track d.id) {
            <button
              type="button"
              class="density-btn"
              [class.active]="store.settings().density === d.id"
              (click)="store.updateSettings({ density: d.id })"
            >
              {{ d.label }}
            </button>
          }
        </div>
      </div>

      @if (store.trendingTopics().length > 0 && !store.searchQuery().trim()) {
        <div class="briefing-strip">
          <span class="briefing-label">Temas hoy:</span>
          <button type="button" class="topic-pill" (click)="store.searchQuery.set('max:3 is:unread')">
            ⚡ Lectura rápida (≤3m)
          </button>
          @for (topic of store.trendingTopics(); track topic.term) {
            <button type="button" class="topic-pill" (click)="store.searchQuery.set(topic.term)">
              {{ topic.term }}
            </button>
          }
          @if (store.duplicateHiddenCount() > 0) {
            <span class="dup-note tabular">{{ store.duplicateHiddenCount() }} duplicados ocultos</span>
          }
        </div>
      }

      @if (store.savedSearches().length > 0) {
        <div class="chips-strip" aria-label="Búsquedas guardadas">
          @for (s of store.savedSearches(); track s.id) {
            <button
              type="button"
              class="fn-chip"
              [class.active]="store.activeSavedSearchId() === s.id"
              (click)="store.applySavedSearch(s)"
            >
              <fn-icon name="sparkle" [size]="13" />
              <span>{{ s.name }}</span>
            </button>
          }
        </div>
      }

      <div class="chips-strip" role="tablist" aria-label="Vistas rápidas">
        @for (v of smartViews; track v.id) {
          <button
            type="button"
            class="fn-chip" [attr.data-view]="v.id"
            [class.active]="!store.selectedFolder() && !store.selectedFeedId() && !store.selectedTag() && store.smartView() === v.id"
            (click)="store.selectSmartView(v.id)"
          >
            <span>{{ v.label }}</span>
            <span class="chip-count tabular">{{ viewCount(v.id) }}</span>
          </button>
        }
        <span class="chip-sep" aria-hidden="true"></span>
        @for (tr of timeRanges; track tr.id) {
          <button
            type="button"
            class="fn-chip"
            [class.active]="store.timeRange() === tr.id"
            (click)="store.timeRange.set(tr.id)"
          >
            {{ tr.label }}
          </button>
        }
        @if (store.counts().muted > 0) {
          <button
            type="button"
            class="fn-chip"
            [class.active]="store.showMuted()"
            (click)="store.showMuted.set(!store.showMuted())"
          >
            Silenciados ({{ store.counts().muted }})
          </button>
        }
      </div>

      @if (store.smartView() === 'queue' && !store.selectedFolder() && !store.selectedFeedId() && store.counts().queue > 0) {
        <div class="queue-banner fn-card">
          <fn-icon name="clock" [size]="18" />
          <span>
            Cola de lectura: <strong class="tabular">{{ store.counts().queue }}</strong> artículos ·
            <strong class="tabular">{{ store.counts().queueMinutes }} min</strong> estimados
          </span>
        </div>
      }

      @if (store.filteredArticles().length === 0) {
        <section class="empty-state fn-card">
          <fn-icon name="rss" [size]="30" />
          <h2>Sin artículos en esta vista</h2>
          <p>
            @if (store.searchQuery()) {
              No hay coincidencias para “{{ store.searchQuery() }}”. Prueba otro término o limpia el filtro.
            } @else {
              Todo al día. Puedes revisar tus fuentes guardadas, añadir un feed RSS/Atom o cambiar de vista.
            }
          </p>
          <div class="empty-actions">
            @if (store.searchQuery()) {
              <button type="button" class="fn-btn" (click)="store.searchQuery.set('')">Limpiar búsqueda</button>
            }
            <button type="button" class="fn-btn" (click)="store.selectSmartView('all')">Ver todos</button>
            <button type="button" atrButton appearance="filled" size="medium" (click)="openAddSource()">
              Añadir fuente RSS
            </button>
          </div>
        </section>
      } @else {
        <div
          class="articles-list"
          [class.mode-hero]="store.settings().density === 'hero'"
          [class.mode-magazine]="store.settings().density === 'magazine'"
          [class.mode-grid]="store.settings().density === 'grid'"
          [class.mode-editorial]="store.settings().density === 'editorial'"
          [class.mode-compact]="store.settings().density === 'compact'"
        >
          @for (art of store.filteredArticles(); track art.id; let idx = $index) {
            <article
              class="art-card fn-card" [attr.data-article-id]="art.id"
              [class.is-hero-lead]="store.settings().density === 'hero' && idx === 0"
              [class.is-read]="art.read"
              [class.is-active]="store.activeArticleId() === art.id"
              [class.is-priority]="art.priority"
            >
              <button type="button" class="art-open" (click)="store.openArticle(art.id)">
                @if (shouldShowCover(idx)) {
                  <div class="cover-wrap">
                    <img
                      class="card-thumb"
                      [src]="coverFor(art, idx)"
                      [alt]="art.title"
                      loading="lazy"
                      (error)="onCoverError(art.id)"
                    />
                    @if (store.settings().density === 'hero' && idx === 0) {
                      <span class="hero-badge">Destacado</span>
                    }
                  </div>
                }
                <div class="art-content-col">
                  <div class="art-top-row">
                    <span class="source-name">
                      <span class="dot" [style.background]="feedColor(art.feedId)"></span>
                      {{ feedName(art.feedId) }}
                    </span>
                    <span class="art-meta-right tabular">
                      @if (art.priority) {
                        <span class="priority-pill">Prioritario</span>
                      }
                      @if (art.muted) {
                        <span class="muted-pill">Silenciado</span>
                      }
                      @if (store.settings().showReadingTime) {
                        <span>{{ art.readingMinutes }}m</span>
                        <span>·</span>
                      }
                      <span>{{ relativeDate(art.publishedAt) }}</span>
                    </span>
                  </div>

                  <h2 class="card-title">{{ art.title }}</h2>

                  @if (store.settings().density !== 'compact' && store.settings().showExcerpts) {
                    <p class="card-summary">{{ art.summary }}</p>
                  }

                  @if (store.settings().showTagsInList && ((art.userTags?.length ?? 0) + art.autoTags.length > 0) && store.settings().density !== 'compact') {
                    <div class="auto-tags">
                      @for (t of art.userTags ?? []; track t) {
                        <span class="auto-tag user">#{{ t }}</span>
                      }
                      @for (t of art.autoTags; track t) {
                        <span class="auto-tag">#{{ t }}</span>
                      }
                    </div>
                  }
                </div>
              </button>

              <div class="card-actions">
                <button
                  type="button"
                  class="mini-action"
                  [class.active]="!art.read"
                  (click)="store.setArticleRead(art.id, !art.read)"
                  [attr.aria-label]="art.read ? 'Marcar como no leído' : 'Marcar como leído'"
                  [title]="art.read ? 'Marcar no leído' : 'Marcar leído'"
                >
                  <fn-icon [name]="art.read ? 'eye-off' : 'eye'" [size]="15" />
                </button>
                <button
                  type="button"
                  class="mini-action"
                  [class.active]="art.queued"
                  (click)="store.toggleQueue(art.id)"
                  aria-label="Cola de lectura"
                  title="Leer después"
                >
                  <fn-icon name="clock" [size]="15" />
                </button>
                <button
                  type="button"
                  class="mini-action"
                  [class.active]="art.bookmarked"
                  (click)="store.toggleBookmark(art.id)"
                  aria-label="Guardar favorito"
                  title="Favorito"
                >
                  <fn-icon [name]="art.bookmarked ? 'bookmark-fill' : 'bookmark'" [size]="15" />
                </button>
                <button
                  type="button"
                  class="mini-action"
                  (click)="toggleBulkMenu(art.id)"
                  aria-label="Más acciones de lectura"
                  title="Marcar arriba / abajo"
                >
                  <fn-icon name="check-all" [size]="15" />
                </button>
              </div>

              @if (bulkMenuId() === art.id) {
                <div class="bulk-bar">
                  <button
                    type="button"
                    class="fn-chip"
                    (click)="store.markRelativeRead(art.id, 'above'); bulkMenuId.set(null)"
                  >
                    Marcar anteriores leídos
                  </button>
                  <button
                    type="button"
                    class="fn-chip"
                    (click)="store.markRelativeRead(art.id, 'below'); bulkMenuId.set(null)"
                  >
                    Marcar posteriores leídos
                  </button>
                </div>
              }
            </article>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      .feed-page {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 14px 16px calc(24px + env(safe-area-inset-bottom, 0px));
        width: 100%;
        max-width: 1320px;
        margin: 0 auto;
      }
      @media (min-width: 900px) {
        .feed-page {
          padding: 20px 28px 36px;
        }
      }
      .feed-header {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
      }
      .title-block h1 {
        margin: 2px 0 0;
        font-size: 1.45rem;
        line-height: 1.15;
        font-family: Georgia, 'Times New Roman', serif;
      }
      .header-actions {
        display: flex;
        align-items: center;
        gap: 4px;
      }
      .spinning {
        animation: spin 0.9s linear infinite;
      }
      @keyframes spin {
        to {
          transform: rotate(360deg);
        }
      }
      .search-density-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
      }
      .search-box {
        flex: 1 1 200px;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 0 12px;
        min-height: 40px;
        border-radius: 10px;
        border: 1px solid var(--fn-border);
        background: var(--fn-surface);
        color: var(--fn-ink-muted);
      }
      .search-input {
        border: none;
        background: transparent;
        width: 100%;
        outline: none;
        font-size: 0.9rem;
        color: var(--fn-ink);
      }
      .density-group {
        display: inline-flex;
        border: 1px solid var(--fn-border);
        border-radius: 10px;
        overflow-x: auto;
        max-width: 100%;
        scrollbar-width: none;
        background: var(--fn-surface);
      }
      .density-group::-webkit-scrollbar {
        display: none;
      }
      .density-btn {
        border: none;
        background: transparent;
        padding: 8px 10px;
        font-size: 0.78rem;
        font-weight: 600;
        color: var(--fn-ink-muted);
      }
      .density-btn.active {
        background: var(--fn-primary-soft);
        color: var(--fn-primary);
      }
      .chips-strip {
        display: flex;
        gap: 7px;
        overflow-x: auto;
        padding-bottom: 2px;
        scrollbar-width: none;
      }
      .chips-strip::-webkit-scrollbar {
        display: none;
      }
      .chip-count {
        font-size: 0.76rem;
        opacity: 0.85;
      }
      .queue-banner {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 14px;
        font-size: 0.88rem;
        background: var(--fn-accent-soft);
        border-color: var(--fn-accent);
        color: var(--fn-ink);
      }
      .articles-list {
        display: grid;
        grid-template-columns: 1fr;
        gap: 12px;
      }
      .articles-list.mode-hero {
        grid-template-columns: repeat(auto-fill, minmax(270px, 1fr));
      }
      .articles-list.mode-hero .is-hero-lead {
        grid-column: 1 / -1;
      }
      .articles-list.mode-hero .is-hero-lead .card-thumb {
        height: 210px;
      }
      .articles-list.mode-hero .is-hero-lead .card-title {
        font-size: 1.32rem;
      }
      .articles-list.mode-magazine {
        grid-template-columns: 1fr;
      }
      .articles-list.mode-magazine .art-open {
        flex-direction: row;
        align-items: flex-start;
        gap: 12px;
      }
      .articles-list.mode-magazine .cover-wrap {
        width: 112px;
        flex-shrink: 0;
      }
      .articles-list.mode-magazine .card-thumb {
        height: 84px;
        margin-bottom: 0;
      }
      .articles-list.mode-editorial .art-open {
        flex-direction: row-reverse;
        align-items: flex-start;
        gap: 12px;
      }
      .articles-list.mode-editorial .cover-wrap {
        width: 96px;
        flex-shrink: 0;
      }
      .articles-list.mode-editorial .card-thumb {
        height: 72px;
        margin-bottom: 0;
      }
      .articles-list.mode-grid {
        grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
      }
      .art-content-col {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .cover-wrap {
        position: relative;
        width: 100%;
        overflow: hidden;
        border-radius: 10px;
      }
      .hero-badge {
        position: absolute;
        right: 12px;
        top: 12px;
        padding: 3px 9px;
        border-radius: 999px;
        background: var(--fn-primary);
        color: var(--fn-on-primary);
        font-size: 0.72rem;
        font-weight: 700;
        letter-spacing: 0.04em;
      }
      .clipper-box {
        padding: 12px 14px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .clipper-row {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
      }
      .clipper-row .fn-input {
        flex: 1 1 200px;
      }
      .chip-sep {
        width: 1px;
        height: 22px;
        align-self: center;
        background: var(--fn-border);
        flex-shrink: 0;
      }
      .auto-tag.user {
        background: var(--fn-primary-soft);
        color: var(--fn-primary);
      }
      .articles-list.mode-compact {
        gap: 6px;
      }
      .art-card {
        display: flex;
        flex-direction: column;
        height: 100%;
        overflow: hidden;
        transition: border-color 140ms ease, transform 120ms ease;
      }
      .art-card.is-priority {
        border-left: 3px solid var(--fn-primary);
      }
      .art-card.is-active {
        border-color: var(--fn-primary);
      }
      .art-card.is-read .card-title {
        color: var(--fn-ink-muted);
        font-weight: 500;
      }
      .art-open {
        text-align: left;
        border: none;
        background: transparent;
        padding: 13px 14px 8px;
        display: flex;
        flex-direction: column;
        gap: 6px;
        width: 100%;
        flex: 1;
      }
      .mode-compact .art-open {
        padding: 10px 12px 6px;
      }
      .card-thumb {
        width: 100%;
        height: 148px;
        object-fit: cover;
        border-radius: 9px;
        margin-bottom: 4px;
      }
      .art-top-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 0.77rem;
        color: var(--fn-ink-muted);
      }
      .source-name {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-weight: 700;
        color: var(--fn-ink);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        flex-shrink: 0;
      }
      .art-meta-right {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        flex-shrink: 0;
      }
      .priority-pill {
        padding: 1px 7px;
        border-radius: 999px;
        background: var(--fn-primary-soft);
        color: var(--fn-primary);
        font-weight: 700;
      }
      .muted-pill {
        padding: 1px 7px;
        border-radius: 999px;
        background: var(--fn-surface-2);
        color: var(--fn-ink-muted);
      }
      .card-title {
        margin: 0;
        font-size: 1.03rem;
        line-height: 1.3;
        font-weight: 700;
        font-family: Georgia, 'Times New Roman', serif;
      }
      .mode-compact .card-title {
        font-size: 0.94rem;
      }
      .card-summary {
        margin: 0;
        font-size: 0.87rem;
        line-height: 1.45;
        color: var(--fn-ink-muted);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }
      .auto-tags {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
      }
      .auto-tag {
        font-size: 0.72rem;
        font-weight: 700;
        padding: 2px 7px;
        border-radius: 999px;
        background: var(--fn-accent-soft);
        color: var(--fn-accent);
      }
      .card-actions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 4px;
        padding: 2px 10px 8px;
      }
      .mini-action {
        width: 34px;
        height: 34px;
        border-radius: 8px;
        border: none;
        background: transparent;
        color: var(--fn-ink-muted);
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      @media (pointer: coarse) { .mini-action { width:48px;height:48px; } .feed-header { flex-wrap:wrap; } .header-actions { flex-wrap:wrap; } .search-box,.density-btn { min-height:48px; } }
      .mini-action:hover {
        background: var(--fn-surface-2);
        color: var(--fn-ink);
      }
      .mini-action.active {
        color: var(--fn-primary);
      }
      .bulk-bar {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        padding: 0 12px 10px;
      }
      .empty-state {
        padding: 32px 20px;
        text-align: center;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
        color: var(--fn-ink-muted);
      }
      .empty-state h2 {
        margin: 0;
        color: var(--fn-ink);
        font-size: 1.15rem;
      }
      .empty-state p {
        margin: 0;
        max-width: 42ch;
        font-size: 0.9rem;
      }
      .empty-actions {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 8px;
        margin-top: 6px;
      }
      .briefing-strip {
        display: flex;
        align-items: center;
        gap: 6px;
        overflow-x: auto;
        scrollbar-width: none;
        padding: 2px 0;
      }
      .briefing-strip::-webkit-scrollbar {
        display: none;
      }
      .briefing-label {
        font-size: 0.74rem;
        font-weight: 700;
        color: var(--fn-ink-muted);
        white-space: nowrap;
      }
      .topic-pill {
        border: 1px solid var(--fn-border);
        background: var(--fn-surface-2);
        color: var(--fn-ink);
        border-radius: 999px;
        padding: 4px 10px;
        font-size: 0.76rem;
        font-weight: 600;
        white-space: nowrap;
      }
      .dup-note {
        font-size: 0.74rem;
        color: var(--fn-accent);
        font-weight: 600;
        white-space: nowrap;
      }
    `
  ]
})
export class FeedListComponent {
  readonly store = inject(FuentraStore);
  readonly bulkMenuId = signal<string | null>(null);
  readonly showClipper = signal(false);
  readonly clipping = signal(false);
  clipUrl = '';

  readonly smartViews: { id: SmartView; label: string }[] = [
    { id: 'unread', label: 'Sin leer' },
    { id: 'priority', label: 'Prioritarios' },
    { id: 'queue', label: 'Cola' },
    { id: 'saved', label: 'Guardados' },
    { id: 'all', label: 'Todos' },
    { id: 'recent', label: 'Recientes' }
  ];

  readonly timeRanges: { id: TimeRangeFilter; label: string }[] = [
    { id: 'all', label: 'Cualquier fecha' },
    { id: '24h', label: 'Hoy' },
    { id: '7d', label: '7 días' },
    { id: '30d', label: '30 días' }
  ];

  readonly densities: { id: ViewDensity; label: string }[] = [
    { id: 'hero', label: 'Portada' },
    { id: 'magazine', label: 'Revista' },
    { id: 'grid', label: 'Mosaico' },
    { id: 'editorial', label: 'Editorial' },
    { id: 'compact', label: 'Compacta' }
  ];

  private readonly brokenCovers = signal<Set<string>>(new Set());

  shouldShowCover(_idx: number): boolean {
    if (!this.store.settings().showImages) return false;
    return this.store.settings().density !== 'compact';
  }

  coverFor(art: Article, idx: number): string {
    if (art.imageUrl && !this.brokenCovers().has(art.id)) {
      return art.imageUrl;
    }
    const label = art.categories[0] || this.feedName(art.feedId);
    return buildCoverDataUri(label, this.feedColor(art.feedId), idx + art.title.length);
  }

  onCoverError(articleId: string): void {
    this.brokenCovers.update((set) => {
      const next = new Set(set);
      next.add(articleId);
      return next;
    });
  }

  headerKicker(): string {
    if (this.store.selectedFeedId()) return 'Fuente seleccionada';
    if (this.store.selectedFolder()) return 'Carpeta';
    if (this.store.selectedTag()) return 'Etiqueta';
    return 'Fuentra · Lectura local';
  }

  headerTitle(): string {
    const feedId = this.store.selectedFeedId();
    if (feedId) {
      const f = this.store.feedMap().get(feedId);
      return f?.customTitle || f?.title || 'Fuente';
    }
    const folder = this.store.selectedFolder();
    if (folder) return folder;
    const tag = this.store.selectedTag();
    if (tag) return `#${tag}`;
    const found = this.smartViews.find((v) => v.id === this.store.smartView());
    return found?.label ?? 'Lectura';
  }

  async submitClip(): Promise<void> {
    if (!this.clipUrl.trim()) return;
    this.clipping.set(true);
    try {
      const art = await this.store.clipWebArticle(this.clipUrl);
      this.clipUrl = '';
      this.showClipper.set(false);
      await this.store.openArticle(art.id);
    } catch (err) {
      this.store.notify(err instanceof Error ? err.message : 'No se pudo guardar la página.');
    } finally {
      this.clipping.set(false);
    }
  }

  viewCount(id: SmartView): number {
    const c = this.store.counts();
    return c[id];
  }

  feedName(feedId: string): string {
    const f = this.store.feedMap().get(feedId);
    return f?.customTitle || f?.title || 'Fuente';
  }

  feedColor(feedId: string): string {
    return this.store.feedMap().get(feedId)?.color || 'var(--fn-primary)';
  }

  toggleBulkMenu(id: string): void {
    this.bulkMenuId.set(this.bulkMenuId() === id ? null : id);
  }

  toggleSortOrder(): void {
    const next = this.store.settings().sortOrder === 'newest' ? 'oldest' : 'newest';
    void this.store.updateSettings({ sortOrder: next });
  }

  openAddSource(): void {
    this.store.openAddSourceRequested.set(true);
    this.store.activeTab.set('sources');
  }

  relativeDate(iso: string): string {
    const diffMs = Date.now() - Date.parse(iso);
    const mins = Math.max(1, Math.round(diffMs / 60_000));
    if (mins < 60) return `${mins}m`;
    const hours = Math.round(mins / 60);
    if (hours < 24) return `${hours}h`;
    const days = Math.round(hours / 24);
    if (days < 7) return `${days}d`;
    try {
      return new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' }).format(new Date(iso));
    } catch {
      return iso.slice(0, 10);
    }
  }
}
