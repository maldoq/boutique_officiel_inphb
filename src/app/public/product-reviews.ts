import {
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiError } from '../core/api/api-error';
import { CustomerAuthService } from '../core/customer/customer-auth';
import {
  MyReviewState,
  PublicReview,
  RatingDistribution,
  ReviewOrdering,
} from '../core/models/api.models';
import { AppConfigService } from '../core/services/public-api.service';
import { ReviewService } from '../core/services/reviews.service';
import { ConfirmService } from '../shared/ui/confirm';
import { FrDatePipe } from '../shared/ui/format';
import { StarInput, Stars, formatRating } from '../shared/ui/stars';
import { ToastService } from '../shared/ui/toast';

const MAX_COMMENT = 1000;

/** Avis clients d'une fiche produit : synthèse, avis publiés, avis du client connecté. */
@Component({
  selector: 'app-product-reviews',
  imports: [FormsModule, RouterLink, FrDatePipe, Stars, StarInput],
  template: `
    <section class="reviews" id="avis" aria-labelledby="rev-title">
      <h2 id="rev-title" class="h3">Avis clients</h2>

      <div class="top">
        <!-- Synthèse -->
        <div class="summary">
          @if (summary(); as s) {
            @if (s.count) {
              <div class="score">
                <span class="avg">{{ fmt(s.average) }}</span>
                <div>
                  <app-stars [value]="s.average" [size]="20" />
                  <p class="small muted">{{ s.count }} avis</p>
                </div>
              </div>
              <ul class="bars" aria-label="Répartition des notes">
                @for (star of starsDesc; track star) {
                  <li>
                    <button
                      type="button"
                      class="bar-btn"
                      [class.on]="ratingFilter() === star"
                      [attr.aria-pressed]="ratingFilter() === star"
                      [disabled]="!s.distribution[key(star)]"
                      (click)="toggleFilter(star)"
                    >
                      <span class="bar-label">{{ star }} ★</span>
                      <span class="bar"
                        ><span [style.width.%]="(s.distribution[key(star)] / s.count) * 100"></span
                      ></span>
                      <span class="bar-n">{{ s.distribution[key(star)] }}</span>
                    </button>
                  </li>
                }
              </ul>
            } @else {
              <p class="muted">Aucun avis pour l’instant. Partagez le premier !</p>
            }
          }
        </div>

        <!-- Mon avis -->
        <div class="mine">
          @if (comingSoon()) {
            <p class="small muted">Les avis s’ouvriront dès que ce produit sera disponible.</p>
          } @else if (!auth.isAuthenticated()) {
            <h3 class="h4">Vous avez ce produit ?</h3>
            <p class="small muted">Connectez-vous pour donner votre avis à la communauté INP-HB.</p>
            <a
              class="btn btn-secondary"
              routerLink="/connexion"
              [queryParams]="{ next: '/produits/' + slug() }"
              >Se connecter pour donner mon avis</a
            >
          } @else if (mine(); as m) {
            @if (m.review && !editing()) {
              <div class="my-card">
                <div class="row-between">
                  <h3 class="h4">Votre avis</h3>
                  @if (m.review.status === 'hidden') {
                    <span class="badge badge-plain badge-orange">Non publié</span>
                  } @else if (m.review.status === 'pending') {
                    <span class="badge badge-plain badge-blue">En attente de validation</span>
                  } @else {
                    <span class="badge badge-plain badge-green">Publié</span>
                  }
                </div>
                <app-stars [value]="m.review.rating" />
                @if (m.review.comment) {
                  <p class="comment">{{ m.review.comment }}</p>
                }
                @if (m.review.status === 'hidden' && m.review.moderation_reason) {
                  <p class="small notice notice-warn">
                    Motif : {{ m.review.moderation_reason }}. Vous pouvez modifier votre avis : il
                    sera de nouveau soumis à la Boutique.
                  </p>
                } @else if (m.review.status === 'pending') {
                  <p class="small notice notice-info">
                    La Boutique relit chaque avis avant de le publier. Il apparaîtra ici pour tous
                    une fois validé.
                  </p>
                }
                <div class="actions">
                  <button type="button" class="btn btn-secondary btn-sm" (click)="startEdit()">
                    Modifier
                  </button>
                  <button
                    type="button"
                    class="btn btn-ghost btn-sm danger"
                    [disabled]="busy()"
                    (click)="remove()"
                  >
                    Supprimer
                  </button>
                </div>
              </div>
            } @else {
              <form class="form" (ngSubmit)="submit()" novalidate>
                <h3 class="h4">{{ m.review ? 'Modifier votre avis' : 'Donner votre avis' }}</h3>
                @if (m.verified_purchase) {
                  <p class="small verified">
                    ✓ Vous avez reçu ce produit : avis « Achat vérifié ».
                  </p>
                }
                <app-star-input [(value)]="rating" />
                @if (tried() && !rating()) {
                  <p class="rev-error small" role="alert">Choisissez une note de 1 à 5 étoiles.</p>
                }
                <label class="field-label" for="rev-comment">Votre commentaire (facultatif)</label>
                <textarea
                  class="textarea"
                  id="rev-comment"
                  name="comment"
                  rows="4"
                  [maxlength]="maxComment"
                  [(ngModel)]="comment"
                  placeholder="Qualité, taille, usage au quotidien… Restez courtois : les avis sont publics."
                ></textarea>
                <p class="small muted count">{{ comment().length }} / {{ maxComment }}</p>
                @if (formError(); as fe) {
                  <p class="notice notice-error small" role="alert">{{ fe }}</p>
                }
                <p class="small muted">
                  Publié sous le nom « {{ auth.customer()?.first_name }} {{ initial() }} »
                  @if (premoderation()) {
                    , après validation par la Boutique
                  }
                  .
                </p>
                <div class="actions">
                  <button type="submit" class="btn btn-primary" [disabled]="busy()">
                    {{
                      busy()
                        ? 'Envoi…'
                        : m.review
                          ? 'Enregistrer'
                          : premoderation()
                            ? 'Envoyer mon avis'
                            : 'Publier mon avis'
                    }}
                  </button>
                  @if (m.review) {
                    <button type="button" class="btn btn-ghost" (click)="editing.set(false)">
                      Annuler
                    </button>
                  }
                </div>
              </form>
            }
          }
        </div>
      </div>

      <!-- Liste -->
      @if ((summary()?.count ?? 0) > 0) {
        <div class="list-head">
          <p class="small muted" aria-live="polite">
            @if (ratingFilter(); as f) {
              Avis {{ f }} étoile{{ f > 1 ? 's' : '' }} ({{ total() }})
              <button type="button" class="link-btn" (click)="toggleFilter(f)">
                Tout afficher
              </button>
            } @else {
              {{ total() }} avis
            }
          </p>
          <label class="small sort">
            Trier
            <select class="select" [ngModel]="ordering()" (ngModelChange)="setOrdering($event)">
              <option value="recent">Les plus récents</option>
              <option value="best">Les mieux notés</option>
              <option value="worst">Les moins bien notés</option>
            </select>
          </label>
        </div>
        <ul class="list">
          @for (r of items(); track r.id) {
            <li class="item">
              <div class="item-head">
                <app-stars [value]="r.rating" [size]="15" />
                <strong>{{ r.author_name }}</strong>
                @if (r.author_badge) {
                  <span class="small muted">· {{ r.author_badge }}</span>
                }
                @if (r.verified_purchase) {
                  <span class="badge badge-plain badge-green">Achat vérifié</span>
                }
              </div>
              <p class="small muted date">
                {{ r.created_at | frDate: false }}{{ r.edited ? ' · modifié' : '' }}
              </p>
              @if (r.comment) {
                <p class="comment">{{ r.comment }}</p>
              }
              @if (r.reply; as rep) {
                <div class="reply">
                  <p class="small"><strong>Réponse de la Boutique INP-HB</strong></p>
                  <p class="small">{{ rep.text }}</p>
                </div>
              }
            </li>
          }
        </ul>
        @if (listError()) {
          <p class="notice notice-error small">Impossible de charger les avis.</p>
        }
        @if (hasMore()) {
          <button
            type="button"
            class="btn btn-secondary more"
            [disabled]="loadingList()"
            (click)="more()"
          >
            {{ loadingList() ? 'Chargement…' : 'Voir plus d’avis' }}
          </button>
        }
      }
    </section>
  `,
  styles: `
    .reviews {
      margin-top: 3.5rem;
      border-top: 1px solid var(--line);
      padding-top: 2rem;
    }
    .h3 {
      font-size: var(--fs-xl);
    }
    .h4 {
      font-size: var(--fs-md);
      margin: 0 0 0.375rem;
    }
    .top {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
      gap: clamp(1.5rem, 4vw, 3rem);
      align-items: start;
      margin-bottom: 1.5rem;
    }
    .score {
      display: flex;
      gap: 0.875rem;
      align-items: center;
      margin-bottom: 1rem;
    }
    .score p {
      margin: 0.125rem 0 0;
    }
    .avg {
      font-size: 2.75rem;
      font-weight: 800;
      line-height: 1;
      color: var(--ink);
    }
    .bars {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 0.25rem;
    }
    .bar-btn {
      width: 100%;
      display: grid;
      grid-template-columns: 2.5rem minmax(0, 1fr) 2rem;
      gap: 0.625rem;
      align-items: center;
      padding: 0.25rem 0.375rem;
      border: 0;
      border-radius: var(--r-sm);
      background: none;
      font: inherit;
      font-size: var(--fs-sm);
      cursor: pointer;
      color: var(--ink);
    }
    .bar-btn:hover:not(:disabled),
    .bar-btn.on {
      background: var(--green-soft);
    }
    .bar-btn:disabled {
      cursor: default;
      color: var(--muted);
    }
    .bar {
      height: 8px;
      border-radius: 4px;
      background: var(--surface);
      overflow: hidden;
    }
    .bar span {
      display: block;
      height: 100%;
      border-radius: 4px;
      background: var(--orange);
    }
    .bar-n {
      text-align: right;
      color: var(--muted);
    }
    .mine {
      padding: 1.25rem;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--white);
    }
    .form {
      display: grid;
      gap: 0.625rem;
    }
    textarea {
      width: 100%;
      resize: vertical;
    }
    .count {
      margin: -0.375rem 0 0;
      text-align: right;
    }
    .rev-error {
      margin: 0;
      color: var(--danger);
      font-weight: 600;
    }
    .verified {
      color: var(--green-strong);
      font-weight: 700;
      margin: 0;
    }
    .actions {
      display: flex;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
    .danger {
      color: var(--danger);
    }
    .my-card {
      display: grid;
      gap: 0.5rem;
    }
    .row-between {
      display: flex;
      justify-content: space-between;
      gap: 0.5rem;
      align-items: center;
    }
    .list-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
      flex-wrap: wrap;
      border-top: 1px solid var(--line);
      padding-top: 1rem;
    }
    .list-head p {
      margin: 0;
    }
    .sort {
      display: inline-flex;
      gap: 0.5rem;
      align-items: center;
    }
    .sort select {
      width: auto;
      min-height: 38px;
      padding-block: 0.25rem;
    }
    .link-btn {
      border: 0;
      background: none;
      padding: 0;
      font: inherit;
      color: var(--green);
      text-decoration: underline;
      cursor: pointer;
      margin-left: 0.25rem;
    }
    .list {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .item {
      padding: 1.125rem 0;
      border-bottom: 1px solid var(--line);
    }
    .item-head {
      display: flex;
      gap: 0.5rem;
      align-items: center;
      flex-wrap: wrap;
    }
    .date {
      margin: 0.25rem 0 0;
    }
    .comment {
      margin: 0.5rem 0 0;
      white-space: pre-line;
      overflow-wrap: anywhere;
    }
    .reply {
      margin-top: 0.75rem;
      padding: 0.625rem 0.875rem;
      border-left: 3px solid var(--green);
      background: var(--surface);
      border-radius: 0 var(--r-sm) var(--r-sm) 0;
    }
    .reply p {
      margin: 0;
      white-space: pre-line;
    }
    .reply p + p {
      margin-top: 0.25rem;
    }
    .more {
      margin-top: 1rem;
    }
    @media (max-width: 760px) {
      .top {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class ProductReviews {
  readonly slug = input.required<string>();
  readonly comingSoon = input(false);
  /** Nouvelle synthèse après publication (la fiche met à jour la note affichée en haut). */
  readonly ratingChange = output<RatingDistribution>();

  protected auth = inject(CustomerAuthService);
  private api = inject(ReviewService);
  private config = inject(AppConfigService);
  protected premoderation = computed(
    () => this.config.current()?.features.reviews_premoderation === true,
  );
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);

  protected readonly maxComment = MAX_COMMENT;
  protected readonly starsDesc = [5, 4, 3, 2, 1];
  protected summary = signal<RatingDistribution | null>(null);
  protected items = signal<PublicReview[]>([]);
  protected total = signal(0);
  protected page = signal(1);
  protected hasMore = signal(false);
  protected loadingList = signal(false);
  protected listError = signal(false);
  protected ordering = signal<ReviewOrdering>('recent');
  protected ratingFilter = signal<number | null>(null);

  protected mine = signal<MyReviewState | null>(null);
  protected editing = signal(false);
  protected rating = signal(0);
  protected comment = signal('');
  protected busy = signal(false);
  protected tried = signal(false);
  protected formError = signal<string | null>(null);

  protected initial = computed(() => {
    const last = this.auth.customer()?.last_name ?? '';
    return last ? `${last[0]}.` : '';
  });

  constructor() {
    effect(() => {
      this.slug();
      untracked(() => {
        this.ordering.set('recent');
        this.ratingFilter.set(null);
        this.load(1);
      });
    });
    effect(() => {
      const logged = this.auth.isAuthenticated();
      const slug = this.slug();
      untracked(() => {
        this.mine.set(null);
        this.editing.set(false);
        if (logged && !this.comingSoon()) {
          this.api.mine(slug).subscribe({
            next: (m) => this.setMine(m),
            error: () => this.setMine({ review: null, verified_purchase: false }),
          });
        }
      });
    });
  }

  protected fmt = formatRating;
  protected key(star: number): '5' | '4' | '3' | '2' | '1' {
    return String(star) as '5' | '4' | '3' | '2' | '1';
  }

  private load(page: number): void {
    this.loadingList.set(true);
    this.listError.set(false);
    this.api
      .list(this.slug(), { page, ordering: this.ordering(), rating: this.ratingFilter() })
      .subscribe({
        next: (r) => {
          this.summary.set(r.summary);
          this.items.update((cur) => (page === 1 ? r.results : [...cur, ...r.results]));
          this.total.set(r.count);
          this.page.set(page);
          this.hasMore.set(!!r.next);
          this.loadingList.set(false);
        },
        error: () => {
          this.listError.set(true);
          this.loadingList.set(false);
        },
      });
  }

  protected more(): void {
    this.load(this.page() + 1);
  }

  protected setOrdering(o: ReviewOrdering): void {
    this.ordering.set(o);
    this.load(1);
  }

  protected toggleFilter(star: number): void {
    this.ratingFilter.update((f) => (f === star ? null : star));
    this.load(1);
  }

  private setMine(m: MyReviewState): void {
    this.mine.set(m);
    this.rating.set(m.review?.rating ?? 0);
    this.comment.set(m.review?.comment ?? '');
  }

  protected startEdit(): void {
    const r = this.mine()?.review;
    this.rating.set(r?.rating ?? 0);
    this.comment.set(r?.comment ?? '');
    this.formError.set(null);
    this.editing.set(true);
  }

  protected submit(): void {
    this.tried.set(true);
    this.formError.set(null);
    if (!this.rating()) return;
    this.busy.set(true);
    const existed = !!this.mine()?.review;
    this.api.save(this.slug(), this.rating(), this.comment().trim()).subscribe({
      next: (m) => {
        this.busy.set(false);
        this.tried.set(false);
        this.editing.set(false);
        this.setMine(m);
        const status = m.review?.status;
        this.toast.show(
          status === 'pending'
            ? 'Merci ! Votre avis sera publié après validation par la Boutique.'
            : status === 'hidden'
              ? 'Avis modifié. Il reste non publié jusqu’à sa revue par la Boutique.'
              : existed
                ? 'Votre avis a été mis à jour.'
                : 'Merci ! Votre avis est publié.',
          'success',
        );
        this.refreshSummary();
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        const f = e.fieldErrors();
        this.formError.set((f['comment'] ?? f['rating'])?.join(' ') || e.message);
      },
    });
  }

  protected async remove(): Promise<void> {
    const ok = await this.confirm.ask(
      'Supprimer votre avis ?',
      'Votre note et votre commentaire seront retirés de la fiche produit.',
      'Supprimer',
      true,
    );
    if (!ok) return;
    this.busy.set(true);
    this.api.remove(this.slug()).subscribe({
      next: () => {
        this.busy.set(false);
        this.setMine({ review: null, verified_purchase: this.mine()?.verified_purchase ?? false });
        this.toast.show('Votre avis a été supprimé.', 'info');
        this.refreshSummary();
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        this.toast.show(e.message, 'error');
      },
    });
  }

  private refreshSummary(): void {
    this.ratingFilter.set(null);
    this.api.list(this.slug(), { page: 1, ordering: this.ordering() }).subscribe((r) => {
      this.summary.set(r.summary);
      this.items.set(r.results);
      this.total.set(r.count);
      this.page.set(1);
      this.hasMore.set(!!r.next);
      this.ratingChange.emit(r.summary);
    });
  }
}
