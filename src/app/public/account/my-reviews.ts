import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiError } from '../../core/api/api-error';
import { MyReview } from '../../core/models/api.models';
import { ReviewService } from '../../core/services/reviews.service';
import { FrDatePipe } from '../../shared/ui/format';
import { StateView } from '../../shared/ui/state-view';
import { Stars } from '../../shared/ui/stars';
import { AccountNav } from './history-pages';

/** Mes avis : statut (en attente, publié, non publié avec motif) et réponse de la Boutique. */
@Component({
  selector: 'app-my-reviews',
  imports: [RouterLink, FrDatePipe, StateView, Stars, AccountNav],
  template: `
    <div class="container page">
      <h1>Mes avis</h1>
      <app-account-nav active="avis" />
      <app-state
        [loading]="loading()"
        [error]="error()"
        [empty]="!!list() && list()!.length === 0"
        emptyText="Vous n’avez pas encore donné d’avis. Notez les produits depuis leur fiche."
        (retry)="load()"
      >
        <a empty-action routerLink="/boutique" class="btn btn-primary btn-sm">Voir la boutique</a>
        <ul class="list">
          @for (r of list() ?? []; track r.id) {
            <li class="item">
              <div class="head">
                <a [routerLink]="['/produits', r.product.slug]" fragment="avis" class="name">{{
                  r.product.name
                }}</a>
                @if (r.status === 'hidden') {
                  <span class="badge badge-plain badge-orange">Non publié</span>
                } @else if (r.status === 'pending') {
                  <span class="badge badge-plain badge-blue">En attente de validation</span>
                } @else {
                  <span class="badge badge-plain badge-green">Publié</span>
                }
              </div>
              <p class="meta small muted">
                <app-stars [value]="r.rating" [size]="15" />
                {{ r.updated_at | frDate: false }}
                @if (r.verified_purchase) {
                  · Achat vérifié
                }
              </p>
              @if (r.comment) {
                <p class="comment">{{ r.comment }}</p>
              }
              @if (r.status === 'hidden' && r.moderation_reason) {
                <p class="notice notice-warn small">
                  Non publié par la Boutique : {{ r.moderation_reason }}. Modifiez votre avis depuis
                  la fiche du produit : il sera relu à nouveau.
                </p>
              }
              @if (r.reply; as rep) {
                <div class="reply small">
                  <strong>Réponse de la Boutique INP-HB</strong>
                  <p>{{ rep.text }}</p>
                </div>
              }
            </li>
          }
        </ul>
      </app-state>
    </div>
  `,
  styles: `
    .list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 0.75rem;
      max-width: 760px;
    }
    .item {
      padding: 1rem 1.125rem;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--white);
    }
    .head {
      display: flex;
      justify-content: space-between;
      gap: 0.75rem;
      align-items: center;
    }
    .name {
      font-weight: 700;
      color: var(--ink);
    }
    .meta {
      display: flex;
      gap: 0.5rem;
      align-items: center;
      margin: 0.375rem 0 0;
    }
    .comment {
      margin: 0.5rem 0 0;
      white-space: pre-line;
      overflow-wrap: anywhere;
    }
    .notice {
      margin: 0.75rem 0 0;
    }
    .reply {
      margin-top: 0.75rem;
      padding: 0.625rem 0.875rem;
      border-left: 3px solid var(--green);
      background: var(--surface);
    }
    .reply p {
      margin: 0.25rem 0 0;
      white-space: pre-line;
    }
  `,
})
export class MyReviewsPage {
  private api = inject(ReviewService);
  protected loading = signal(true);
  protected error = signal<ApiError | null>(null);
  protected list = signal<MyReview[] | null>(null);

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.myReviews().subscribe({
      next: (l) => {
        this.list.set(l);
        this.loading.set(false);
      },
      error: (e: ApiError) => {
        this.error.set(e);
        this.loading.set(false);
      },
    });
  }
}
