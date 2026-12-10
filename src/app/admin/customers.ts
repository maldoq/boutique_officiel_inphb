import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AdminApiService } from '../core/admin/admin-api.service';
import { AdminAuthService } from '../core/admin/admin-auth';
import { ApiError } from '../core/api/api-error';
import { AdminCustomerDetail, AdminCustomerRow } from '../core/models/admin.models';
import { Paginated } from '../core/models/api.models';
import { FrDatePipe, XofPipe, formatXof } from '../shared/ui/format';
import { OrderStatusBadge, PaymentStatusBadge } from '../shared/ui/order-badges';
import { StateView } from '../shared/ui/state-view';
import { Thumb, ThumbStrip } from '../shared/ui/thumb';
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
        <table class="table fiches">
          <thead>
            <tr>
              <th>Civilité</th>
              <th>Nom</th>
              <th>Prénom</th>
              <th>E-mail</th>
              <th>Téléphone</th>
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
                <td class="nowrap" data-label="Civilité">
                  @if (c.civility_label) {
                    {{ c.civility_label }}
                  } @else {
                    <span class="muted">—</span>
                  }
                </td>
                <td data-label="Nom">
                  <a [routerLink]="['/admin/clients', c.id]" class="name">{{
                    c.last_name || '—'
                  }}</a>
                </td>
                <td data-label="Prénom">
                  <a [routerLink]="['/admin/clients', c.id]" class="name">{{
                    c.first_name || '—'
                  }}</a>
                </td>
                <td class="small large" data-label="E-mail">
                  <a [href]="'mailto:' + c.email" class="contact">{{ c.email }}</a>
                </td>
                <td class="small nowrap" data-label="Téléphone">
                  @if (c.phone) {
                    <a [href]="'tel:' + c.phone" class="contact num">{{ c.phone }}</a>
                  } @else {
                    <span class="muted">—</span>
                  }
                </td>
                <td class="nowrap" data-label="Inscrit le">{{ c.date_joined | frDate: false }}</td>
                <td class="r num" data-label="Commandes">
                  {{ c.orders_count }}
                  <span class="muted small">({{ c.collected_orders_count }} retirées)</span>
                </td>
                <td class="r num" data-label="Montant commandé">{{ c.total_ordered_xof | xof }}</td>
                <td class="r num" data-label="Économies">{{ c.savings_xof | xof }}</td>
                <td class="nowrap" data-label="Dernière commande">
                  {{ c.last_order_at | frDate: false }}
                </td>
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
    .name {
      font-weight: 700;
    }
    .contact {
      color: var(--ink);
    }
    .contact:hover {
      color: var(--green);
    }
    .pager {
      display: flex;
      justify-content: center;
      gap: 1rem;
      align-items: center;
      margin: 1rem 0;
    }
    @media (max-width: 900px) {
      .fiches td:first-child {
        color: var(--muted);
        font-size: var(--fs-xs);
        margin-bottom: -0.375rem;
      }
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
  imports: [
    RouterLink,
    XofPipe,
    FrDatePipe,
    StateView,
    Bars,
    OrderStatusBadge,
    PaymentStatusBadge,
    Thumb,
    ThumbStrip,
  ],
  template: `
    <p class="small"><a routerLink="/admin/clients">← Clients</a></p>
    <app-state [loading]="loading()" [error]="error()" (retry)="load()">
      @if (data(); as d) {
        @let c = d.customer;
        @let h = d.history;
        <div class="row-between head">
          <div class="who">
            <span class="avatar" aria-hidden="true">{{ initials(c.first_name, c.last_name) }}</span>
            <div>
              <h1 class="h1">
                @if (c.civility_label) {
                  <span class="civ">{{ c.civility_label }}</span>
                }
                {{ c.first_name }} {{ c.last_name }}
              </h1>
              <p class="muted small">
                Client n° {{ c.id }}
                @if (c.date_joined) {
                  — inscrit le {{ c.date_joined | frDate: false }}
                }
              </p>
            </div>
          </div>
          <div class="badges">
            @if (c.affiliation_label) {
              <span class="badge badge-grey">{{ c.affiliation_label }}</span>
            }
            @if (c.marketing_consent) {
              <span class="badge badge-green">Accepte les offres</span>
            } @else {
              <span class="badge badge-grey">Pas d’offres commerciales</span>
            }
          </div>
        </div>

        <div class="cols info">
          <section class="panel" aria-labelledby="ci">
            <h2 id="ci" class="h2">Informations du client</h2>
            <dl class="facts">
              <div>
                <dt>Civilité</dt>
                <dd>{{ c.civility_label || '—' }}</dd>
              </div>
              <div>
                <dt>Nom</dt>
                <dd>{{ c.last_name || '—' }}</dd>
              </div>
              <div>
                <dt>Prénom</dt>
                <dd>{{ c.first_name || '—' }}</dd>
              </div>
              <div>
                <dt>E-mail</dt>
                <dd>
                  <a [href]="'mailto:' + c.email">{{ c.email }}</a>
                </dd>
              </div>
              <div>
                <dt>Téléphone</dt>
                <dd>
                  @if (c.phone) {
                    <a [href]="'tel:' + c.phone" class="num">{{ c.phone }}</a>
                  } @else {
                    —
                  }
                </dd>
              </div>
              <div>
                <dt>Statut</dt>
                <dd>{{ c.affiliation_label || '—' }}</dd>
              </div>
              @if (c.student_number) {
                <div>
                  <dt>N° étudiant / matricule</dt>
                  <dd class="num">{{ c.student_number }}</dd>
                </div>
              }
              @if (c.default_room_code) {
                <div>
                  <dt>Chambre habituelle</dt>
                  <dd class="num">{{ c.default_room_code }}</dd>
                </div>
              }
              <div>
                <dt>Inscrit le</dt>
                <dd>{{ c.date_joined ? (c.date_joined | frDate) : '—' }}</dd>
              </div>
              <div>
                <dt>Offres commerciales</dt>
                <dd>
                  @if (c.marketing_consent) {
                    Acceptées
                    @if (c.marketing_consent_at) {
                      <span class="muted small"
                        >le {{ c.marketing_consent_at | frDate: false }}</span
                      >
                    }
                  } @else {
                    Refusées
                  }
                </dd>
              </div>
              <div>
                <dt>Notifications</dt>
                <dd>{{ channels(c.notification_preferences) }}</dd>
              </div>
            </dl>
          </section>

          <section class="panel" aria-labelledby="ca">
            <h2 id="ca" class="h2">
              Adresses enregistrées
              <span class="count">{{ d.addresses?.length ?? 0 }}</span>
            </h2>
            @if (d.addresses?.length) {
              <ul class="addresses">
                @for (a of d.addresses; track a.id) {
                  <li class="addr" [class.default]="a.is_default">
                    <div class="addr-head">
                      <strong>{{ a.label }}</strong>
                      <span class="badge badge-grey">{{ a.kind_label }}</span>
                      @if (a.is_default) {
                        <span class="badge badge-green">Principale</span>
                      }
                    </div>
                    <p class="addr-line">{{ a.summary }}</p>
                    @if (a.zone_name) {
                      <p class="small muted">Zone : {{ a.zone_name }}</p>
                    }
                    @if (a.recipient_name || a.recipient_phone) {
                      <p class="small">
                        Destinataire : {{ a.recipient_name || '—' }}
                        @if (a.recipient_phone) {
                          —
                          <a [href]="'tel:' + a.recipient_phone" class="num">{{
                            a.recipient_phone
                          }}</a>
                        }
                      </p>
                    }
                    @if (a.landmark && !a.summary.includes(a.landmark)) {
                      <p class="small muted">Repère : {{ a.landmark }}</p>
                    }
                    @if (a.instructions) {
                      <p class="small muted">Consignes : {{ a.instructions }}</p>
                    }
                  </li>
                }
              </ul>
            } @else {
              <p class="small muted">Aucune adresse enregistrée.</p>
            }
          </section>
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
            <table class="table fiches">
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
                    <td data-label="Produit">
                      <div class="prod">
                        <app-thumb [src]="p.image_url" [alt]="p.product_name" [size]="40" />
                        @if (auth.can('catalog.view')) {
                          <a [routerLink]="['/admin/products', p.product_id]">{{
                            p.product_name
                          }}</a>
                        } @else {
                          {{ p.product_name }}
                        }
                      </div>
                    </td>
                    <td data-label="Variante">{{ p.variant_label }}</td>
                    <td class="r num" data-label="Quantité">{{ p.quantity }}</td>
                    <td class="r num" data-label="Commandes">{{ p.orders_count }}</td>
                    <td class="r num" data-label="Montant">{{ p.total_xof | xof }}</td>
                    <td class="nowrap" data-label="Dernier achat">
                      {{ p.last_purchased_at | frDate: false }}
                    </td>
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
            <table class="table fiches">
              <thead>
                <tr>
                  <th>Référence</th>
                  <th>Articles</th>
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
                    <td data-label="Référence">
                      <a [routerLink]="['/admin/orders', o.id]" class="num">{{
                        o.public_reference
                      }}</a>
                    </td>
                    <td data-label="Articles">
                      <app-thumb-strip [items]="o.items" [max]="4" [size]="36" />
                    </td>
                    <td class="nowrap" data-label="Date">{{ o.created_at | frDate }}</td>
                    <td data-label="Commande">
                      <app-order-status [status]="o.status" [label]="o.status_label" />
                    </td>
                    <td data-label="Paiement">
                      <app-payment-status
                        [status]="o.payment_status"
                        [label]="o.payment_status_label"
                      />
                    </td>
                    <td data-label="Code promo">
                      @if (o.promo_code) {
                        <span class="num">{{ o.promo_code }}</span>
                        <span class="small muted">(− {{ o.discount_xof | xof }})</span>
                      } @else {
                        —
                      }
                    </td>
                    <td class="r num" data-label="Total">{{ o.total_xof | xof }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>

        <p class="small muted">
          Consultation seule : le profil et les adresses sont gérés par le client depuis son espace.
        </p>
      }
    </app-state>
  `,
  styles: `
    .head {
      margin-bottom: 1rem;
      align-items: flex-start;
    }
    .prod {
      display: flex;
      gap: 0.625rem;
      align-items: center;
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
      font-weight: 600;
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
    .who {
      display: flex;
      gap: 0.875rem;
      align-items: center;
    }
    .avatar {
      flex: none;
      display: grid;
      place-items: center;
      width: 3.25rem;
      height: 3.25rem;
      border-radius: 50%;
      background: var(--green-soft);
      color: var(--green-strong);
      font-weight: 800;
      font-size: 1.125rem;
    }
    .civ {
      color: var(--muted);
      font-weight: 600;
      font-size: 0.7em;
      margin-right: 0.25rem;
    }
    .badges {
      display: flex;
      gap: 0.375rem;
      flex-wrap: wrap;
    }
    .info .panel {
      margin-bottom: 0;
    }
    .facts {
      margin: 0;
      display: grid;
      gap: 0;
    }
    .facts div {
      display: grid;
      grid-template-columns: minmax(8.5rem, 38%) minmax(0, 1fr);
      gap: 0.75rem;
      padding: 0.5rem 0;
      border-bottom: 1px solid var(--line);
    }
    .facts div:last-child {
      border-bottom: 0;
    }
    .facts dt {
      color: var(--muted);
      font-size: var(--fs-sm);
      font-weight: 600;
    }
    .facts dd {
      margin: 0;
      overflow-wrap: anywhere;
    }
    .count {
      display: inline-grid;
      place-items: center;
      min-width: 1.5rem;
      height: 1.5rem;
      padding: 0 0.375rem;
      margin-left: 0.375rem;
      border-radius: 999px;
      background: var(--surface);
      font-size: var(--fs-xs);
      vertical-align: middle;
    }
    .addresses {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 0.625rem;
    }
    .addr {
      padding: 0.75rem 0.875rem;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
    }
    .addr.default {
      border-color: var(--green);
      box-shadow: inset 3px 0 0 var(--green);
    }
    .addr-head {
      display: flex;
      gap: 0.5rem;
      align-items: center;
      flex-wrap: wrap;
    }
    .addr p {
      margin: 0.25rem 0 0;
    }
    .addr-line {
      font-weight: 600;
    }
    @media (max-width: 640px) {
      .kpis {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 0.625rem;
      }
      .kpi {
        padding: 0.875rem;
      }
      .kpi strong {
        font-size: clamp(1rem, 4.8vw, 1.375rem);
      }
    }
  `,
})
export class CustomerDetailPage {
  readonly id = input.required<string>();
  private api = inject(AdminApiService);
  protected auth = inject(AdminAuthService);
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

  protected initials(first: string, last: string): string {
    return ((first?.[0] ?? '') + (last?.[0] ?? '')).toUpperCase() || '?';
  }

  protected channels(p: { email: boolean; sms: boolean; whatsapp: boolean }): string {
    const on = [p.email && 'E-mail', p.sms && 'SMS', p.whatsapp && 'WhatsApp'].filter(Boolean);
    return on.length ? on.join(', ') : 'Aucune';
  }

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
