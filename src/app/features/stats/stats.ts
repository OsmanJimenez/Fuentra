import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FuentraStore } from '../../core/store';

@Component({
  selector: 'fn-stats',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stats-page">
      <header class="page-head dash-head">
        <div>
          <div class="fn-kicker">Tablero · Resumen local</div>
          <h1>Dashboard e higiene informativa</h1>
        </div>
        <div class="dash-actions">
          <button type="button" class="fn-btn" (click)="store.exportDigestMarkdownFile()">
            Boletín .md
          </button>
          <button type="button" class="fn-btn" (click)="store.exportOutputRssFile()">
            Output RSS
          </button>
        </div>
      </header>

      @if (priorityUnread().length > 0) {
        <section class="panel fn-card">
          <h2>Prioritarios sin leer ({{ priorityUnread().length }})</h2>
          <div class="hygiene-list">
            @for (art of priorityUnread(); track art.id) {
              <div class="hygiene-row">
                <button type="button" class="dash-art-btn" (click)="openArt(art.id)">
                  <div class="bar-name">{{ art.title }}</div>
                  <div class="hygiene-sub tabular">{{ art.readingMinutes }} min · {{ art.publishedAt.slice(0, 10) }}</div>
                </button>
              </div>
            }
          </div>
        </section>
      }

      <div class="kpi-grid">
        <div class="kpi fn-card">
          <span class="kpi-label">Leídos (7 días)</span>
          <strong class="kpi-val tabular">{{ data().readLast7Days }}</strong>
          <span class="kpi-sub tabular">{{ data().minutesLast7Days }} min estimados</span>
        </div>
        <div class="kpi fn-card">
          <span class="kpi-label">Racha actual</span>
          <strong class="kpi-val tabular">{{ data().streakDays }} d</strong>
          <span class="kpi-sub">Días consecutivos leyendo</span>
        </div>
        <div class="kpi fn-card">
          <span class="kpi-label">Cola pendiente</span>
          <strong class="kpi-val tabular">{{ data().queuedCount }}</strong>
          <span class="kpi-sub tabular">{{ data().queuedMinutes }} min reservados</span>
        </div>
        <div class="kpi fn-card">
          <span class="kpi-label">Guardados / Sin leer</span>
          <strong class="kpi-val tabular">{{ data().savedCount }} / {{ data().unreadCount }}</strong>
          <span class="kpi-sub tabular">{{ data().totalArticles }} artículos locales</span>
        </div>
      </div>

      <div class="panels-grid">
        <section class="panel fn-card">
          <h2>Fuentes que más lees</h2>
          @if (data().topSources.length === 0) {
            <p class="muted">Abre algunos artículos para ver tus fuentes más aprovechadas.</p>
          } @else {
            <div class="bars">
              @for (src of data().topSources; track src.feedId) {
                <div class="bar-row">
                  <div class="bar-top">
                    <span class="bar-name">{{ src.title }}</span>
                    <span class="tabular bar-val">{{ src.count }}</span>
                  </div>
                  <div class="bar-track">
                    <div class="bar-fill" [style.width.%]="barPercent(src.count)"></div>
                  </div>
                </div>
              }
            </div>
          }
        </section>

        <section class="panel fn-card">
          <h2>Higiene de fuentes (menor tasa de lectura)</h2>
          <p class="muted">
            Detecta localmente qué fuentes publican mucho volumen pero rara vez abres, para pausarlas o depurarlas.
          </p>
          @if (data().noisiestFeeds.length === 0) {
            <p class="muted">Aún no hay suficientes artículos para medir ruido por fuente.</p>
          } @else {
            <div class="hygiene-list">
              @for (item of data().noisiestFeeds; track item.feedId) {
                <div class="hygiene-row">
                  <div>
                    <div class="bar-name">{{ item.title }}</div>
                    <div class="hygiene-sub tabular">
                      {{ item.read }} de {{ item.total }} leídos ({{ item.readRate }}%)
                    </div>
                  </div>
                  <button type="button" class="fn-chip" (click)="store.selectFeed(item.feedId)">Revisar</button>
                </div>
              }
            </div>
          }
        </section>
      </div>
    </div>
  `,
  styles: [
    `
      .stats-page {
        display: flex;
        flex-direction: column;
        gap: 16px;
        padding: 14px 16px calc(28px + env(safe-area-inset-bottom, 0px));
        width: 100%;
        max-width: 1320px;
        margin: 0 auto;
      }
      @media (min-width: 900px) {
        .stats-page {
          padding: 22px 28px 36px;
        }
      }
      .page-head h1 {
        margin: 2px 0 0;
        font-size: 1.45rem;
        font-family: Georgia, serif;
      }
      .kpi-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
        gap: 10px;
      }
      .kpi {
        padding: 14px 16px;
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .kpi-label {
        font-size: 0.78rem;
        font-weight: 700;
        color: var(--fn-ink-muted);
      }
      .kpi-val {
        font-size: 1.6rem;
        color: var(--fn-primary);
        line-height: 1.1;
      }
      .kpi-sub {
        font-size: 0.78rem;
        color: var(--fn-ink-muted);
      }
      .panels-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
        gap: 12px;
      }
      .panel {
        padding: 16px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .panel h2 {
        margin: 0;
        font-size: 1.05rem;
        font-family: Georgia, serif;
      }
      .muted {
        margin: 0;
        font-size: 0.85rem;
        color: var(--fn-ink-muted);
      }
      .bars,
      .hygiene-list {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .bar-top {
        display: flex;
        justify-content: space-between;
        font-size: 0.86rem;
        margin-bottom: 4px;
      }
      .bar-name {
        font-weight: 600;
      }
      .bar-val {
        color: var(--fn-primary);
        font-weight: 700;
      }
      .bar-track {
        height: 8px;
        border-radius: 999px;
        background: var(--fn-surface-2);
        overflow: hidden;
      }
      .bar-fill {
        height: 100%;
        border-radius: 999px;
        background: var(--fn-primary);
      }
      .hygiene-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding-top: 8px;
        border-top: 1px solid var(--fn-border);
      }
      .hygiene-row:first-child {
        border-top: none;
        padding-top: 0;
      }
      .hygiene-sub {
        font-size: 0.78rem;
        color: var(--fn-ink-muted);
      }
      .dash-head {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
      }
      .dash-actions {
        display: flex;
        gap: 8px;
      }
      .dash-art-btn {
        border: none;
        background: transparent;
        text-align: left;
        padding: 0;
        width: 100%;
      }
    `
  ]
})
export class StatsComponent {
  readonly store = inject(FuentraStore);
  readonly data = this.store.analytics;

  readonly priorityUnread = computed(() =>
    this.store.articles().filter((a) => !a.muted && !a.read && a.priority).slice(0, 5)
  );

  openArt(id: string): void {
    this.store.activeTab.set('feed');
    void this.store.openArticle(id);
  }

  private readonly maxSourceCount = computed(() =>
    Math.max(1, ...this.data().topSources.map((s) => s.count))
  );

  barPercent(count: number): number {
    return Math.max(8, Math.round((count / this.maxSourceCount()) * 100));
  }
}
