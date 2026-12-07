import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiError } from '../../core/api/api-error';
import {
  CustomerAuthService,
  CustomerOrderItem,
  CustomerOrderSummary,
} from '../../core/customer/customer-auth';
import { CartStore } from '../../core/services/cart.store';
import { CatalogService } from '../../core/services/public-api.service';
import { ProductImage } from '../../shared/ui/product-image';
import { ToastService } from '../../shared/ui/toast';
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
    ProductImage,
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
            <li class="order">
              <div class="top">
                <div class="main">
                  <a class="num ref" [routerLink]="['/commandes', o.public_reference]">{{
                    o.public_reference
                  }}</a>
                  <span class="small muted"
                    >{{ o.created_at | frDate }} · {{ o.items_count }} article{{
                      o.items_count > 1 ? 's' : ''
                    }}
                    ·
                    {{
                      o.fulfillment_method === 'delivery'
                        ? 'Livraison'
                        : o.pickup_point
                          ? 'Retrait : ' + o.pickup_point.name
                          : 'Retrait en boutique'
                    }}</span
                  >
                </div>
                <div class="side">
                  <app-order-status [status]="o.status" [label]="o.status_label" />
                  <app-payment-status
                    [status]="o.payment_status"
                    [label]="o.payment_status_label"
                  />
                </div>
              </div>

              <ul class="items" aria-label="Articles de la commande">
                @for (it of shown(o); track $index) {
                  <li class="item">
                    <div class="thumb">
                      <app-product-image [src]="it.image_url" [alt]="it.product_name" />
                      @if (it.quantity > 1) {
                        <span class="qty" aria-label="Quantité">×{{ it.quantity }}</span>
                      }
                    </div>
                    <div class="it-txt">
                      @if (it.product_slug) {
                        <a [routerLink]="['/produits', it.product_slug]" class="it-name">{{
                          it.product_name
                        }}</a>
                      } @else {
                        <span class="it-name">{{ it.product_name }}</span>
                      }
                      @if (it.variant_label) {
                        <span class="small muted">{{ it.variant_label }}</span>
                      }
                      @if (it.product_slug) {
                        <button
                          type="button"
                          class="link-btn small"
                          [disabled]="buying() === it.variant_id"
                          (click)="buyAgain(it.product_slug, it.variant_id)"
                        >
                          {{ buying() === it.variant_id ? 'Ajout…' : 'Racheter' }}
                        </button>
                      }
                    </div>
                  </li>
                }
                @if ((o.items?.length ?? 0) > limit && !expanded().has(o.public_reference)) {
                  <li class="more">
                    <button
                      type="button"
                      class="link-btn small"
                      (click)="expand(o.public_reference)"
                    >
                      + {{ o.items!.length - limit }} autre{{
                        o.items!.length - limit > 1 ? 's' : ''
                      }}
                    </button>
                  </li>
                }
              </ul>

              <div class="bottom">
                <span class="total"
                  >Total <strong>{{ o.total_xof | xof }}</strong></span
                >
                <a
                  class="btn btn-secondary btn-sm"
                  [routerLink]="['/commandes', o.public_reference]"
                  >Voir le détail</a
                >
              </div>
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
          « Racheter » ajoute l’article au panier au prix actuel. Une commande passée sans être
          connecté n’apparaît pas ici : retrouvez-la avec
          <a routerLink="/suivi">sa référence et votre téléphone</a>.
        </p>
      </app-state>
    </div>
  `,
  styles: `
    h1 {
      font-size: var(--fs-2xl);
    }
    .orders {
      list-style: none;
      margin: 0 0 1rem;
      padding: 0;
      display: grid;
      gap: 1rem;
    }
    .order {
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--white);
      overflow: hidden;
      transition:
        border-color 0.15s,
        box-shadow 0.15s;
    }
    .order:hover {
      border-color: var(--green);
      box-shadow: 0 10px 30px -22px rgba(21, 34, 27, 0.5);
    }
    .top {
      display: flex;
      justify-content: space-between;
      gap: 0.75rem;
      flex-wrap: wrap;
      padding: 1rem 1.25rem 0.75rem;
    }
    .main {
      display: grid;
      gap: 0.125rem;
    }
    .ref {
      font-weight: 800;
      font-size: var(--fs-lg);
      color: var(--ink);
      text-decoration: none;
    }
    .ref:hover {
      color: var(--green);
    }
    .side {
      display: flex;
      gap: 0.5rem;
      align-items: center;
      flex-wrap: wrap;
    }
    .items {
      list-style: none;
      margin: 0;
      padding: 0.25rem 1.25rem 1rem;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
      gap: 0.75rem;
    }
    .item {
      display: flex;
      gap: 0.75rem;
      align-items: center;
    }
    .thumb {
      position: relative;
      flex: none;
      width: 64px;
      height: 64px;
      border-radius: var(--r-sm);
      overflow: hidden;
      background: var(--surface);
      border: 1px solid var(--line);
    }
    .qty {
      position: absolute;
      right: 2px;
      bottom: 2px;
      background: var(--ink);
      color: var(--white);
      font-size: 0.6875rem;
      font-weight: 800;
      padding: 0 0.3rem;
      border-radius: 999px;
    }
    .it-txt {
      display: grid;
      gap: 0.0625rem;
      min-width: 0;
      justify-items: start;
    }
    .it-name {
      font-weight: 700;
      color: var(--ink);
      text-decoration: none;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      max-width: 100%;
    }
    a.it-name:hover {
      color: var(--green);
    }
    .more {
      display: flex;
      align-items: center;
    }
    .bottom {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.75rem;
      padding: 0.75rem 1.25rem;
      border-top: 1px solid var(--line);
      background: var(--surface);
    }
    .total strong {
      font-size: var(--fs-lg);
      margin-left: 0.25rem;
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
  private catalog = inject(CatalogService);
  private cart = inject(CartStore);
  private toast = inject(ToastService);
  protected list = signal<Paginated<CustomerOrderSummary> | null>(null);
  protected loading = signal(true);
  protected error = signal<ApiError | null>(null);
  protected page = signal(1);
  protected buying = signal<number | null>(null);
  protected expanded = signal(new Set<string>());
  protected readonly limit = 4;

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

  protected shown(o: CustomerOrderSummary): CustomerOrderItem[] {
    const items = o.items ?? [];
    return this.expanded().has(o.public_reference) ? items : items.slice(0, this.limit);
  }

  protected expand(ref: string): void {
    this.expanded.update((s) => new Set(s).add(ref));
  }

  protected go(p: number): void {
    this.page.set(Math.max(1, p));
    this.load();
  }

  /** Rachat : prix et disponibilité relus sur la fiche actuelle, jamais ceux de l'ancienne commande. */
  protected buyAgain(slug: string, variantId: number): void {
    this.buying.set(variantId);
    this.catalog.product(slug).subscribe({
      next: (p) => {
        this.buying.set(null);
        const v = p.variants.find((x) => x.id === variantId);
        if (!v || v.max_orderable_quantity === 0) {
          this.toast.show(
            'Ce choix n’est plus disponible. Ouvrez la fiche pour en choisir un autre.',
            'info',
          );
          return;
        }
        const added = this.cart.add(p, v, 1);
        this.toast.show(
          added
            ? `${p.name} (${v.label}) ajouté au panier au prix actuel.`
            : 'Quantité maximale déjà dans votre panier.',
          added ? 'success' : 'info',
        );
      },
      error: (e: ApiError) => {
        this.buying.set(null);
        this.toast.show(e.status === 404 ? 'Ce produit n’est plus en vente.' : e.message, 'error');
      },
    });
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
