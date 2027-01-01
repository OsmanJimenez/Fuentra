import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AtralumeButton } from '@osmanjimenez/atralume/button';
import { FuentraStore } from '../../core/store';
import type { Article, GroupByMode, SmartView, TimeRangeFilter, ViewDensity } from '../../domain/models';
import { buildCoverDataUri } from '../../domain/starter-feeds';
import { FnIconComponent } from '../../shared/icon';

interface ArticleGroup {
  key: string;
  label: string;
  items: Article[];
}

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
          <div class="title-row">
            <h1>{{ headerTitle() }}</h1>
            <span class="count-pill tabular">{{ store.filteredArticles().length }}</span>
          </div>
        </div>
        <div class="header-actions">
          <button
            type="button"
            class="fn-icon-btn"
            [class.spinning]="store.syncing()"
            (click)="syncCurrentScope()"
            aria-label="Sincronizar fuentes"
            title="Sincronizar"
          >
            <fn-icon name="refresh" [size]="18" />
          </button>
          <div class="mark-wrap">
            <button
              type="button"
              class="fn-icon-btn"
              [class.active]="showMarkMenu()"
              (click)="showMarkMenu.set(!showMarkMenu())"
              aria-label="Opciones de marcar como leído"
              title="Marcar como leído"
            >
              <fn-icon name="check-all" [size]="18" />
            </button>
            @if (showMarkMenu()) {
              <div class="mark-popover fn-card" data-test="mark-read-menu">
                <button type="button" class="pop-item" (click)="store.markAllVisibleRead(); showMarkMenu.set(false)">
                  Marcar todos los visibles
                </button>
                <button type="button" class="pop-item" (click)="store.markOlderThanDaysRead(1); showMarkMenu.set(false)">
                  Mayores a 1 día
                </button>
                <button type="button" class="pop-item" (click)="store.markOlderThanDaysRead(7); showMarkMenu.set(false)">
                  Mayores a 7 días
                </button>
                <button type="button" class="pop-item" (click)="store.markOlderThanDaysRead(30); showMarkMenu.set(false)">
                  Mayores a 30 días
                </button>
              </div>
            }
          </div>
          <button
            type="button"
            class="fn-icon-btn"
            (click)="store.openAddModal('clip')"
            aria-label="Recortar página web"
            title="Recortar página web"
          >
            <fn-icon name="plus" [size]="18" />
          </button>
          <button
            type="button"
            atrButton
            appearance="filled"
            size="small"
            class="mobile-add-cta"
            (click)="store.openAddModal('url')"
          >
            + Fuente
          </button>
        </div>
      </header>

      <div class="toolbar-row">
        <label class="search-box">
          <fn-icon name="search" [size]="16" />
          <input
            type="search"
            class="search-input"
            data-search-input
            placeholder="Buscar · &quot;frase&quot; -excluir tag: author: max:3"
            [ngModel]="store.searchQuery()"
            (ngModelChange)="store.searchQuery.set($event)"
          />
          @if (store.searchQuery().trim()) {
            <button
              type="button"
              class="save-q-btn"
              (click)="store.saveCurrentSearch()"
              title="Guardar esta búsqueda"
            >
              Guardar
            </button>
          }
        </label>

        <div class="toolbar-controls">
          <div class="density-group" role="group" aria-label="Diseño del Home">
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
          <button type="button" class="tool-pill" (click)="cycleGroupBy()" title="Agrupar artículos">
            {{ groupLabel() }}
          </button>
          <button type="button" class="tool-pill" (click)="toggleSortOrder()" title="Orden cronológico">
            {{ store.settings().sortOrder === 'newest' ? 'Recientes ↓' : 'Antiguos ↑' }}
          </button>
        </div>
      </div>

      <div class="filters-row">
        <div class="mobile-views">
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
        </div>

        <div class="time-topics">
          @for (tr of timeRanges; track tr.id) {
            <button
              type="button"
              class="mini-pill"
              [class.active]="store.timeRange() === tr.id"
              (click)="store.timeRange.set(tr.id)"
            >
              {{ tr.label }}
            </button>
          }
          @if (!store.searchQuery().trim()) {
            <button type="button" class="mini-pill" (click)="store.searchQuery.set('max:3 is:unread')">
              ⚡ ≤3 min
            </button>
            @for (topic of store.trendingTopics().slice(0, 4); track topic.term) {
              <button type="button" class="mini-pill" (click)="store.searchQuery.set(topic.term)">
                {{ topic.term }}
              </button>
            }
          }
          @if (store.counts().muted > 0) {
            <button
              type="button"
              class="mini-pill"
              [class.active]="store.showMuted()"
              (click)="store.showMuted.set(!store.showMuted())"
            >
              Silenciados ({{ store.counts().muted }})
            </button>
          }
          @if (store.duplicateHiddenCount() > 0) {
            <span class="dup-note tabular">{{ store.duplicateHiddenCount() }} dup. ocultos</span>
          }
        </div>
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
              Todo al día. Puedes revisar otras vistas, cambiar el filtro de fecha o añadir una nueva fuente.
            }
          </p>
          <div class="empty-actions">
            @if (store.searchQuery()) {
              <button type="button" class="fn-btn" (click)="store.searchQuery.set('')">Limpiar búsqueda</button>
            }
            @if (store.timeRange() !== 'all') {
              <button type="button" class="fn-btn" (click)="store.timeRange.set('all')">Cualquier fecha</button>
            }
            <button type="button" class="fn-btn" (click)="store.selectSmartView('all')">Ver todos</button>
            <button type="button" atrButton appearance="filled" size="medium" (click)="store.openAddModal('url')">
              + Añadir fuente
            </button>
          </div>
        </section>
      } @else {
        @for (grp of groupedArticles(); track grp.key; let gIdx = $index) {
          @if (grp.label) {
            <div class="group-heading">
              <span>{{ grp.label }}</span>
              <span class="tabular group-count">{{ grp.items.length }}</span>
            </div>
          }

          <div
            class="articles-list"
            [class.mode-hero]="store.settings().density === 'hero'"
            [class.mode-magazine]="store.settings().density === 'magazine'"
            [class.mode-grid]="store.settings().density === 'grid'"
            [class.mode-editorial]="store.settings().density === 'editorial'"
            [class.mode-compact]="store.settings().density === 'compact'"
          >
            @for (art of grp.items; track art.id; let idx = $index) {
              <article
                class="art-card" [attr.data-article-id]="art.id"
                [class.fn-card]="store.settings().density !== 'editorial' && store.settings().density !== 'compact'"
                [class.is-hero-lead]="store.settings().density === 'hero' && gIdx === 0 && idx === 0"
                [class.is-read]="art.read"
                [class.is-active]="store.activeArticleId() === art.id"
                [class.is-priority]="art.priority"
              >
                @if (store.settings().density === 'compact') {
                  <div class="compact-row">
                    <button type="button" class="compact-open" (click)="store.openArticle(art.id)">
                      <span class="dot" [style.background]="feedColor(art.feedId)"></span>
                      <span class="compact-source">{{ feedName(art.feedId) }}</span>
                      <span class="compact-title">{{ art.title }}</span>
                      <span class="compact-snippet">— {{ art.summary }}</span>
                      <span class="compact-time tabular">{{ relativeDate(art.publishedAt) }}</span>
                    </button>
                    <div class="compact-actions">
                      <button type="button" class="mini-action" [class.active]="art.bookmarked" (click)="store.toggleBookmark(art.id)" aria-label="Guardar favorito">
                        <fn-icon [name]="art.bookmarked ? 'bookmark-fill' : 'bookmark'" [size]="14" />
                      </button>
                      <button type="button" class="mini-action" [class.active]="!art.read" (click)="store.setArticleRead(art.id, !art.read)" aria-label="Alternar leído">
                        <fn-icon [name]="art.read ? 'eye-off' : 'eye'" [size]="14" />
                      </button>
                    </div>
                  </div>
                } @else {
                  <button type="button" class="art-open" (click)="store.openArticle(art.id)">
                    @if (shouldShowCover()) {
                      <div class="cover-wrap">
                        <img
                          class="card-thumb"
                          [src]="coverFor(art, idx)"
                          [alt]="art.title"
                          loading="lazy"
                          (error)="onCoverError(art.id)"
                        />
                        @if (store.settings().density === 'hero' && gIdx === 0 && idx === 0) {
                          <span class="hero-badge">Destacado</span>
                        }
                        @if (store.settings().density === 'grid') {
                          <span class="grid-source-badge">
                            <span class="dot" [style.background]="feedColor(art.feedId)"></span>
                            {{ feedName(art.feedId) }}
                          </span>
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

                      @if (store.settings().showExcerpts) {
                        <p class="card-summary">{{ art.summary }}</p>
                      }

                      @if (store.settings().showTagsInList && ((art.userTags?.length ?? 0) + art.autoTags.length > 0)) {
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
                }
              </article>
            }
          </div>
        }
      }
    </div>
  `,
  styles: [
    `
      .feed-page {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 14px 16px calc(28px + env(safe-area-inset-bottom, 0px));
        width: 100%;
        max-width: 1320px;
        margin: 0 auto;
      }
      @media (min-width: 900px) {
        .feed-page {
          padding: 20px 28px 40px;
        }
      }
      .feed-header {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
      }
      .title-row {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .title-block h1 {
        margin: 2px 0 0;
        font-size: 1.5rem;
        line-height: 1.15;
        font-family: Georgia, 'Times New Roman', serif;
      }
      .count-pill {
        font-size: 0.78rem;
        font-weight: 700;
        padding: 2px 9px;
        border-radius: 999px;
        background: var(--fn-surface-2);
        color: var(--fn-ink-muted);
      }
      .header-actions {
        display: flex;
        align-items: center;
        gap: 4px;
      }
      @media (min-width: 900px) {
        .mobile-add-cta {
          display: none;
        }
      }
      .mark-wrap {
        position: relative;
      }
      .mark-popover {
        position: absolute;
        right: 0;
        top: 44px;
        min-width: 210px;
        padding: 6px;
        display: flex;
        flex-direction: column;
        gap: 2px;
        z-index: 40;
      }
      .pop-item {
        border: none;
        background: transparent;
        text-align: left;
        padding: 8px 10px;
        border-radius: 8px;
        font-size: 0.84rem;
        font-weight: 600;
        color: var(--fn-ink);
      }
      .pop-item:hover {
        background: var(--fn-surface-2);
      }
      .spinning {
        animation: spin 0.9s linear infinite;
      }
      @keyframes spin {
        to {
          transform: rotate(360deg);
        }
      }
      .toolbar-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
      }
      .search-box {
        flex: 1 1 240px;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 0 10px 0 12px;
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
        font-size: 0.88rem;
        color: var(--fn-ink);
      }
      .save-q-btn {
        border: none;
        background: var(--fn-primary-soft);
        color: var(--fn-primary);
        border-radius: 7px;
        padding: 4px 9px;
        font-size: 0.76rem;
        font-weight: 700;
        white-space: nowrap;
      }
      .toolbar-controls {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        max-width: 100%;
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
        font-weight: 700;
        color: var(--fn-ink-muted);
        white-space: nowrap;
      }
      .density-btn.active {
        background: var(--fn-primary-soft);
        color: var(--fn-primary);
      }
      .tool-pill {
        border: 1px solid var(--fn-border);
        background: var(--fn-surface);
        color: var(--fn-ink-muted);
        border-radius: 9px;
        padding: 7px 10px;
        font-size: 0.78rem;
        font-weight: 600;
        white-space: nowrap;
      }
      .filters-row {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .mobile-views {
        display: flex;
        gap: 6px;
        overflow-x: auto;
        scrollbar-width: none;
      }
      .mobile-views::-webkit-scrollbar {
        display: none;
      }
      @media (min-width: 900px) {
        .mobile-views {
          display: none;
        }
      }
      .time-topics {
        display: flex;
        align-items: center;
        gap: 6px;
        overflow-x: auto;
        scrollbar-width: none;
      }
      .time-topics::-webkit-scrollbar {
        display: none;
      }
      .mini-pill {
        border: 1px solid var(--fn-border);
        background: var(--fn-surface);
        color: var(--fn-ink-muted);
        border-radius: 999px;
        padding: 4px 10px;
        font-size: 0.76rem;
        font-weight: 600;
        white-space: nowrap;
      }
      .mini-pill.active {
        border-color: var(--fn-primary);
        background: var(--fn-primary-soft);
        color: var(--fn-primary);
      }
      .dup-note {
        font-size: 0.74rem;
        color: var(--fn-accent);
        font-weight: 600;
        white-space: nowrap;
      }
      .queue-banner {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 14px;
        font-size: 0.88rem;
        background: var(--fn-accent-soft);
        border-color: var(--fn-accent);
      }
      .group-heading {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 8px 2px 4px;
        border-bottom: 2px solid var(--fn-border);
        font-size: 0.8rem;
        font-weight: 800;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--fn-ink-muted);
      }
      .group-count {
        color: var(--fn-primary);
      }

      /* 5 DISTINCT LAYOUT MODES */
      .articles-list {
        display: grid;
        grid-template-columns: 1fr;
        gap: 14px;
      }

      /* 1. PORTADA (Hero split + 3-col full-bleed cards) */
      .articles-list.mode-hero {
        grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
      }
      .mode-hero .art-open {
        padding: 0;
        gap: 0;
      }
      .mode-hero .cover-wrap {
        border-radius: 0;
      }
      .mode-hero .card-thumb {
        height: 158px;
        border-radius: 0;
        margin: 0;
      }
      .mode-hero .art-content-col {
        padding: 13px 15px 6px;
      }
      .mode-hero .is-hero-lead {
        grid-column: 1 / -1;
      }
      @media (min-width: 760px) {
        .mode-hero .is-hero-lead .art-open {
          flex-direction: row;
          align-items: stretch;
        }
        .mode-hero .is-hero-lead .cover-wrap {
          width: 48%;
          flex-shrink: 0;
        }
        .mode-hero .is-hero-lead .card-thumb {
          height: 100%;
          min-height: 248px;
        }
        .mode-hero .is-hero-lead .art-content-col {
          padding: 22px 24px 12px;
          justify-content: center;
          gap: 10px;
        }
        .mode-hero .is-hero-lead .card-title {
          font-size: 1.5rem;
          line-height: 1.2;
        }
        .mode-hero .is-hero-lead .card-summary {
          -webkit-line-clamp: 4;
          font-size: 0.94rem;
        }
      }

      /* 2. REVISTA (Inoreader Magazine rows with generous right cover) */
      .articles-list.mode-magazine {
        grid-template-columns: 1fr;
        gap: 12px;
      }
      .mode-magazine .art-open {
        flex-direction: row-reverse;
        align-items: flex-start;
        gap: 16px;
        padding: 14px 16px 8px;
      }
      .mode-magazine .cover-wrap {
        width: 112px;
        flex-shrink: 0;
        border-radius: 10px;
      }
      .mode-magazine .card-thumb {
        height: 84px;
        margin: 0;
      }
      @media (min-width: 640px) {
        .mode-magazine .cover-wrap {
          width: 184px;
        }
        .mode-magazine .card-thumb {
          height: 122px;
        }
        .mode-magazine .card-title {
          font-size: 1.15rem;
        }
      }

      /* 3. MOSAICO (Visual Pinterest/Feedly cards with overlay badge) */
      .articles-list.mode-grid {
        grid-template-columns: repeat(auto-fill, minmax(245px, 1fr));
        gap: 14px;
      }
      .mode-grid .art-open {
        padding: 0;
        gap: 0;
      }
      .mode-grid .cover-wrap {
        border-radius: 0;
      }
      .mode-grid .card-thumb {
        height: 152px;
        border-radius: 0;
        margin: 0;
      }
      .mode-grid .art-content-col {
        padding: 12px 14px 6px;
      }
      .mode-grid .source-name {
        display: none;
      }
      .grid-source-badge {
        position: absolute;
        left: 10px;
        bottom: 10px;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 3px 9px;
        border-radius: 999px;
        background: rgba(15, 19, 25, 0.78);
        color: #f3f4f6;
        font-size: 0.72rem;
        font-weight: 700;
        backdrop-filter: blur(4px);
        max-width: calc(100% - 20px);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      /* 4. EDITORIAL (Borderless Newspaper Stream) */
      .articles-list.mode-editorial {
        grid-template-columns: 1fr;
        gap: 0;
        max-width: 860px;
      }
      .mode-editorial .art-card {
        border-bottom: 1px solid var(--fn-border);
        border-radius: 0;
        background: transparent;
        padding: 6px 0;
      }
      .mode-editorial .art-card.is-priority {
        border-left: 3px solid var(--fn-primary);
        padding-left: 12px;
      }
      .mode-editorial .art-open {
        flex-direction: row-reverse;
        align-items: flex-start;
        gap: 16px;
        padding: 12px 4px 6px;
      }
      .mode-editorial .cover-wrap {
        width: 96px;
        flex-shrink: 0;
        border-radius: 8px;
      }
      .mode-editorial .card-thumb {
        height: 72px;
        margin: 0;
      }
      .mode-editorial .card-title {
        font-size: 1.18rem;
      }
      .mode-editorial .card-summary {
        -webkit-line-clamp: 3;
      }

      /* 5. COMPACTA (True 1-line Inoreader / Gmail list rows) */
      .articles-list.mode-compact {
        grid-template-columns: 1fr;
        gap: 0;
        border: 1px solid var(--fn-border);
        border-radius: 12px;
        background: var(--fn-surface);
        overflow: hidden;
      }
      .mode-compact .art-card {
        border-bottom: 1px solid var(--fn-border);
        border-radius: 0;
      }
      .mode-compact .art-card:last-child {
        border-bottom: none;
      }
      .compact-row {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 2px 8px 2px 12px;
        min-height: 44px;
      }
      .compact-open {
        flex: 1;
        min-width: 0;
        border: none;
        background: transparent;
        display: flex;
        align-items: center;
        gap: 9px;
        text-align: left;
        padding: 8px 0;
        overflow: hidden;
      }
      .compact-source {
        font-size: 0.78rem;
        font-weight: 700;
        color: var(--fn-ink-muted);
        flex-shrink: 0;
        max-width: 140px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .compact-title {
        font-size: 0.9rem;
        font-weight: 700;
        color: var(--fn-ink);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        flex-shrink: 1;
      }
      .is-read .compact-title {
        font-weight: 500;
        color: var(--fn-ink-muted);
      }
      .compact-snippet {
        display: none;
        font-size: 0.84rem;
        color: var(--fn-ink-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        flex: 1;
        min-width: 0;
      }
      @media (min-width: 900px) {
        .compact-snippet {
          display: inline;
        }
      }
      .compact-time {
        margin-left: auto;
        font-size: 0.76rem;
        color: var(--fn-ink-muted);
        flex-shrink: 0;
      }
      .compact-actions {
        display: flex;
        align-items: center;
        gap: 2px;
        flex-shrink: 0;
      }

      /* Shared card styles */
      .art-card {
        display: flex;
        flex-direction: column;
        height: 100%;
        overflow: hidden;
        transition: border-color 140ms ease;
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
        display: flex;
        flex-direction: column;
        gap: 8px;
        width: 100%;
        flex: 1;
      }
      .cover-wrap {
        position: relative;
        width: 100%;
        overflow: hidden;
        background: var(--fn-surface-2);
      }
      .card-thumb {
        width: 100%;
        display: block;
        object-fit: cover;
      }
      .hero-badge {
        position: absolute;
        right: 12px;
        top: 12px;
        padding: 3px 10px;
        border-radius: 999px;
        background: var(--fn-primary);
        color: var(--fn-on-primary);
        font-size: 0.72rem;
        font-weight: 700;
        letter-spacing: 0.04em;
      }
      .art-content-col {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 6px;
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
      .card-summary {
        margin: 0;
        font-size: 0.87rem;
        line-height: 1.48;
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
      .auto-tag.user {
        background: var(--fn-primary-soft);
        color: var(--fn-primary);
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
      @media (pointer:coarse) { .mini-action { width:48px;height:48px; } .feed-header,.header-actions { flex-wrap:wrap; } }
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
        padding: 36px 20px;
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
    `
  ]
})
export class FeedListComponent {
  readonly store = inject(FuentraStore);
  readonly bulkMenuId = signal<string | null>(null);
  readonly showMarkMenu = signal(false);
  private readonly brokenCovers = signal<Set<string>>(new Set());

  readonly smartViews: { id: SmartView; label: string }[] = [
    { id: 'unread', label: 'Sin leer' },
    { id: 'priority', label: 'Prioritarios' },
    { id: 'queue', label: 'Cola' },
    { id: 'saved', label: 'Guardados' },
    { id: 'all', label: 'Todos' },
    { id: 'recent', label: 'Recientes' }
  ];

  readonly timeRanges: { id: TimeRangeFilter; label: string }[] = [
    { id: 'all', label: 'Todo' },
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

  readonly groupedArticles = computed<ArticleGroup[]>(() => {
    const items = this.store.filteredArticles();
    const mode = this.store.settings().groupBy ?? 'none';
    if (mode === 'none') {
      return [{ key: 'all', label: '', items }];
    }
    const groups = new Map<string, Article[]>();
    const now = Date.now();
    for (const art of items) {
      let label = '';
      if (mode === 'feed') {
        label = this.feedName(art.feedId);
      } else {
        const diffDays = Math.floor((now - Date.parse(art.publishedAt)) / 86_400_000);
        if (diffDays <= 0) label = 'Hoy';
        else if (diffDays === 1) label = 'Ayer';
        else if (diffDays <= 7) label = 'Esta semana';
        else label = 'Anteriores';
      }
      const list = groups.get(label) ?? [];
      list.push(art);
      groups.set(label, list);
    }
    return [...groups.entries()].map(([label, list]) => ({ key: label, label, items: list }));
  });

  headerKicker(): string {
    if (this.store.selectedFeedId()) return 'Fuente seleccionada';
    if (this.store.selectedFolder()) return 'Carpeta';
    if (this.store.selectedTag()) return 'Etiqueta';
    if (this.store.activeSavedSearchId()) return 'Búsqueda guardada';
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
    const savedId = this.store.activeSavedSearchId();
    if (savedId) {
      return this.store.savedSearches().find((s) => s.id === savedId)?.name || 'Búsqueda';
    }
    const found = this.smartViews.find((v) => v.id === this.store.smartView());
    return found?.label ?? 'Lectura';
  }

  viewCount(id: SmartView): number {
    return this.store.counts()[id];
  }

  feedName(feedId: string): string {
    const f = this.store.feedMap().get(feedId);
    return f?.customTitle || f?.title || 'Fuente';
  }

  feedColor(feedId: string): string {
    return this.store.feedMap().get(feedId)?.color || 'var(--fn-primary)';
  }

  shouldShowCover(): boolean {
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

  toggleBulkMenu(id: string): void {
    this.bulkMenuId.set(this.bulkMenuId() === id ? null : id);
  }

  toggleSortOrder(): void {
    const next = this.store.settings().sortOrder === 'newest' ? 'oldest' : 'newest';
    void this.store.updateSettings({ sortOrder: next });
  }

  cycleGroupBy(): void {
    const order: GroupByMode[] = ['none', 'date', 'feed'];
    const cur = this.store.settings().groupBy ?? 'none';
    const next = order[(order.indexOf(cur) + 1) % order.length];
    void this.store.updateSettings({ groupBy: next });
  }

  groupLabel(): string {
    const g = this.store.settings().groupBy ?? 'none';
    return g === 'date' ? 'Por fecha' : g === 'feed' ? 'Por fuente' : 'Sin agrupar';
  }

  syncCurrentScope(): void {
    const feedId = this.store.selectedFeedId();
    if (feedId) {
      void this.store.syncFeed(feedId);
      return;
    }
    const folder = this.store.selectedFolder();
    if (folder) {
      void this.store.syncFolder(folder);
      return;
    }
    void this.store.syncAllEnabled();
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
