import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AdminApiService } from '../core/admin/admin-api.service';
import { ApiError } from '../core/api/api-error';
import { AdminCustomerDetail, AdminCustomerRow } from '../core/models/admin.models';
import { Paginated } from '../core/models/api.models';
import { FrDatePipe, XofPipe, formatXof } from '../shared/ui/format';
import { OrderStatusBadge, PaymentStatusBadge } from '../shared/ui/order-badges';
import { StateView } from '../shared/ui/state-view';
import { BarItem, Bars } from './admin-shared';

const SORTS = [
  { value: '-last_order_at', label: 'Dernière commande' },
  { value: '-total_ordered_xof', label: 'Montant commandé' },
  { value: '-date_joined', label: 'Inscription récente' },
];

@Component({
  selector: 'app-admin-customers',
  imports: [RouterLink, XofPipe, FrDatePipe, StateView],
  template: `
    <h1 class="h1">Clients</h1>
    <p class="small muted intro">
      Clients ayant créé un compte. Les achats sans compte n’apparaissent pas ici : ils restent
      visibles dans les commandes.
    </p>

    <form
      class="filters"
      (submit)="$event.preventDefault(); search.set(q.value.trim()); page.set(1); load()"
    >
      <div class="field grow">
        <label for="cq">Recherche</label
        ><input #q id="cq" class="input" type="search" placeholder="Nom, e-mail ou téléphone" />
      </div>
      <div class="field">
        <label for="co">Trier par</label>
        <select
          id="co"
          class="select"
          (change)="ordering.set($any($event.target).value); page.set(1); load()"
        >
          @for (s of sorts; track s.value) {
            <option [value]="s.value">{{ s.label }}</option>
          }
        </select>
      </div>
      <button type="submit" class="btn btn-secondary btn-sm">Rechercher</button>
    </form>

    <app-state
      [loading]="loading()"
      [error]="error()"
      [empty]="!!list() && list()!.results.length === 0"
      emptyText="Aucun client ne correspond."
      (retry)="load()"
    >
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>Client</th>
              <th>Contact</th>
              <th>Inscrit le</th>
              <th class="r">Commandes</th>
              <th class="r">Montant commandé</th>
              <th class="r">Économies</th>
              <th>Dernière commande</th>
            </tr>
          </thead>
          <tbody>
            @for (c of list()?.results ?? []; track c.id) {
              <tr>
                <td>
                  <a [routerLink]="['/admin/clients', c.id]"
                    ><strong>{{ c.first_name }} {{ c.last_name }}</strong></a
                  >
                </td>
                <td class="small">{{ c.email }}<br />{{ c.phone }}</td>
                <td class="nowrap">{{ c.date_joined | frDate: false }}</td>
                <td class="r num">
                  {{ c.orders_count }}
                  <span class="muted small">({{ c.collected_orders_count }} retirées)</span>
                </td>
                <td class="r num">{{ c.total_ordered_xof | xof }}</td>
                <td class="r num">{{ c.savings_xof | xof }}</td>
                <td class="nowrap">{{ c.last_order_at | frDate: false }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      @if (list()?.next || list()?.previous) {
        <nav class="pager" aria-label="Pagination">
          <button
            type="button"
            class="btn btn-sm"
            [disabled]="!list()?.previous"
            (click)="page.set(page() - 1); load()"
          >
            Précédent
          </button>
          <span class="small">Page {{ page() }}</span>
          <button
            type="button"
            class="btn btn-sm"
            [disabled]="!list()?.next"
            (click)="page.set(page() + 1); load()"
          >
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
    .pager {
      display: flex;
      justify-content: center;
      gap: 1rem;
      align-items: center;
      margin: 1rem 0;
    }
  `,
})
export class CustomersPage {
  private api = inject(AdminApiService);
  protected sorts = SORTS;
  protected list = signal<Paginated<AdminCustomerRow> | null>(null);
  protected loading = signal(true);
  protected error = signal<ApiError | null>(null);
  protected search = signal('');
  protected ordering = signal(SORTS[0].value);
  protected page = signal(1);

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .customers({
        search: this.search(),
        ordering: this.ordering(),
        page: this.page(),
        page_size: 25,
      })
      .subscribe({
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
}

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

@Component({
  selector: 'app-admin-customer',
  imports: [RouterLink, XofPipe, FrDatePipe, StateView, Bars, OrderStatusBadge, PaymentStatusBadge],
  template: `
    <p class="small"><a routerLink="/admin/clients">← Clients</a></p>
    <app-state [loading]="loading()" [error]="error()" (retry)="load()">
      @if (data(); as d) {
        @let c = d.customer;
        @let h = d.history;
        <div class="row-between head">
          <div>
            <h1 class="h1">{{ c.first_name }} {{ c.last_name }}</h1>
            <p class="muted">
              {{ c.email }} — {{ c.phone }}
              @if (c.date_joined) {
                — inscrit le {{ c.date_joined | frDate: false }}
              }
            </p>
          </div>
          <div class="badges">
            @if (c.marketing_consent) {
              <span class="badge badge-green">Accepte les offres</span>
            } @else {
              <span class="badge badge-grey">Pas d’offres commerciales</span>
            }
          </div>
        </div>

        <div class="kpis">
          <div class="kpi">
            <span class="k">Commandes</span><strong class="num">{{ h.orders_count }}</strong
            ><span class="n"
              >{{ h.collected_orders_count }} retirées,
              {{ h.cancelled_orders_count }} annulées</span
            >
          </div>
          <div class="kpi">
            <span class="k">Montant commandé</span
            ><strong class="num">{{ h.total_ordered_xof | xof }}</strong
            ><span class="n">dont {{ h.total_collected_xof | xof }} retiré</span>
          </div>
          <div class="kpi">
            <span class="k">Panier moyen</span
            ><strong class="num">{{ h.average_order_xof | xof }}</strong>
          </div>
          <div class="kpi">
            <span class="k">Remises reçues</span
            ><strong class="num">{{ h.savings_xof | xof }}</strong
            ><span class="n">
              @if (h.promo_codes_used.length) {
                {{ h.promo_codes_used.join(', ') }}
              } @else {
                aucun code utilisé
              }
            </span>
          </div>
        </div>

        <div class="cols">
          <section class="panel">
            <h2 class="h2">Montant commandé par mois</h2>
            <app-bars [items]="monthly()" emptyText="Aucune commande sur 12 mois." />
          </section>
          <section class="panel">
            <h2 class="h2">Par catégorie</h2>
            <app-bars [items]="categories()" emptyText="Aucun achat." />
          </section>
        </div>

        <section class="panel">
          <h2 class="h2">Produits achetés</h2>
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>Produit</th>
                  <th>Variante</th>
                  <th class="r">Quantité</th>
                  <th class="r">Commandes</th>
                  <th class="r">Montant</th>
                  <th>Dernier achat</th>
                </tr>
              </thead>
              <tbody>
                @for (p of h.products; track p.variant_id) {
                  <tr>
                    <td>{{ p.product_name }}</td>
                    <td>{{ p.variant_label }}</td>
                    <td class="r num">{{ p.quantity }}</td>
                    <td class="r num">{{ p.orders_count }}</td>
                    <td class="r num">{{ p.total_xof | xof }}</td>
                    <td class="nowrap">{{ p.last_purchased_at | frDate: false }}</td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="6" class="muted">Aucun achat.</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>

        <section class="panel">
          <h2 class="h2">Commandes</h2>
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>Référence</th>
                  <th>Date</th>
                  <th>Commande</th>
                  <th>Paiement</th>
                  <th>Code promo</th>
                  <th class="r">Total</th>
                </tr>
              </thead>
              <tbody>
                @for (o of d.orders; track o.id) {
                  <tr>
                    <td>
                      <a [routerLink]="['/admin/orders', o.id]" class="num">{{
                        o.public_reference
                      }}</a>
                    </td>
                    <td class="nowrap">{{ o.created_at | frDate }}</td>
                    <td><app-order-status [status]="o.status" [label]="o.status_label" /></td>
                    <td>
                      <app-payment-status
                        [status]="o.payment_status"
                        [label]="o.payment_status_label"
                      />
                    </td>
                    <td>
                      @if (o.promo_code) {
                        <span class="num">{{ o.promo_code }}</span>
                        <span class="small muted">(− {{ o.discount_xof | xof }})</span>
                      } @else {
                        —
                      }
                    </td>
                    <td class="r num">{{ o.total_xof | xof }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>

        <section class="panel prefs">
          <h2 class="h2">Préférences de notification</h2>
          <p class="small">
            E-mail : {{ c.notification_preferences.email ? 'oui' : 'non' }} — SMS :
            {{ c.notification_preferences.sms ? 'oui' : 'non' }} — WhatsApp :
            {{ c.notification_preferences.whatsapp ? 'oui' : 'non' }}
          </p>
          @if (c.marketing_consent && c.marketing_consent_at) {
            <p class="small muted">
              Accord pour les offres commerciales donné le {{ c.marketing_consent_at | frDate }}.
            </p>
          }
          <p class="small muted">
            Consultation seule : ces informations sont gérées par le client depuis son espace.
          </p>
        </section>
      }
    </app-state>
  `,
  styles: `
    .head {
      margin-bottom: 1rem;
      align-items: flex-start;
    }
    .h1 {
      font-size: var(--fs-2xl);
      margin: 0;
    }
    .head p {
      margin: 0.25rem 0 0;
    }
    .h2 {
      font-size: var(--fs-lg);
      margin-bottom: 0.75rem;
    }
    .kpis {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      gap: 0.75rem;
      margin-bottom: 1rem;
    }
    .kpi {
      display: grid;
      gap: 0.125rem;
      padding: 1rem;
      background: var(--white);
      border: 1px solid var(--line);
      border-radius: var(--r-md);
    }
    .kpi .k {
      font-size: var(--fs-sm);
      color: var(--muted);
      font-weight: 600;
    }
    .kpi strong {
      font-size: 1.375rem;
      font-weight: 800;
    }
    .kpi .n {
      font-size: var(--fs-xs);
      color: var(--muted);
    }
    .cols {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(320px, 100%), 1fr));
      gap: 1rem;
      margin-bottom: 1rem;
    }
    .panel {
      margin-bottom: 1rem;
    }
    .prefs p {
      margin: 0.25rem 0 0;
    }
  `,
})
export class CustomerDetailPage {
  readonly id = input.required<string>();
  private api = inject(AdminApiService);
  protected data = signal<AdminCustomerDetail | null>(null);
  protected loading = signal(true);
  protected error = signal<ApiError | null>(null);

  protected monthly = computed<BarItem[]>(() =>
    (this.data()?.history.monthly ?? [])
      .filter((m) => m.orders > 0)
      .map((m) => ({
        label: `${MONTHS[Number(m.month.slice(5, 7)) - 1]} ${m.month.slice(0, 4)}`,
        value: m.total_xof,
        display: formatXof(m.total_xof),
      })),
  );
  protected categories = computed<BarItem[]>(() =>
    (this.data()?.history.categories ?? []).map((c) => ({
      label: c.name,
      value: c.total_xof,
      display: formatXof(c.total_xof),
    })),
  );

  constructor() {
    effect(() => {
      this.id();
      untracked(() => this.load());
    });
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.customer(Number(this.id())).subscribe({
      next: (d) => {
        this.data.set(d);
        this.loading.set(false);
      },
      error: (e: ApiError) => {
        this.error.set(e);
        this.loading.set(false);
      },
    });
  }
}