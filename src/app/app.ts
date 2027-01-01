import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, OnInit, inject, signal } from '@angular/core';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { TuiRoot } from '@taiga-ui/core';
import { AdPolicyService } from './core/ad-policy';
import { FuentraStore } from './core/store';
import { FuentraOta } from './core/ota';
import { TtsService } from './core/tts';
import { FeedListComponent } from './features/feed/feed-list';
import { NotesComponent } from './features/notes/notes';
import { ReaderComponent } from './features/reader/reader';
import { SettingsComponent } from './features/settings/settings';
import { SourcesComponent } from './features/sources/sources';
import { StatsComponent } from './features/stats/stats';
import { FnIconComponent, type FnIconName } from './shared/icon';

type NavTab = 'feed' | 'sources' | 'notes' | 'stats' | 'settings';

@Component({
  selector: 'fn-root',
  standalone: true,
  imports: [
    TuiRoot,
    FnIconComponent,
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
        <aside class="desktop-rail" aria-label="Navegación principal">
          <div class="brand-lockup">
            <img src="icon.svg" alt="" width="28" height="28" class="brand-icon" />
            <div>
              <div class="brand-name">Fuentra</div>
              <div class="brand-sub">Lector RSS local</div>
            </div>
          </div>

          <nav class="rail-nav">
            @for (item of navItems; track item.id) {
              <button
                type="button"
                class="rail-item" [attr.data-nav]="item.id"
                [class.active]="store.activeTab() === item.id && !store.selectedFolder() && !store.selectedFeedId()"
                (click)="goTab(item.id)"
              >
                <fn-icon [name]="item.icon" [size]="18" />
                <span>{{ item.label }}</span>
                @if (item.id === 'feed' && store.counts().unread > 0) {
                  <span class="rail-badge tabular">{{ store.counts().unread }}</span>
                }
                @if (item.id === 'notes' && store.notes().length > 0) {
                  <span class="rail-badge tabular">{{ store.notes().length }}</span>
                }
              </button>
            }
          </nav>

          @if (store.savedSearches().length > 0) {
            <div class="rail-section">
              <div class="fn-kicker">Búsquedas guardadas</div>
              @for (s of store.savedSearches(); track s.id) {
                <button
                  type="button"
                  class="rail-folder"
                  [class.active]="store.activeTab() === 'feed' && store.activeSavedSearchId() === s.id"
                  (click)="store.applySavedSearch(s)"
                >
                  <fn-icon name="sparkle" [size]="15" />
                  <span class="folder-name">{{ s.name }}</span>
                </button>
              }
            </div>
          }

          @if (store.allUserTags().length > 0) {
            <div class="rail-section">
              <div class="fn-kicker">Etiquetas</div>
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

          @if (store.folders().length > 0) {
            <div class="rail-section">
              <div class="fn-kicker">Carpetas</div>
              @for (folder of store.folders(); track folder.name) {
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
              }
            </div>
          }
        </aside>

        <main class="workspace" [class.has-reader]="!!store.activeArticleId()">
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
          <nav class="mobile-nav" aria-label="Navegación inferior">
            @for (item of navItems; track item.id) {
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
        width: 248px;
        flex-shrink: 0;
        border-right: 1px solid var(--fn-border);
        background: var(--fn-surface);
        padding: 18px 14px;
        flex-direction: column;
        gap: 18px;
        position: sticky;
        top: 0;
        height: 100dvh;
        overflow-y: auto;
      }
      .brand-lockup {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 0 6px;
      }
      .brand-icon {
        border-radius: 8px;
      }
      .brand-name {
        font-family: Georgia, serif;
        font-weight: 700;
        font-size: 1.1rem;
        line-height: 1.1;
      }
      .brand-sub {
        font-size: 0.74rem;
        color: var(--fn-ink-muted);
      }
      .rail-nav,
      .rail-section {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .rail-section {
        padding-top: 12px;
        border-top: 1px solid var(--fn-border);
      }
      .rail-item,
      .rail-folder {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        padding: 9px 10px;
        border-radius: 10px;
        border: none;
        background: transparent;
        color: var(--fn-ink-muted);
        font-weight: 600;
        font-size: 0.9rem;
        text-align: left;
      }
      .rail-item:hover,
      .rail-folder:hover {
        background: var(--fn-surface-2);
        color: var(--fn-ink);
      }
      .rail-item.active,
      .rail-folder.active {
        background: var(--fn-primary-soft);
        color: var(--fn-primary);
      }
      .folder-name {
        flex: 1;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .rail-badge {
        margin-left: auto;
        font-size: 0.74rem;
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
        z-index: 50;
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
        background: rgba(0, 0, 0, 0.45);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        z-index: 60;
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
          flex: 0 0 420px;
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

  readonly navItems: { id: NavTab; label: string; icon: FnIconName }[] = [
    { id: 'feed', label: 'Lectura', icon: 'rss' },
    { id: 'sources', label: 'Fuentes', icon: 'folder' },
    { id: 'notes', label: 'Cuaderno', icon: 'notes' },
    { id: 'stats', label: 'Resumen', icon: 'stats' },
    { id: 'settings', label: 'Ajustes', icon: 'settings' }
  ];

  ngOnInit(): void {
    void this.adPolicy.enabled;
    void this.store.init().then(()=>this.ota.start());

    if (Capacitor.isNativePlatform()) {
      void CapacitorApp.addListener('backButton', () => {
        if(this.ota.restartLocked())return;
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

  goTab(tab: NavTab): void {
    if (tab !== 'feed') {
      this.tts.stop();
      this.store.closeArticle();
    } else {
      this.store.selectedFolder.set(null);
      this.store.selectedFeedId.set(null);
      this.store.activeSavedSearchId.set(null);
    }
    this.store.activeTab.set(tab);
  }

  /**
   * Inoreader / Feeder power-user keyboard shortcuts (J/K, M, S, Q, R, /, Esc).
   */
  @HostListener('window:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if(this.ota.restartLocked())return;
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
