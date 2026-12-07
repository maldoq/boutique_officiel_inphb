import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminApiService } from '../core/admin/admin-api.service';
import { ApiError } from '../core/api/api-error';
import { AdminReview, AdminReviewPage, AdminReviewUpdate } from '../core/models/admin.models';
import { FrDatePipe } from '../shared/ui/format';
import { StateView } from '../shared/ui/state-view';
import { Stars } from '../shared/ui/stars';
import { ToastService } from '../shared/ui/toast';

type Panel = { id: number; kind: 'reply' | 'hide' };

const REASONS = [
  'Propos injurieux ou irrespectueux',
  'Informations personnelles',
  'Sans rapport avec le produit',
  'Publicité ou lien externe',
];

/** Modération des avis : valider avant publication, refuser ou masquer (motif communiqué à l'auteur), répondre. */
type Preset = 'pending' | 'all' | 'low' | 'hidden';

@Component({
  selector: 'app-admin-reviews',
  imports: [FormsModule, FrDatePipe, StateView, Stars],
  template: `
    <h1 class="h1">Avis clients</h1>
    <p class="small muted intro">
      Chaque avis nouveau ou modifié attend votre validation avant d’être visible. Publiez-le ou
      refusez-le (le motif est communiqué à l’auteur), et répondez en priorité aux avis négatifs.
    </p>

    @if (page()?.stats; as s) {
      <div class="chips" role="group" aria-label="Raccourcis">
        <button
          type="button"
          class="chip"
          [class.on]="isPreset('pending')"
          (click)="preset('pending')"
        >
          À valider <span class="n" [class.alert]="s.pending > 0">{{ s.pending }}</span>
        </button>
        <button type="button" class="chip" [class.on]="isPreset('low')" (click)="preset('low')">
          Négatifs sans réponse
          <span class="n" [class.alert]="s.unanswered_low > 0">{{ s.unanswered_low }}</span>
        </button>
        <button
          type="button"
          class="chip"
          [class.on]="isPreset('hidden')"
          (click)="preset('hidden')"
        >
          Non publiés <span class="n">{{ s.hidden }}</span>
        </button>
        <button type="button" class="chip" [class.on]="isPreset('all')" (click)="preset('all')">
          Tous <span class="n">{{ s.pending + s.published + s.hidden }}</span>
        </button>
      </div>
    }

    <form class="filters" (submit)="$event.preventDefault(); reload()">
      <div class="field grow">
        <label for="rq">Recherche</label>
        <input
          id="rq"
          class="input"
          type="search"
          name="q"
          [(ngModel)]="search"
          placeholder="Commentaire, produit ou client"
        />
      </div>
      <div class="field">
        <label for="rs">Statut</label>
        <select id="rs" class="select" name="s" [(ngModel)]="status" (ngModelChange)="reload()">
          <option value="">Tous</option>
          <option value="pending">À valider</option>
          <option value="published">Publiés</option>
          <option value="hidden">Non publiés</option>
        </select>
      </div>
      <div class="field">
        <label for="rr">Note</label>
        <select id="rr" class="select" name="r" [(ngModel)]="rating" (ngModelChange)="reload()">
          <option value="">Toutes</option>
          <option value="low">1 à 2 étoiles</option>
          @for (n of [5, 4, 3, 2, 1]; track n) {
            <option [value]="n">{{ n }} étoile{{ n > 1 ? 's' : '' }}</option>
          }
        </select>
      </div>
      <div class="field">
        <label for="rp">Réponse</label>
        <select id="rp" class="select" name="p" [(ngModel)]="replied" (ngModelChange)="reload()">
          <option value="">Toutes</option>
          <option value="false">Sans réponse</option>
          <option value="true">Avec réponse</option>
        </select>
      </div>
      <button type="submit" class="btn btn-secondary btn-sm">Rechercher</button>
    </form>

    <app-state
      [loading]="loading()"
      [error]="error()"
      [empty]="!!page() && page()!.results.length === 0"
      emptyText="Aucun avis ne correspond."
      (retry)="load()"
    >
      <ul class="list">
        @for (r of page()?.results ?? []; track r.id) {
          <li
            class="card"
            [class.hidden]="r.status === 'hidden'"
            [class.pending]="r.status === 'pending'"
          >
            <div class="head">
              <div class="who">
                <app-stars [value]="r.rating" />
                <a
                  [href]="'/produits/' + r.product.slug + '#avis'"
                  target="_blank"
                  rel="noopener"
                  class="prod"
                  >{{ r.product.name }}</a
                >
              </div>
              <div class="badges">
                @if (r.verified_purchase) {
                  <span class="badge badge-plain badge-green">Achat vérifié</span>
                }
                @if (r.status === 'hidden') {
                  <span class="badge badge-orange">Non publié</span>
                } @else if (r.status === 'pending') {
                  <span class="badge badge-blue">À valider</span>
                } @else {
                  <span class="badge badge-plain badge-grey">Publié</span>
                }
              </div>
            </div>
            <p class="small muted meta">
              {{ r.customer.name }} · {{ r.customer.email }} · {{ r.created_at | frDate }}
            </p>
            @if (r.comment) {
              <p class="comment">{{ r.comment }}</p>
            } @else {
              <p class="small muted">Note sans commentaire.</p>
            }
            @if (r.status === 'hidden') {
              <p class="small notice notice-warn">
                Non publié{{ r.moderated_by ? ' par ' + r.moderated_by : '' }}
                @if (r.moderated_at) {
                  le {{ r.moderated_at | frDate }}
                }
                — motif : {{ r.moderation_reason || 'non précisé' }}
              </p>
            }
            @if (r.reply && panel()?.id !== r.id) {
              <div class="reply small">
                <strong>Réponse de la Boutique</strong>
                @if (r.replied_at) {
                  <span class="muted"> · {{ r.replied_at | frDate }}</span>
                }
                <p>{{ r.reply }}</p>
              </div>
            }

            @if (panel(); as pn) {
              @if (pn.id === r.id && pn.kind === 'reply') {
                <form class="panel" (submit)="$event.preventDefault(); saveReply(r)">
                  <label class="field-label" [for]="'reply-' + r.id">Réponse publique</label>
                  <textarea
                    class="textarea"
                    [id]="'reply-' + r.id"
                    rows="3"
                    maxlength="1000"
                    name="reply"
                    [(ngModel)]="draft"
                    placeholder="Merci pour votre avis…"
                  ></textarea>
                  <div class="actions">
                    <button type="submit" class="btn btn-primary btn-sm" [disabled]="busy()">
                      Publier la réponse
                    </button>
                    @if (r.reply) {
                      <button
                        type="button"
                        class="btn btn-ghost btn-sm"
                        [disabled]="busy()"
                        (click)="draft = ''; saveReply(r)"
                      >
                        Retirer la réponse
                      </button>
                    }
                    <button type="button" class="btn btn-ghost btn-sm" (click)="panel.set(null)">
                      Annuler
                    </button>
                  </div>
                </form>
              }
              @if (pn.id === r.id && pn.kind === 'hide') {
                <form class="panel" (submit)="$event.preventDefault(); hide(r)">
                  <span class="field-label">Motif (communiqué à l’auteur)</span>
                  <div class="reasons">
                    @for (reason of reasons; track reason) {
                      <button
                        type="button"
                        class="chip sm"
                        [class.on]="draft === reason"
                        (click)="draft = reason"
                      >
                        {{ reason }}
                      </button>
                    }
                  </div>
                  <input
                    class="input"
                    name="reason"
                    maxlength="255"
                    [(ngModel)]="draft"
                    placeholder="Ou précisez le motif"
                    aria-label="Motif du refus"
                  />
                  <div class="actions">
                    <button
                      type="submit"
                      class="btn btn-danger btn-sm"
                      [disabled]="busy() || !draft.trim()"
                    >
                      {{ r.status === 'pending' ? 'Refuser l’avis' : 'Masquer l’avis' }}
                    </button>
                    <button type="button" class="btn btn-ghost btn-sm" (click)="panel.set(null)">
                      Annuler
                    </button>
                  </div>
                </form>
              }
            }

            @if (panel()?.id !== r.id) {
              <div class="actions">
                @if (r.status === 'pending') {
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    [disabled]="busy()"
                    (click)="republish(r)"
                  >
                    Publier
                  </button>
                  <button type="button" class="btn btn-ghost btn-sm" (click)="open(r, 'hide')">
                    Refuser
                  </button>
                }
                <button type="button" class="btn btn-secondary btn-sm" (click)="open(r, 'reply')">
                  {{ r.reply ? 'Modifier la réponse' : 'Répondre' }}
                </button>
                @if (r.status === 'published') {
                  <button type="button" class="btn btn-ghost btn-sm" (click)="open(r, 'hide')">
                    Masquer
                  </button>
                } @else if (r.status === 'hidden') {
                  <button
                    type="button"
                    class="btn btn-ghost btn-sm"
                    [disabled]="busy()"
                    (click)="republish(r)"
                  >
                    Republier
                  </button>
                }
              </div>
            }
          </li>
        }
      </ul>
      @if (page()?.next || page()?.previous) {
        <nav class="pager" aria-label="Pagination">
          <button type="button" class="btn btn-sm" [disabled]="!page()?.previous" (click)="go(-1)">
            Précédent
          </button>
          <span class="small">Page {{ pageNo() }}</span>
          <button type="button" class="btn btn-sm" [disabled]="!page()?.next" (click)="go(1)">
            Suivant
          </button>
        </nav>
      }
    </app-state>
  `,
  styles: `
    .h1 {
      font-size: var(--fs-2xl);
      margin: 0;
    }
    .intro {
      margin: 0.25rem 0 1.25rem;
      max-width: 70ch;
    }
    .chips,
    .reasons {
      display: flex;
      gap: 0.5rem;
      flex-wrap: wrap;
      margin-bottom: 1rem;
    }
    .reasons {
      margin: 0;
    }
    .chip {
      display: inline-flex;
      gap: 0.5rem;
      align-items: center;
      padding: 0.4rem 0.875rem;
      border: 1.5px solid var(--line);
      border-radius: 999px;
      background: var(--white);
      font: inherit;
      font-size: var(--fs-sm);
      font-weight: 700;
      cursor: pointer;
    }
    .chip.sm {
      padding: 0.25rem 0.625rem;
      font-weight: 600;
    }
    .chip:hover {
      border-color: var(--green);
    }
    .chip.on {
      background: var(--green-soft);
      border-color: var(--green);
      color: var(--green-strong);
    }
    .n {
      min-width: 1.5rem;
      padding: 0 0.375rem;
      border-radius: 999px;
      background: var(--surface);
      text-align: center;
    }
    .n.alert {
      background: var(--orange);
      color: var(--white);
    }
    .filters {
      display: flex;
      gap: 0.75rem;
      flex-wrap: wrap;
      align-items: flex-end;
      margin-bottom: 1rem;
    }
    .grow {
      flex: 1;
      min-width: 220px;
    }
    .filters .input,
    .filters .select {
      min-height: 40px;
    }
    .list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 0.75rem;
    }
    .card {
      padding: 1rem 1.125rem;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--white);
      display: grid;
      gap: 0.5rem;
    }
    .card.pending {
      border-left: 4px solid var(--orange);
    }
    .card.hidden {
      background: var(--surface);
    }
    .head {
      display: flex;
      justify-content: space-between;
      gap: 0.75rem;
      flex-wrap: wrap;
      align-items: center;
    }
    .who,
    .badges {
      display: flex;
      gap: 0.625rem;
      align-items: center;
      flex-wrap: wrap;
    }
    .prod {
      font-weight: 700;
      color: var(--ink);
    }
    .meta,
    .comment,
    .notice {
      margin: 0;
    }
    .comment {
      white-space: pre-line;
      overflow-wrap: anywhere;
      max-width: 80ch;
    }
    .reply {
      padding: 0.5rem 0.75rem;
      border-left: 3px solid var(--green);
      background: var(--green-soft);
      border-radius: 0 var(--r-sm) var(--r-sm) 0;
    }
    .reply p {
      margin: 0.25rem 0 0;
      white-space: pre-line;
    }
    .panel {
      display: grid;
      gap: 0.5rem;
      padding: 0.75rem;
      border: 1px dashed var(--line-strong);
      border-radius: var(--r-sm);
    }
    .actions {
      display: flex;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
    .pager {
      display: flex;
      justify-content: center;
      gap: 1rem;
      align-items: center;
      margin: 1rem 0;
    }
  `,
})
export class ReviewsPage {
  private api = inject(AdminApiService);
  private toast = inject(ToastService);

  protected readonly reasons = REASONS;
  protected page = signal<AdminReviewPage | null>(null);
  protected pageNo = signal(1);
  protected loading = signal(true);
  protected error = signal<ApiError | null>(null);
  protected busy = signal(false);
  protected panel = signal<Panel | null>(null);
  protected draft = '';

  protected search = '';
  protected status = 'pending';
  protected rating = '';
  protected replied = '';

  constructor() {
    this.load();
  }

  protected isPreset(p: Preset): boolean {
    const none = !this.search && !this.rating;
    if (p === 'hidden' || p === 'pending') return none && this.status === p && !this.replied;
    if (p === 'low')
      return (
        !this.search &&
        this.status === 'published' &&
        this.rating === 'low' &&
        this.replied === 'false'
      );
    return none && !this.status && !this.replied;
  }

  protected preset(p: Preset): void {
    this.search = '';
    this.status = p === 'all' ? '' : p === 'low' ? 'published' : p;
    this.rating = p === 'low' ? 'low' : '';
    this.replied = p === 'low' ? 'false' : '';
    this.reload();
  }

  protected reload(): void {
    this.pageNo.set(1);
    this.load();
  }

  protected go(delta: number): void {
    this.pageNo.update((n) => n + delta);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.panel.set(null);
    this.api
      .reviews({
        search: this.search.trim() || undefined,
        status: this.status || undefined,
        // « Négatifs » : 1 et 2 étoiles → max_rating côté serveur.
        rating: this.rating && this.rating !== 'low' ? this.rating : undefined,
        max_rating: this.rating === 'low' ? 2 : undefined,
        replied: this.replied || undefined,
        page: this.pageNo(),
        page_size: 20,
      })
      .subscribe({
        next: (r) => {
          this.page.set(r);
          this.loading.set(false);
        },
        error: (e: ApiError) => {
          this.error.set(e);
          this.loading.set(false);
        },
      });
  }

  protected open(r: AdminReview, kind: Panel['kind']): void {
    this.draft = kind === 'reply' ? r.reply : '';
    this.panel.set({ id: r.id, kind });
  }

  protected saveReply(r: AdminReview): void {
    this.update(
      r,
      { reply: this.draft.trim() },
      this.draft.trim() ? 'Réponse publiée.' : 'Réponse retirée.',
    );
  }

  protected hide(r: AdminReview): void {
    const done = r.status === 'pending' ? 'Avis refusé.' : 'Avis masqué.';
    this.update(r, { status: 'hidden', moderation_reason: this.draft.trim() }, done);
  }

  protected republish(r: AdminReview): void {
    this.update(
      r,
      { status: 'published' },
      r.status === 'pending' ? 'Avis publié.' : 'Avis republié.',
    );
  }

  private update(r: AdminReview, body: AdminReviewUpdate, done: string): void {
    this.busy.set(true);
    this.api.updateReview(r.id, body).subscribe({
      next: (updated) => {
        this.busy.set(false);
        this.panel.set(null);
        this.toast.show(done);
        this.page.update((p) =>
          p ? { ...p, results: p.results.map((x) => (x.id === updated.id ? updated : x)) } : p,
        );
        this.refreshStats();
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        const f = e.fieldErrors();
        this.toast.show((f['moderation_reason'] ?? f['reply'])?.join(' ') || e.message, 'error');
      },
    });
  }

  private refreshStats(): void {
    this.api
      .reviews({ page_size: 1 })
      .subscribe((r) => this.page.update((p) => (p ? { ...p, stats: r.stats } : p)));
  }
}
