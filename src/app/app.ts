import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, OnInit, inject, signal } from '@angular/core';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { AtralumeButton } from '@osmanjimenez/atralume/button';
import { TuiRoot } from '@taiga-ui/core';
import { AdPolicyService } from './core/ad-policy';
import { FuentraStore } from './core/store';
import { FuentraOta } from './core/ota';
import { TtsService } from './core/tts';
import type { SmartView } from './domain/models';
import { FeedListComponent } from './features/feed/feed-list';
import { NotesComponent } from './features/notes/notes';
import { ReaderComponent } from './features/reader/reader';
import { SettingsComponent } from './features/settings/settings';
import { SourcesComponent } from './features/sources/sources';
import { StatsComponent } from './features/stats/stats';
import { AddSourceModalComponent } from './shared/add-source-modal';
import { FnIconComponent, type FnIconName } from './shared/icon';

type NavTab = 'feed' | 'sources' | 'notes' | 'stats' | 'settings';

@Component({
  selector: 'fn-root',
  standalone: true,
  imports: [
    TuiRoot,
    AtralumeButton,
    FnIconComponent,
    AddSourceModalComponent,
    FeedListComponent,
    ReaderComponent,
    SourcesComponent,
    NotesComponent,
    StatsComponent,
    SettingsComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <tui-root>
      <div class="app-shell" [attr.inert]="ota.restartLocked() ? '' : null">
        <aside class="desktop-rail" [attr.inert]="store.addModalOpen() ? '' : null" aria-label="Navegación principal">
          <div class="brand-lockup">
            <img src="icon.svg" alt="" width="30" height="30" class="brand-icon" />
            <div class="brand-text">
              <div class="brand-name">Fuentra</div>
              <div class="brand-sub">Lector RSS · Local</div>
            </div>
            <button
              type="button"
              class="fn-icon-btn rail-help"
              (click)="showShortcuts.set(true)"
              aria-label="Atajos de teclado"
              title="Atajos (?)"
            >
              ?
            </button>
          </div>

          <button
            type="button"
            atrButton
            appearance="filled"
            size="medium"
            class="rail-cta"
            (click)="store.openAddModal('url')"
          >
            + Añadir fuente
          </button>

          <nav class="rail-nav" aria-label="Vistas inteligentes">
            <div class="fn-kicker rail-kicker">Bandeja</div>
            @for (v of smartViews; track v.id) {
              <button
                type="button"
                class="rail-item"
                [class.active]="store.activeTab() === 'feed' && !store.selectedFolder() && !store.selectedFeedId() && !store.selectedTag() && !store.activeSavedSearchId() && store.smartView() === v.id"
                (click)="store.selectSmartView(v.id)"
              >
                <fn-icon [name]="v.icon" [size]="16" />
                <span>{{ v.label }}</span>
                @if (smartCount(v.id) > 0) {
                  <span class="rail-badge tabular">{{ smartCount(v.id) }}</span>
                }
              </button>
            }
          </nav>

          @if (store.folders().length > 0) {
            <div class="rail-section">
              <div class="fn-kicker rail-kicker">Suscripciones</div>
              @for (folder of store.folders(); track folder.name) {
                <div class="folder-tree">
                  <div class="folder-row">
                    <button
                      type="button"
                      class="tree-caret"
                      (click)="toggleFolder(folder.name)"
                      [attr.aria-label]="(isExpanded(folder.name)?'Contraer ':'Desplegar ') + folder.name" [attr.aria-expanded]="isExpanded(folder.name)"
                    >
                      {{ isExpanded(folder.name) ? '▾' : '▸' }}
                    </button>
                    <button
                      type="button"
                      class="rail-folder"
                      [class.active]="store.activeTab() === 'feed' && store.selectedFolder() === folder.name"
                      (click)="store.selectFolder(folder.name)"
                    >
                      <fn-icon name="folder" [size]="15" />
                      <span class="folder-name">{{ folder.name }}</span>
                      @if (folder.unread > 0) {
                        <span class="rail-badge tabular">{{ folder.unread }}</span>
                      }
                    </button>
                  </div>
                  @if (isExpanded(folder.name)) {
                    <div class="tree-feeds">
                      @for (feed of folder.feeds; track feed.id) {
                        <button
                          type="button"
                          class="tree-feed"
                          [class.active]="store.activeTab() === 'feed' && store.selectedFeedId() === feed.id"
                          (click)="store.selectFeed(feed.id)"
                        >
                          <span class="feed-dot" [style.background]="feed.color"></span>
                          <span class="folder-name">{{ feed.customTitle || feed.title }}</span>
                          @if (feedUnread(feed.id) > 0) {
                            <span class="rail-badge tabular">{{ feedUnread(feed.id) }}</span>
                          }
                        </button>
                      }
                    </div>
                  }
                </div>
              }
            </div>
          }

          @if (store.savedSearches().length > 0) {
            <div class="rail-section">
              <div class="fn-kicker rail-kicker">Búsquedas guardadas</div>
              @for (s of store.savedSearches(); track s.id) {
                <div class="saved-row">
                  <button
                    type="button"
                    class="rail-folder"
                    [class.active]="store.activeTab() === 'feed' && store.activeSavedSearchId() === s.id"
                    (click)="store.applySavedSearch(s)"
                  >
                    <fn-icon name="sparkle" [size]="14" />
                    <span class="folder-name">{{ s.name }}</span>
                  </button>
                  <button
                    type="button"
                    class="mini-del"
                    (click)="store.deleteSavedSearch(s.id)"
                    aria-label="Eliminar búsqueda guardada"
                  >
                    ×
                  </button>
                </div>
              }
            </div>
          }

          @if (store.allUserTags().length > 0) {
            <div class="rail-section">
              <div class="fn-kicker rail-kicker">Etiquetas</div>
              @for (item of store.allUserTags(); track item.tag) {
                <button
                  type="button"
                  class="rail-folder"
                  [class.active]="store.activeTab() === 'feed' && store.selectedTag() === item.tag"
                  (click)="store.selectTag(item.tag)"
                >
                  <span class="folder-name">#{{ item.tag }}</span>
                  <span class="rail-badge tabular">{{ item.count }}</span>
                </button>
              }
            </div>
          }

          <div class="rail-section rail-tools">
            <div class="fn-kicker rail-kicker">Espacio de trabajo</div>
            @for (item of toolItems; track item.id) {
              <button
                type="button"
                class="rail-item" [attr.data-nav]="item.id"
                [class.active]="store.activeTab() === item.id"
                (click)="goTab(item.id)"
              >
                <fn-icon [name]="item.icon" [size]="16" />
                <span>{{ item.label }}</span>
                @if (item.id === 'notes' && store.notes().length > 0) {
                  <span class="rail-badge tabular">{{ store.notes().length }}</span>
                }
              </button>
            }
          </div>
        </aside>

        <main class="workspace" [attr.inert]="store.addModalOpen() ? '' : null" [class.has-reader]="!!store.activeArticleId()">
          @if (store.activeTab() === 'feed') {
            <section class="feed-pane" [class.hidden-mobile]="!!store.activeArticleId()">
              <fn-feed-list />
            </section>
            @if (store.activeArticleId()) {
              <section class="reader-pane">
                <fn-reader />
              </section>
            }
          } @else if (store.activeTab() === 'sources') {
            <section class="full-pane">
              <fn-sources />
            </section>
          } @else if (store.activeTab() === 'notes') {
            <section class="full-pane">
              <fn-notes />
            </section>
          } @else if (store.activeTab() === 'stats') {
            <section class="full-pane">
              <fn-stats />
            </section>
          } @else {
            <section class="full-pane">
              <fn-settings />
            </section>
          }
        </main>

        @if (!store.activeArticleId()) {
          <nav class="mobile-nav" [attr.inert]="store.addModalOpen() ? '' : null" aria-label="Navegación inferior">
            @for (item of mobileNavItems; track item.id) {
              <button
                type="button"
                class="mob-item" [attr.data-nav]="item.id"
                [class.active]="store.activeTab() === item.id"
                (click)="goTab(item.id)"
              >
                <fn-icon [name]="item.icon" [size]="20" />
                <span>{{ item.label }}</span>
              </button>
            }
          </nav>
        }

        <fn-add-source-modal />

        @if (showShortcuts()) {
          <div class="shortcuts-backdrop" (click)="showShortcuts.set(false)">
            <div class="shortcuts-modal fn-card" role="dialog" aria-label="Atajos de teclado" (click)="$event.stopPropagation()">
              <div class="fn-kicker">Productividad · Atajos de teclado</div>
              <h2>Navega como en Inoreader</h2>
              <div class="sc-grid">
                <div><kbd>J</kbd> / <kbd>K</kbd></div><div>Siguiente / anterior artículo</div>
                <div><kbd>M</kbd></div><div>Marcar leído / no leído</div>
                <div><kbd>S</kbd></div><div>Guardar en favoritos</div>
                <div><kbd>Q</kbd></div><div>Añadir / quitar de cola</div>
                <div><kbd>A</kbd></div><div>Abrir modal Añadir fuente</div>
                <div><kbd>/</kbd></div><div>Enfocar buscador avanzado</div>
                <div><kbd>R</kbd></div><div>Sincronizar fuentes</div>
                <div><kbd>Esc</kbd></div><div>Cerrar lector o ventana</div>
                <div><kbd>?</kbd></div><div>Mostrar / ocultar esta ayuda</div>
              </div>
              <button type="button" class="fn-btn primary" (click)="showShortcuts.set(false)">Entendido</button>
            </div>
          </div>
        }

        @if (store.toast(); as t) {
          <div class="toast-bar" role="status" aria-live="polite">
            <span>{{ t.message }}</span>
            <button type="button" class="toast-undo" (click)="store.triggerUndo()">Deshacer</button>
          </div>
        }
      </div>
      @if (ota.restartLocked()) { <div role="status" class="ota-lock">{{ ota.message() }}</div> }
    </tui-root>
  `,
  styles: [
    `
      .ota-lock { position: fixed; inset: 0; z-index: 100; display: grid; place-items: center; padding: 24px; background: var(--fn-bg); color: var(--fn-ink); text-align:center; }
      .app-shell {
        display: flex;
        min-height: 100dvh;
        background: var(--fn-bg);
        color: var(--fn-ink);
      }
      .desktop-rail {
        display: none;
        width: 268px;
        flex-shrink: 0;
        border-right: 1px solid var(--fn-border);
        background: var(--fn-surface);
        padding: 16px 12px 24px;
        flex-direction: column;
        gap: 14px;
        position: sticky;
        top: 0;
        height: 100dvh;
        overflow-y: auto;
      }
      .brand-lockup {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 0 4px;
      }
      .brand-text {
        flex: 1;
        min-width: 0;
      }
      .brand-icon {
        border-radius: 8px;
      }
      .brand-name {
        font-family: Georgia, serif;
        font-weight: 700;
        font-size: 1.12rem;
        line-height: 1.1;
      }
      .brand-sub {
        font-size: 0.72rem;
        color: var(--fn-ink-muted);
      }
      .rail-help {
        width: 30px;
        height: 30px;
        font-weight: 700;
        font-size: 0.85rem;
      }
      .rail-cta {
        width: 100%;
      }
      .rail-kicker {
        padding: 0 8px 4px;
      }
      .rail-nav,
      .rail-section {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .rail-section {
        padding-top: 10px;
        border-top: 1px solid var(--fn-border);
      }
      .rail-tools {
        margin-top: auto;
      }
      .rail-item,
      .rail-folder,
      .tree-feed {
        display: flex;
        align-items: center;
        gap: 9px;
        width: 100%;
        padding: 7px 9px;
        border-radius: 9px;
        border: none;
        background: transparent;
        color: var(--fn-ink-muted);
        font-weight: 600;
        font-size: 0.86rem;
        text-align: left;
      }
      .rail-item:hover,
      .rail-folder:hover,
      .tree-feed:hover {
        background: var(--fn-surface-2);
        color: var(--fn-ink);
      }
      .rail-item.active,
      .rail-folder.active,
      .tree-feed.active {
        background: var(--fn-primary-soft);
        color: var(--fn-primary);
      }
      .folder-row,
      .saved-row {
        display: flex;
        align-items: center;
        gap: 2px;
      }
      .tree-caret,
      .mini-del {
        border: none;
        background: transparent;
        color: var(--fn-ink-muted);
        width: 22px;
        height: 26px;
        border-radius: 6px;
        flex-shrink: 0;
        font-size: 0.8rem;
      }
      .tree-caret:hover,
      .mini-del:hover {
        background: var(--fn-surface-2);
        color: var(--fn-ink);
      }
      .tree-feeds {
        display: flex;
        flex-direction: column;
        gap: 2px;
        padding-left: 22px;
      }
      .tree-feed {
        font-size: 0.81rem;
        padding: 5px 8px;
      }
      .feed-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        flex-shrink: 0;
      }
      .folder-name {
        flex: 1;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .rail-badge {
        margin-left: auto;
        font-size: 0.72rem;
        padding: 1px 7px;
        border-radius: 999px;
        background: var(--fn-surface-2);
        color: var(--fn-ink);
      }
      .workspace {
        flex: 1;
        min-width: 0;
        display: flex;
        padding-bottom: calc(64px + env(safe-area-inset-bottom, 0px));
      }
      .workspace.has-reader {
        padding-bottom: 0;
      }
      .feed-pane,
      .full-pane,
      .reader-pane {
        flex: 1;
        min-width: 0;
      }
      .hidden-mobile {
        display: none;
      }
      .reader-pane {
        height: 100dvh;
      }
      .mobile-nav {
        position: fixed;
        left: 0;
        right: 0;
        bottom: 0;
        display: grid;
        grid-template-columns: repeat(5, 1fr);
        background: var(--fn-surface);
        border-top: 1px solid var(--fn-border);
        padding: 4px 4px calc(4px + env(safe-area-inset-bottom, 0px));
        z-index: 30;
      }
      .mob-item {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 3px;
        min-height: 52px;
        border: none;
        background: transparent;
        color: var(--fn-ink-muted);
        font-size: 0.71rem;
        font-weight: 600;
      }
      .mob-item.active {
        color: var(--fn-primary);
      }
      .toast-bar {
        position: fixed;
        left: 16px;
        right: 16px;
        bottom: calc(74px + env(safe-area-inset-bottom, 0px));
        max-width: 460px;
        margin: 0 auto;
        padding: 11px 14px;
        border-radius: 12px;
        background: var(--fn-ink);
        color: var(--fn-bg);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        font-size: 0.86rem;
        font-weight: 600;
        z-index: 90;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
      }
      .toast-undo {
        border: none;
        background: transparent;
        color: var(--fn-primary);
        font-weight: 800;
        text-transform: uppercase;
        font-size: 0.78rem;
      }
      .shortcuts-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.5);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        z-index: 85;
      }
      .shortcuts-modal {
        width: 100%;
        max-width: 420px;
        padding: 18px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .shortcuts-modal h2 {
        margin: 0;
        font-family: Georgia, serif;
        font-size: 1.2rem;
      }
      .sc-grid {
        display: grid;
        grid-template-columns: auto 1fr;
        gap: 8px 14px;
        font-size: 0.86rem;
        align-items: center;
      }
      kbd {
        display: inline-block;
        padding: 2px 7px;
        border-radius: 6px;
        border: 1px solid var(--fn-border);
        background: var(--fn-surface-2);
        font-family: ui-monospace, monospace;
        font-size: 0.78rem;
        font-weight: 700;
      }

      @media (min-width: 900px) {
        .desktop-rail {
          display: flex;
        }
        .mobile-nav {
          display: none;
        }
        .workspace {
          padding-bottom: 0;
        }
        .toast-bar {
          bottom: 20px;
        }
      }

      @media (min-width: 1120px) {
        .workspace.has-reader .feed-pane.hidden-mobile {
          display: block;
          flex: 0 0 400px;
          border-right: 1px solid var(--fn-border);
          height: 100dvh;
          overflow-y: auto;
        }
      }
    `
  ]
})
export class AppComponent implements OnInit {
  readonly store = inject(FuentraStore);
  readonly ota=inject(FuentraOta);
  private readonly tts = inject(TtsService);
  private readonly adPolicy = inject(AdPolicyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly showShortcuts = signal(false);
  readonly expandedFolders = signal<Set<string>>(new Set());

  readonly smartViews: { id: SmartView; label: string; icon: FnIconName }[] = [
    { id: 'unread', label: 'Sin leer', icon: 'rss' },
    { id: 'priority', label: 'Prioritarios', icon: 'sparkle' },
    { id: 'queue', label: 'Cola', icon: 'clock' },
    { id: 'saved', label: 'Guardados', icon: 'bookmark' },
    { id: 'recent', label: 'Recientes', icon: 'eye' },
    { id: 'all', label: 'Todos', icon: 'file-text' }
  ];

  readonly toolItems: { id: NavTab; label: string; icon: FnIconName }[] = [
    { id: 'sources', label: 'Fuentes y Descubrir', icon: 'folder' },
    { id: 'notes', label: 'Cuaderno', icon: 'notes' },
    { id: 'stats', label: 'Dashboard', icon: 'stats' },
    { id: 'settings', label: 'Ajustes', icon: 'settings' }
  ];

  readonly mobileNavItems: { id: NavTab; label: string; icon: FnIconName }[] = [
    { id: 'feed', label: 'Lectura', icon: 'rss' },
    { id: 'sources', label: 'Fuentes', icon: 'folder' },
    { id: 'notes', label: 'Cuaderno', icon: 'notes' },
    { id: 'stats', label: 'Tablero', icon: 'stats' },
    { id: 'settings', label: 'Ajustes', icon: 'settings' }
  ];

  ngOnInit(): void {
    void this.adPolicy.enabled;
    void this.store.init().then(()=>this.ota.start());

    if (Capacitor.isNativePlatform()) {
      void CapacitorApp.addListener('backButton', () => {
        if(this.ota.restartLocked())return;
        if (this.store.addModalOpen()) {
          if(!this.store.addModalBusy())this.store.closeAddModal();
          return;
        }
        if (this.store.activeArticleId()) {
          this.tts.stop();
          this.store.closeArticle();
          return;
        }
        if (this.store.activeTab() !== 'feed') {
          this.store.activeTab.set('feed');
          return;
        }
        void CapacitorApp.minimizeApp();
      }).then((handle) => this.destroyRef.onDestroy(() => void handle.remove()));
    }
  }

  smartCount(id: SmartView): number {
    return this.store.counts()[id];
  }

  feedUnread(feedId: string): number {
    return this.store.unreadByFeed().get(feedId) ?? 0;
  }

  toggleFolder(name: string): void {
    this.expandedFolders.update((set) => {
      const next = new Set(set);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  isExpanded(name: string): boolean {
    return this.expandedFolders().has(name);
  }

  goTab(tab: NavTab): void {
    if (tab !== 'feed') {
      this.tts.stop();
      this.store.closeArticle();
    } else {
      this.store.selectedFolder.set(null);
      this.store.selectedFeedId.set(null);
      this.store.selectedTag.set(null);
      this.store.activeSavedSearchId.set(null);
    }
    this.store.activeTab.set(tab);
  }

  @HostListener('window:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if(this.ota.restartLocked())return;
    if(this.store.addModalOpen()){if(event.key==="Escape"){event.preventDefault();if(!this.store.addModalBusy())this.store.closeAddModal();}return;}
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
      if (event.key === 'Escape') target.blur();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    const key = event.key.toLowerCase();
    if (event.key === '?') {
      this.showShortcuts.set(!this.showShortcuts());
      return;
    }
    if (key === 'escape') {
      if (this.store.addModalOpen()) {
        if(!this.store.addModalBusy())this.store.closeAddModal();
        return;
      }
      if (this.showShortcuts()) {
        this.showShortcuts.set(false);
        return;
      }
      if (this.store.activeArticleId()) {
        this.tts.stop();
        this.store.closeArticle();
        return;
      }
    }
    if (key === 'a') {
      event.preventDefault();
      this.store.openAddModal('url');
      return;
    }
    if (key === '/') {
      event.preventDefault();
      this.store.activeTab.set('feed');
      setTimeout(() => document.querySelector<HTMLInputElement>('[data-search-input]')?.focus(), 0);
      return;
    }
    if (key === 'r' && this.store.activeTab() === 'feed') {
      void this.store.syncAllEnabled();
      return;
    }
    if (this.store.activeTab() !== 'feed') return;

    const list = this.store.filteredArticles();
    if (!list.length) return;
    const curId = this.store.activeArticleId();
    const curIdx = curId ? list.findIndex((a) => a.id === curId) : -1;

    if (key === 'j') {
      const next = list[Math.min(list.length - 1, curIdx + 1)];
      if (next) void this.store.openArticle(next.id);
    } else if (key === 'k') {
      const prev = list[Math.max(0, curIdx <= 0 ? 0 : curIdx - 1)];
      if (prev) void this.store.openArticle(prev.id);
    } else if (curId && key === 'm') {
      const art = list[curIdx];
      if (art) void this.store.setArticleRead(art.id, !art.read);
    } else if (curId && key === 's') {
      void this.store.toggleBookmark(curId);
    } else if (curId && key === 'q') {
      void this.store.toggleQueue(curId);
    }
  }
}
