import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiError } from '../../core/api/api-error';
import {
  CustomerAuthService,
  CustomerOffer,
  PurchaseHistory,
} from '../../core/customer/customer-auth';
import { CartStore } from '../../core/services/cart.store';
import { CatalogService } from '../../core/services/public-api.service';
import { FrDatePipe, XofPipe, formatXof } from '../../shared/ui/format';
import { ProductImage } from '../../shared/ui/product-image';
import { StateView } from '../../shared/ui/state-view';
import { ToastService } from '../../shared/ui/toast';

const MONTHS = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
];

/** Navigation commune de l'espace client. */
@Component({
  selector: 'app-account-nav',
  imports: [RouterLink],
  template: `
    <nav class="acc-nav" aria-label="Espace client">
      <a routerLink="/compte" [class.on]="active() === 'compte'">Mon compte</a>
      <a routerLink="/commandes" [class.on]="active() === 'commandes'">Mes commandes</a>
      <a routerLink="/compte/historique" [class.on]="active() === 'historique'">Mon historique</a>
      <a routerLink="/compte/avantages" [class.on]="active() === 'avantages'">Mes avantages</a>
    </nav>
  `,
  styles: `
    .acc-nav {
      display: flex;
      gap: 0.5rem;
      flex-wrap: wrap;
      margin-bottom: 1.5rem;
    }
    a {
      padding: 0.5rem 0.875rem;
      border: 1.5px solid var(--line);
      border-radius: 999px;
      color: var(--ink);
      text-decoration: none;
      font-weight: 700;
      font-size: var(--fs-sm);
    }
    a:hover {
      border-color: var(--green);
    }
    a.on {
      background: var(--green);
      border-color: var(--green);
      color: var(--white);
    }
  `,
})
export class AccountNav {
  readonly active = input<'compte' | 'commandes' | 'historique' | 'avantages'>('compte');
}

@Component({
  selector: 'app-purchase-history',
  imports: [RouterLink, XofPipe, FrDatePipe, ProductImage, StateView, AccountNav],
  template: `
    <div class="container page">
      <h1>Mon historique</h1>
      <app-account-nav active="historique" />
      <app-state
        [loading]="loading()"
        [error]="error()"
        [empty]="!!h() && h()!.orders_count === 0 && h()!.cancelled_orders_count === 0"
        emptyText="Vous n’avez pas encore commandé avec ce compte."
        (retry)="load()"
      >
        <a empty-action routerLink="/boutique" class="btn btn-primary btn-sm"
          >Découvrir la boutique</a
        >
        @if (h(); as h) {
          <section class="kpis" aria-label="En résumé">
            <div class="kpi">
              <span class="k">Commandes</span><strong class="num">{{ h.orders_count }}</strong
              ><span class="n"
                >dont {{ h.collected_orders_count }} retirée{{
                  h.collected_orders_count > 1 ? 's' : ''
                }}</span
              >
            </div>
            <div class="kpi">
              <span class="k">Montant commandé</span
              ><strong class="num">{{ h.total_ordered_xof | xof }}</strong
              ><span class="n">hors commandes annulées</span>
            </div>
            <div class="kpi save">
              <span class="k">Économies réalisées</span
              ><strong class="num">{{ h.savings_xof | xof }}</strong
              ><span class="n">grâce aux codes promo</span>
            </div>
            <div class="kpi">
              <span class="k">Panier moyen</span
              ><strong class="num">{{ h.average_order_xof | xof }}</strong>
              @if (h.first_order_at) {
                <span class="n">client depuis le {{ h.first_order_at | frDate: false }}</span>
              }
            </div>
          </section>

          @if (h.loyalty.next_reward; as r) {
            <section class="panel loyalty" aria-labelledby="loy">
              <h2 id="loy">Programme fidélité</h2>
              <p>{{ r.label }}</p>
              <div
                class="bar"
                role="progressbar"
                [attr.aria-valuenow]="h.loyalty.collected_orders"
                aria-valuemin="0"
                [attr.aria-valuemax]="r.required"
                [attr.aria-label]="
                  'Commandes retirées : ' + h.loyalty.collected_orders + ' sur ' + r.required
                "
              >
                <span [style.width.%]="(h.loyalty.collected_orders / r.required) * 100"></span>
              </div>
              <p class="small muted">
                {{ h.loyalty.collected_orders }} / {{ r.required }} commandes retirées — encore
                {{ r.remaining }} pour débloquer cet avantage.
              </p>
            </section>
          } @else if (h.collected_orders_count > 0) {
            <p class="notice notice-success">
              Vous avez débloqué tous les avantages fidélité disponibles.
              <a routerLink="/compte/avantages">Voir mes avantages</a>
            </p>
          }

          <div class="cols">
            <section class="panel" aria-labelledby="mois">
              <h2 id="mois">Mes achats sur 12 mois</h2>
              <div class="months" role="list">
                @for (m of h.monthly; track m.month) {
                  <div
                    class="m"
                    role="listitem"
                    [attr.aria-label]="
                      monthLabel(m.month) + ' : ' + m.orders + ' commande(s), ' + money(m.total_xof)
                    "
                  >
                    <span class="col" aria-hidden="true"
                      ><span
                        [style.height.%]="maxMonth() ? (m.total_xof / maxMonth()) * 100 : 0"
                        [class.zero]="!m.total_xof"
                      ></span
                    ></span>
                    <span class="lbl" aria-hidden="true">{{ monthLabel(m.month) }}</span>
                  </div>
                }
              </div>
            </section>
            <section class="panel" aria-labelledby="cats">
              <h2 id="cats">Par catégorie</h2>
              <ul class="cats">
                @for (c of h.categories; track c.name) {
                  <li>
                    <span>{{ c.name }}</span
                    ><span class="muted small"
                      >{{ c.quantity }} article{{ c.quantity > 1 ? 's' : '' }}</span
                    ><strong class="num">{{ c.total_xof | xof }}</strong>
                  </li>
                }
              </ul>
            </section>
          </div>

          <section aria-labelledby="prods">
            <h2 id="prods" class="h2">Les produits que j’ai achetés</h2>
            <ul class="prods">
              @for (p of h.products; track p.variant_id) {
                <li class="prod">
                  <div class="img">
                    <app-product-image [src]="p.image_url" [alt]="p.product_name" />
                  </div>
                  <div class="info">
                    @if (p.product_slug) {
                      <a [routerLink]="['/produits', p.product_slug]" class="name">{{
                        p.product_name
                      }}</a>
                    } @else {
                      <span class="name">{{ p.product_name }}</span>
                    }
                    <span class="small muted"
                      >{{ p.variant_label }} — {{ p.quantity }} acheté{{
                        p.quantity > 1 ? 's' : ''
                      }}
                      en {{ p.orders_count }} commande{{ p.orders_count > 1 ? 's' : '' }}</span
                    >
                    <span class="small muted"
                      >Dernier achat le {{ p.last_purchased_at | frDate: false }} —
                      {{ p.total_xof | xof }} au total</span
                    >
                  </div>
                  @if (p.still_available && p.product_slug) {
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm"
                      [disabled]="buying() === p.variant_id"
                      (click)="buyAgain(p.product_slug, p.variant_id)"
                    >
                      @if (buying() === p.variant_id) {
                        <span class="spinner" aria-hidden="true"></span>
                      }
                      Racheter
                    </button>
                  } @else {
                    <span class="small muted">Plus disponible</span>
                  }
                </li>
              }
            </ul>
          </section>
          @if (h.cancelled_orders_count) {
            <p class="small muted">
              {{ h.cancelled_orders_count }} commande(s) annulée(s) ne sont pas comptées.
            </p>
          }
          <p class="small muted">
            Le paiement en ligne n’étant pas encore activé, les montants sont ceux des commandes,
            pas des paiements encaissés.
          </p>
        }
      </app-state>
    </div>
  `,
  styles: `
    h1 {
      font-size: var(--fs-2xl);
    }
    h2 {
      font-size: var(--fs-lg);
      margin: 0 0 0.75rem;
    }
    .h2 {
      margin-top: 2rem;
    }
    .kpis {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      gap: 0.75rem;
      margin-bottom: 1.25rem;
    }
    .kpi {
      display: grid;
      gap: 0.125rem;
      padding: 1rem;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
    }
    .kpi .k {
      font-size: var(--fs-sm);
      color: var(--muted);
      font-weight: 600;
    }
    .kpi strong {
      font-size: 1.5rem;
      font-weight: 800;
    }
    .kpi .n {
      font-size: var(--fs-xs);
      color: var(--muted);
    }
    .kpi.save {
      border-left: 4px solid var(--orange);
    }
    .loyalty {
      margin-bottom: 1.25rem;
      border-left: 4px solid var(--green);
    }
    .loyalty p {
      margin: 0 0 0.5rem;
    }
    .bar {
      height: 10px;
      border-radius: 999px;
      background: var(--surface);
      overflow: hidden;
      margin-bottom: 0.5rem;
    }
    .bar span {
      display: block;
      height: 100%;
      background: var(--green);
      border-radius: 999px;
    }
    .cols {
      display: grid;
      grid-template-columns: 1.4fr 1fr;
      gap: 1rem;
    }
    .months {
      display: grid;
      grid-template-columns: repeat(12, 1fr);
      gap: 0.375rem;
      align-items: end;
      height: 160px;
    }
    .m {
      display: grid;
      grid-template-rows: 1fr auto;
      height: 100%;
      gap: 0.25rem;
    }
    .col {
      display: flex;
      align-items: flex-end;
      background: var(--surface);
      border-radius: 4px;
    }
    .col span {
      display: block;
      width: 100%;
      background: var(--green);
      border-radius: 4px;
      min-height: 2px;
    }
    .col span.zero {
      background: transparent;
    }
    .lbl {
      font-size: 0.6875rem;
      color: var(--muted);
      text-align: center;
    }
    .cats {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 0.5rem;
    }
    .cats li {
      display: grid;
      grid-template-columns: 1fr auto auto;
      gap: 0.75rem;
      align-items: baseline;
    }
    .prods {
      list-style: none;
      margin: 0;
      padding: 0;
      border-top: 1px solid var(--line);
    }
    .prod {
      display: grid;
      grid-template-columns: 64px 1fr auto;
      gap: 1rem;
      align-items: center;
      padding: 0.75rem 0;
      border-bottom: 1px solid var(--line);
    }
    .img {
      border-radius: var(--r-sm);
      overflow: hidden;
      border: 1px solid var(--line);
    }
    .info {
      display: grid;
      gap: 0.125rem;
    }
    .name {
      font-weight: 700;
      color: var(--ink);
      text-decoration: none;
    }
    a.name:hover {
      color: var(--green);
    }
    @media (max-width: 760px) {
      .cols {
        grid-template-columns: 1fr;
      }
      .prod {
        grid-template-columns: 56px 1fr;
      }
      .prod > :last-child {
        grid-column: 2;
        justify-self: start;
      }
    }
  `,
})
export class PurchaseHistoryPage {
  private auth = inject(CustomerAuthService);
  private catalog = inject(CatalogService);
  private cart = inject(CartStore);
  private toast = inject(ToastService);

  protected h = signal<PurchaseHistory | null>(null);
  protected loading = signal(true);
  protected error = signal<ApiError | null>(null);
  protected buying = signal<number | null>(null);
  protected maxMonth = computed(() =>
    Math.max(0, ...(this.h()?.monthly ?? []).map((m) => m.total_xof)),
  );

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.auth.history().subscribe({
      next: (h) => {
        this.h.set(h);
        this.loading.set(false);
      },
      error: (e: ApiError) => {
        this.error.set(e);
        this.loading.set(false);
      },
    });
  }

  protected monthLabel(key: string): string {
    return MONTHS[Number(key.slice(5, 7)) - 1] ?? key;
  }

  protected money(v: number): string {
    return formatXof(v);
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
  selector: 'app-offers',
  imports: [XofPipe, FrDatePipe, StateView, AccountNav],
  template: `
    <div class="container page">
      <h1>Mes avantages</h1>
      <app-account-nav active="avantages" />
      <p class="muted intro">
        Les codes marqués « Membres » sont réservés aux clients connectés : ils ne fonctionnent pas
        lors d’une commande sans compte.
      </p>
      <app-state
        [loading]="loading()"
        [error]="error()"
        [empty]="offers().length === 0"
        emptyText="Aucun avantage n’est proposé pour le moment."
        (retry)="load()"
      >
        <ul class="offers">
          @for (o of offers(); track o.code) {
            <li class="offer" [class]="'offer ' + o.state">
              <div class="value" aria-hidden="true">
                {{ o.discount_type === 'percent' ? '−' + o.value + ' %' : '−' + money(o.value) }}
              </div>
              <div class="body">
                <div class="row">
                  <strong>{{ o.label }}</strong>
                  @if (o.exclusive) {
                    <span class="badge badge-plain badge-green">Membres</span>
                  }
                </div>
                <p class="small muted">
                  @if (o.min_subtotal_xof) {
                    Dès {{ o.min_subtotal_xof | xof }} d’achats.
                  }
                  @if (o.max_discount_xof && o.discount_type === 'percent') {
                    Remise plafonnée à {{ o.max_discount_xof | xof }}.
                  }
                  @if (o.valid_until) {
                    Valable jusqu’au {{ o.valid_until | frDate: false }}.
                  }
                </p>
                @if (o.progress; as pr) {
                  <div
                    class="bar"
                    role="progressbar"
                    [attr.aria-valuenow]="pr.done"
                    aria-valuemin="0"
                    [attr.aria-valuemax]="pr.required"
                    [attr.aria-label]="'Progression : ' + pr.done + ' sur ' + pr.required"
                  >
                    <span [style.width.%]="(pr.done / pr.required) * 100"></span>
                  </div>
                }
                @if (o.message) {
                  <p class="small state-msg">{{ o.message }}</p>
                }
              </div>
              <div class="action">
                @switch (o.state) {
                  @case ('available') {
                    <span class="code num">{{ o.code }}</span>
                    <button type="button" class="btn btn-primary btn-sm" (click)="use(o)">
                      {{ cart.promoCode() === o.code ? 'Code dans le panier' : 'Utiliser' }}
                    </button>
                  }
                  @case ('used') {
                    <span class="badge badge-grey">Déjà utilisé</span>
                  }
                  @case ('locked') {
                    <span class="badge badge-orange">À débloquer</span>
                  }
                  @default {
                    <span class="badge badge-grey">Non éligible</span>
                  }
                }
              </div>
            </li>
          }
        </ul>
      </app-state>
    </div>
  `,
  styles: `
    h1 {
      font-size: var(--fs-2xl);
    }
    .intro {
      margin: -0.5rem 0 1.25rem;
      max-width: 70ch;
    }
    .offers {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 0.75rem;
    }
    .offer {
      display: grid;
      grid-template-columns: 110px 1fr auto;
      gap: 1rem;
      align-items: center;
      padding: 1rem;
      border: 1.5px dashed var(--line-strong);
      border-radius: var(--r-md);
    }
    .offer.available {
      border-color: var(--green);
      border-style: solid;
    }
    .offer.used,
    .offer.not_eligible {
      opacity: 0.7;
    }
    .value {
      font-size: 1.5rem;
      font-weight: 800;
      color: var(--green-strong);
      text-align: center;
    }
    .offer.locked .value {
      color: var(--orange-ink);
    }
    .body p {
      margin: 0.25rem 0 0;
    }
    .action {
      display: grid;
      gap: 0.375rem;
      justify-items: end;
    }
    .code {
      font-weight: 800;
      letter-spacing: 0.08em;
      padding: 0.25rem 0.5rem;
      border: 1.5px dashed var(--green);
      border-radius: var(--r-sm);
    }
    .bar {
      height: 8px;
      border-radius: 999px;
      background: var(--surface);
      overflow: hidden;
      margin-top: 0.5rem;
      max-width: 320px;
    }
    .bar span {
      display: block;
      height: 100%;
      background: var(--orange);
    }
    .state-msg {
      color: var(--orange-ink);
    }
    @media (max-width: 640px) {
      .offer {
        grid-template-columns: 1fr;
      }
      .value {
        text-align: left;
      }
      .action {
        justify-items: start;
      }
    }
  `,
})
export class OffersPage {
  private auth = inject(CustomerAuthService);
  protected cart = inject(CartStore);
  private toast = inject(ToastService);
  protected offers = signal<CustomerOffer[]>([]);
  protected loading = signal(true);
  protected error = signal<ApiError | null>(null);

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    const order = { available: 0, locked: 1, not_eligible: 2, used: 3 };
    this.auth.offers().subscribe({
      next: (o) => {
        this.offers.set([...o].sort((a, b) => order[a.state] - order[b.state]));
        this.loading.set(false);
      },
      error: (e: ApiError) => {
        this.error.set(e);
        this.loading.set(false);
      },
    });
  }

  protected money(v: number): string {
    return formatXof(v);
  }

  /** Le code est préparé dans le panier ; le serveur le vérifie à la prochaine validation. */
  protected use(o: CustomerOffer): void {
    this.cart.applyPromo(o.code);
    this.toast.show(
      this.cart.isEmpty()
        ? `Code ${o.code} enregistré : il s’appliquera à votre prochain panier.`
        : `Code ${o.code} ajouté à votre panier.`,
    );
  }
}