import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiError } from '../../core/api/api-error';
import { CustomerAuthService, CustomerOrderSummary } from '../../core/customer/customer-auth';
import { OrderConfirmation, Paginated } from '../../core/models/api.models';
import { FrDatePipe, XofPipe } from '../../shared/ui/format';
import { OrderStatusBadge, PaymentStatusBadge } from '../../shared/ui/order-badges';
import { StateView } from '../../shared/ui/state-view';
import { OrderView } from '../order-view';
import { AccountNav } from './history-pages';

@Component({
  selector: 'app-my-orders',
  imports: [
    RouterLink,
    XofPipe,
    FrDatePipe,
    StateView,
    OrderStatusBadge,
    PaymentStatusBadge,
    AccountNav,
  ],
  template: `
    <div class="container page">
      <h1 class="h1-orders">Mes commandes</h1>
      <app-account-nav active="commandes" />
      <app-state
        [loading]="loading()"
        [error]="error()"
        [empty]="!!list() && list()!.results.length === 0"
        emptyText="Vous n’avez pas encore passé de commande avec ce compte."
        (retry)="load()"
      >
        <a empty-action routerLink="/boutique" class="btn btn-primary btn-sm"
          >Découvrir la boutique</a
        >
        <ul class="orders">
          @for (o of list()?.results ?? []; track o.public_reference) {
            <li>
              <a class="order" [routerLink]="['/commandes', o.public_reference]">
                <div class="main">
                  <strong class="num">{{ o.public_reference }}</strong>
                  <span class="small muted"
                    >{{ o.created_at | frDate }} — {{ o.items_count }} article{{
                      o.items_count > 1 ? 's' : ''
                    }}</span
                  >
                  @if (o.pickup_point) {
                    <span class="small muted">{{ o.pickup_point.name }}</span>
                  }
                </div>
                <div class="side">
                  <span class="price">{{ o.total_xof | xof }}</span>
                  <app-order-status [status]="o.status" [label]="o.status_label" />
                  <app-payment-status
                    [status]="o.payment_status"
                    [label]="o.payment_status_label"
                  />
                </div>
              </a>
            </li>
          }
        </ul>
        @if (list()?.next || list()?.previous) {
          <nav class="pager" aria-label="Pagination">
            <button
              type="button"
              class="btn btn-sm"
              [disabled]="!list()?.previous"
              (click)="go(page() - 1)"
            >
              Précédent
            </button>
            <span class="small">Page {{ page() }}</span>
            <button
              type="button"
              class="btn btn-sm"
              [disabled]="!list()?.next"
              (click)="go(page() + 1)"
            >
              Suivant
            </button>
          </nav>
        }
        <p class="small muted">
          Une commande passée sans être connecté n’apparaît pas ici : retrouvez-la avec
          <a routerLink="/suivi">sa référence et votre téléphone</a>.
        </p>
      </app-state>
    </div>
  `,
  styles: `
    .head {
      margin-bottom: 1.25rem;
    }
    h1 {
      font-size: var(--fs-2xl);
    }
    .link {
      font-weight: 700;
    }
    .orders {
      list-style: none;
      margin: 0 0 1rem;
      padding: 0;
      display: grid;
      gap: 0.75rem;
    }
    .order {
      display: flex;
      justify-content: space-between;
      gap: 1rem;
      flex-wrap: wrap;
      padding: 1rem 1.25rem;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      color: var(--ink);
      text-decoration: none;
      transition: border-color 0.15s;
    }
    .order:hover {
      border-color: var(--green);
    }
    .main {
      display: grid;
      gap: 0.125rem;
    }
    .side {
      display: flex;
      gap: 0.5rem;
      align-items: center;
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
export class MyOrdersPage {
  private auth = inject(CustomerAuthService);
  protected list = signal<Paginated<CustomerOrderSummary> | null>(null);
  protected loading = signal(true);
  protected error = signal<ApiError | null>(null);
  protected page = signal(1);

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.auth.orders(this.page()).subscribe({
      next: (r) => {
        this.list.set(r);
        this.loading.set(false);
      },
      error: (e: ApiError) => {
        this.error.set(e);
        this.loading.set(false);
      },
    });
  }

  protected go(p: number): void {
    this.page.set(Math.max(1, p));
    this.load();
  }
}

@Component({
  selector: 'app-my-order',
  imports: [RouterLink, StateView, OrderView],
  template: `
    <div class="container page">
      <p class="small"><a routerLink="/commandes">← Mes commandes</a></p>
      <h1>
        Commande <span class="num">{{ reference() }}</span>
      </h1>
      <app-state [loading]="loading()" [error]="notFound() ? null : error()" (retry)="load()">
        @if (notFound()) {
          <p class="notice notice-warn">Cette commande n’est pas rattachée à votre compte.</p>
        } @else if (order(); as o) {
          <app-order-view [order]="o" />
        }
      </app-state>
    </div>
  `,
  styles: `
    h1 {
      font-size: var(--fs-2xl);
    }
  `,
})
export class MyOrderPage {
  readonly reference = input.required<string>();
  private auth = inject(CustomerAuthService);
  protected order = signal<OrderConfirmation | null>(null);
  protected loading = signal(true);
  protected error = signal<ApiError | null>(null);
  protected notFound = computed(() => this.error()?.status === 404);

  constructor() {
    effect(() => {
      this.reference();
      untracked(() => this.load());
    });
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.auth.order(this.reference()).subscribe({
      next: (o) => {
        this.order.set(o);
        this.loading.set(false);
      },
      error: (e: ApiError) => {
        this.error.set(e);
        this.loading.set(false);
      },
    });
  }
}