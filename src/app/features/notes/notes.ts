import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AtralumeButton } from '@osmanjimenez/atralume/button';
import { FuentraStore } from '../../core/store';
import { normalizeText } from '../../domain/feed-parser';
import { FnIconComponent } from '../../shared/icon';

@Component({
  selector: 'fn-notes',
  standalone: true,
  imports: [FormsModule, AtralumeButton, FnIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="notes-page">
      <header class="page-head">
        <div>
          <div class="fn-kicker">Marginalia local</div>
          <h1>Cuaderno de lectura</h1>
        </div>
        <button
          type="button"
          atrButton
          appearance="filled"
          size="small"
          [disabled]="store.notes().length === 0"
          (click)="store.exportNotesMarkdownFile()"
        >
          Exportar .md
        </button>
      </header>

      <label class="search-box">
        <fn-icon name="search" [size]="16" />
        <input
          type="search"
          class="search-input"
          placeholder="Buscar en tus citas y comentarios..."
          [ngModel]="query()"
          (ngModelChange)="query.set($event)"
        />
      </label>

      @if (filteredNotes().length === 0) {
        <section class="empty fn-card">
          <fn-icon name="notes" [size]="28" />
          <h2>Tu cuaderno está vacío</h2>
          <p>
            Abre cualquier artículo y pulsa el icono de notas para guardar citas destacadas y reflexiones personales.
            Luego podrás exportarlas a Markdown limpio.
          </p>
        </section>
      } @else {
        <div class="notes-grid">
          @for (note of filteredNotes(); track note.id) {
            <article class="note-card fn-card">
              <div class="note-head">
                <button type="button" class="note-source" (click)="openSource(note.articleId)">
                  <span class="note-feed">{{ note.feedTitle }}</span>
                  <strong class="note-art">{{ note.articleTitle }}</strong>
                </button>
                <button
                  type="button"
                  class="fn-icon-btn"
                  (click)="store.deleteNote(note.id)"
                  aria-label="Eliminar nota"
                >
                  <fn-icon name="trash" [size]="16" />
                </button>
              </div>
              @if (note.quote) {
                <blockquote class="note-quote">“{{ note.quote }}”</blockquote>
              }
              @if (note.comment) {
                <p class="note-comment">{{ note.comment }}</p>
              }
              <time class="note-date">{{ note.createdAt.slice(0, 10) }}</time>
            </article>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      .notes-page {
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding: 14px 16px calc(28px + env(safe-area-inset-bottom, 0px));
        width: 100%;
        max-width: 1320px;
        margin: 0 auto;
      }
      @media (min-width: 900px) {
        .notes-page {
          padding: 22px 28px 36px;
        }
      }
      .page-head {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
      }
      .page-head h1 {
        margin: 2px 0 0;
        font-size: 1.45rem;
        font-family: Georgia, serif;
      }
      .search-box {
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
        color: var(--fn-ink);
      }
      .notes-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
        gap: 12px;
      }
      .note-card {
        padding: 14px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .note-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 8px;
      }
      .note-source {
        text-align: left;
        border: none;
        background: transparent;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .note-feed {
        font-size: 0.75rem;
        font-weight: 700;
        color: var(--fn-primary);
      }
      .note-art {
        font-size: 0.94rem;
        font-family: Georgia, serif;
      }
      .note-quote {
        margin: 0;
        padding: 8px 10px;
        border-left: 3px solid var(--fn-primary);
        background: var(--fn-surface-2);
        border-radius: 0 8px 8px 0;
        font-style: italic;
        font-size: 0.9rem;
      }
      .note-comment {
        margin: 0;
        font-size: 0.9rem;
        line-height: 1.5;
      }
      .note-date {
        font-size: 0.76rem;
        color: var(--fn-ink-muted);
      }
      .empty {
        padding: 32px 20px;
        text-align: center;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        color: var(--fn-ink-muted);
      }
      .empty h2 {
        margin: 0;
        color: var(--fn-ink);
        font-size: 1.15rem;
      }
      .empty p {
        margin: 0;
        max-width: 44ch;
      }
    `
  ]
})
export class NotesComponent {
  readonly store = inject(FuentraStore);
  readonly query = signal('');

  readonly filteredNotes = computed(() => {
    const q = normalizeText(this.query());
    const notes = this.store.notes();
    if (!q) return notes;
    return notes.filter((n) =>
      normalizeText(`${n.articleTitle} ${n.feedTitle} ${n.quote} ${n.comment}`).includes(q)
    );
  });

  openSource(articleId: string): void {
    const exists = this.store.articles().some((a) => a.id === articleId);
    if (!exists) {
      this.store.notify('El artículo original ya no está en el historial local.');
      return;
    }
    this.store.activeTab.set('feed');
    void this.store.openArticle(articleId);
  }
}
