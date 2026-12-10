import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import {
  AdminApiService,
  ExportFormat,
  ExportName,
  saveFile,
} from '../core/admin/admin-api.service';
import { AdminAuthService } from '../core/admin/admin-auth';
import { ApiError } from '../core/api/api-error';
import { BoxPerformance, DashboardSummary } from '../core/models/admin.models';
import { OrderStatus } from '../core/models/api.models';
import { FrDatePipe, RatePipe, XofPipe, formatXof } from '../shared/ui/format';
import { StateView } from '../shared/ui/state-view';
import { ToastService } from '../shared/ui/toast';
import { Sparkline, SplitBar, TrendChart } from './admin-charts';
import { Icon } from './admin-icons';
import { BarItem, Bars, Period, PeriodPicker, defaultPeriod } from './admin-shared';

const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'En attente de validation',
  preparing: 'En préparation',
  ready_for_pickup: 'Prête au retrait',
  collected: 'Retirée',
  shipped: 'Expédiée',
  delivered: 'Livrée',
  cancelled: 'Annulée',
};

@Component({
  selector: 'app-dashboard',
  imports: [
    RouterLink,
    XofPipe,
    RatePipe,
    FrDatePipe,
    StateView,
    Bars,
    PeriodPicker,
    TrendChart,
    Sparkline,
    SplitBar,
    Icon,
  ],
  template: `
    <div class="head">
      <div>
        <h1 class="h1">Tableau de bord</h1>
        @if (summary()?.period; as p) {
          <p class="small muted">
            Du {{ p.date_from | frDate: false }} au {{ p.date_to | frDate: false }}
          </p>
        }
      </div>
      <app-period [value]="period()" (changed)="setPeriod($event)" />
    </div>

    <app-state
      [loading]="loadingSummary()"
      [error]="summaryError()"
      (retry)="load()"
      loadingText="Chargement des indicateurs…"
    >
      @if (summary(); as s) {
        <!-- À faire : seulement ce qui demande une action -->
        @if (todo().length) {
          <section class="todo" aria-label="À traiter">
            @for (t of todo(); track t.label) {
              <a class="todo-item" [routerLink]="t.link" [queryParams]="t.params" [class]="t.tone">
                <app-icon [name]="t.icon" [size]="16" />
                <span
                  ><strong>{{ t.count }}</strong> {{ t.label }}</span
                >
                <app-icon name="chevron" [size]="14" />
              </a>
            }
          </section>
        }

        <section class="tiles" aria-label="Chiffres clés">
          <div class="tile">
            <span class="t-label">Commandes</span>
            <span class="t-val">{{ show(s.orders_count) }}</span>
            <app-sparkline [values]="dailyOrders()" />
          </div>
          <div class="tile">
            <span class="t-label">Valeur des commandes</span>
            <span class="t-val">{{ money(s.order_value_xof) }}</span>
            <app-sparkline [values]="dailyValue()" />
          </div>
          <div class="tile">
            <span class="t-label">Panier moyen</span>
            <span class="t-val">{{ money(s.average_order_value_xof) }}</span>
          </div>
          <div class="tile">
            <span class="t-label">Encaissé</span>
            <span class="t-val">{{ money(s.paid_revenue_xof) }}</span>
            <span class="t-note">{{
              s.paid_revenue_xof ? 'commandes payées' : 'paiement en ligne non activé'
            }}</span>
          </div>
        </section>

        <section class="card trend" aria-labelledby="tr">
          <div class="card-head">
            <h2 id="tr" class="h2">
              {{ trendTitle() }}
            </h2>
            <div class="seg" role="group" aria-label="Indicateur affiché">
              <button
                type="button"
                [class.on]="metric() === 'orders'"
                [attr.aria-pressed]="metric() === 'orders'"
                (click)="metric.set('orders')"
              >
                Commandes
              </button>
              <button
                type="button"
                [class.on]="metric() === 'value'"
                [attr.aria-pressed]="metric() === 'value'"
                (click)="metric.set('value')"
              >
                Valeur
              </button>
            </div>
          </div>
          @if (trend().length) {
            <app-trend-chart
              [points]="trend()"
              [format]="metric() === 'orders' ? countFmt : moneyFmt"
              [unit]="monthly() ? 'month' : 'day'"
              [label]="trendTitle()"
            />
          } @else {
            <p class="small muted">Aucune donnée sur la période.</p>
          }
        </section>

        <div class="grid2">
          <section class="card" aria-labelledby="st">
            <h2 id="st" class="h2">Où en sont les commandes</h2>
            <app-split-bar [items]="statusParts()" emptyText="Aucune commande sur la période." />
          </section>
          <section class="card" aria-labelledby="ct">
            <h2 id="ct" class="h2">Ventes par catégorie</h2>
            <app-bars [items]="byCategory()" emptyText="Aucune vente sur la période." />
          </section>
          <section class="card" aria-labelledby="ts">
            <h2 id="ts" class="h2">Meilleures ventes</h2>
            <app-bars [items]="topSold()" emptyText="Aucune vente sur la période." />
          </section>
          <section class="card" aria-labelledby="qr">
            <h2 id="qr" class="h2">QR codes des boxes</h2>
            <app-bars [items]="qrBars()" emptyText="Aucun scan sur la période." />
          </section>
        </div>

        @if (s.customers; as c) {
          <section aria-labelledby="cl">
            <h2 id="cl" class="h2 section">Clients</h2>
            <div class="grid3">
              <section class="card" aria-labelledby="cl1">
                <h3 id="cl1" class="h2">Internes et externes</h3>
                <p class="figure">
                  <span class="t-val">{{ show(c.total) }}</span>
                  <span class="small muted"
                    >compte(s) client, dont {{ show(c.new) }} créé(s) sur la période</span
                  >
                </p>
                <app-split-bar
                  [items]="internalParts()"
                  emptyText="Aucun compte client pour l’instant."
                />
              </section>
              <section class="card" aria-labelledby="cl2">
                <h3 id="cl2" class="h2">Profil des clients</h3>
                <app-split-bar
                  [items]="affiliationParts()"
                  emptyText="Aucun compte client pour l’instant."
                />
              </section>
              <section class="card" aria-labelledby="cl3">
                <h3 id="cl3" class="h2">Commandes par profil</h3>
                <app-bars
                  [items]="ordersByAffiliation()"
                  emptyText="Aucune commande avec un profil déclaré sur la période."
                />
                @if (c.orders_without_affiliation) {
                  <p class="small muted foot">
                    {{ show(c.orders_without_affiliation) }} commande(s) sans profil déclaré.
                  </p>
                }
              </section>
            </div>
          </section>
        }

        <details class="more">
          <summary>Plus de détails</summary>
          <div class="grid2">
            <section class="card">
              <h2 class="h2">Par point de retrait</h2>
              <app-bars [items]="byPickup()" />
            </section>
            @if (s.discounts_xof) {
              <section class="card">
                <h2 class="h2">Remises</h2>
                <p class="t-val">{{ money(s.discounts_xof) }}</p>
                <p class="small muted">
                  {{ show(s.promo_orders_count) }} commande(s) avec code promo
                </p>
              </section>
            }
          </div>
        </details>
      }
    </app-state>

    <details class="more" (toggle)="onBoxesToggle($event)">
      <summary>Performance des boxes et des QR codes</summary>
      <div class="card-head boxes-head">
        <span></span>
        <div class="seg" role="group" aria-label="Regrouper par">
          <button
            type="button"
            [class.on]="groupBy() === 'box'"
            [attr.aria-pressed]="groupBy() === 'box'"
            (click)="setGroup('box')"
          >
            Par box
          </button>
          <button
            type="button"
            [class.on]="groupBy() === 'box_product'"
            [attr.aria-pressed]="groupBy() === 'box_product'"
            (click)="setGroup('box_product')"
          >
            Par QR code
          </button>
        </div>
      </div>
      <app-state
        [loading]="loadingBoxes()"
        [error]="boxesError()"
        (retry)="loadBoxes()"
        [empty]="!!perf() && perf()!.results.length === 0"
        emptyText="Aucune box n’est encore enregistrée."
      >
        @if (perf(); as p) {
          <div class="table-wrap">
            <table class="table fiches">
              <caption class="sr-only">
                Indicateurs par box sur la période
              </caption>
              <thead>
                <tr>
                  <th scope="col">Box</th>
                  @if (groupBy() === 'box_product') {
                    <th scope="col">QR code</th>
                  } @else {
                    <th scope="col" class="r">QR de la box</th>
                    <th scope="col" class="r">QR des articles</th>
                  }
                  <th scope="col" class="r">
                    {{ groupBy() === 'box' ? 'Total des scans' : 'Scans' }}
                  </th>
                  <th scope="col" class="r">Visiteurs</th>
                  <th scope="col" class="r">Commandes</th>
                  <th scope="col" class="r">Scan → commande</th>
                  <th scope="col" class="r">Valeur</th>
                </tr>
              </thead>
              <tbody>
                @for (r of p.results; track $index) {
                  <tr>
                    <td data-label="Box">
                      {{ r.box.code }}
                      <span class="muted small d">{{ r.box.label }}</span>
                    </td>
                    @if (groupBy() === 'box_product') {
                      <td data-label="QR code">{{ r.product?.name ?? 'QR de la box' }}</td>
                    } @else {
                      <td class="r num" data-label="QR de la box">{{ r.box_scans }}</td>
                      <td class="r num" data-label="QR des articles">{{ r.product_scans }}</td>
                    }
                    <td class="r num" data-label="Scans">{{ r.scans }}</td>
                    <td class="r num" data-label="Visiteurs">{{ r.unique_visitors }}</td>
                    <td class="r num" data-label="Commandes">{{ r.orders_attributed }}</td>
                    <td class="r num" data-label="Scan → commande">
                      {{ r.rates.scan_to_order | rate }}
                    </td>
                    <td class="r num" data-label="Valeur">
                      {{ r.order_value_attributed_xof | xof }}
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          @if (definitions().length) {
            <details class="defs">
              <summary>Définition des indicateurs</summary>
              <dl>
                @for (d of definitions(); track d.key) {
                  <div>
                    <dt>{{ d.key }}</dt>
                    <dd>{{ d.value }}</dd>
                  </div>
                }
              </dl>
            </details>
          }
        }
      </app-state>
    </details>

    @if (auth.can('analytics.export')) {
      <details class="more">
        <summary>Exporter (Excel ou CSV)</summary>
        <p class="small muted">Données de la période affichée.</p>
        <div class="exp-format" role="radiogroup" aria-label="Format du fichier">
          <label>
            <input
              type="radio"
              name="exp-format"
              value="xlsx"
              [checked]="exportFormat() === 'xlsx'"
              (change)="exportFormat.set('xlsx')"
            />
            Excel (.xlsx)
          </label>
          <label>
            <input
              type="radio"
              name="exp-format"
              value="csv"
              [checked]="exportFormat() === 'csv'"
              (change)="exportFormat.set('csv')"
            />
            CSV
          </label>
        </div>
        <div class="exp-actions">
          <button
            type="button"
            class="btn btn-sm"
            [disabled]="exporting() !== null"
            (click)="exportFile('box-performance', { group_by: groupBy() })"
          >
            {{ exporting() === 'box-performance' ? 'Export…' : 'Performance des boxes' }}
          </button>
          <button
            type="button"
            class="btn btn-sm"
            [disabled]="exporting() !== null"
            (click)="exportFile('products')"
          >
            {{ exporting() === 'products' ? 'Export…' : 'Ventes par produit' }}
          </button>
          @if (auth.can('orders.view')) {
            <button
              type="button"
              class="btn btn-sm"
              [disabled]="exporting() !== null"
              (click)="exportFile('orders')"
            >
              {{ exporting() === 'orders' ? 'Export…' : 'Commandes' }}
            </button>
          }
          @if (auth.can('stock.view')) {
            <button
              type="button"
              class="btn btn-sm"
              [disabled]="exporting() !== null"
              (click)="exportFile('stock-movements')"
            >
              {{ exporting() === 'stock-movements' ? 'Export…' : 'Mouvements de stock' }}
            </button>
          }
        </div>
      </details>
    }
  `,
  styles: `
    .head {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 0.75rem 1rem;
      margin-bottom: 1.25rem;
    }
    .h1 {
      font-size: var(--fs-xl);
      font-weight: 700;
      margin: 0;
    }
    .head p {
      margin: 0.125rem 0 0;
    }
    .h2 {
      font-size: var(--fs-md);
      font-weight: 600;
      margin: 0 0 1rem;
    }
    .todo {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin-bottom: 1.25rem;
    }
    .todo-item {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.5rem 0.75rem;
      border-radius: 999px;
      background: var(--white);
      border: 1px solid var(--line);
      color: var(--ink);
      text-decoration: none;
      font-size: var(--fs-sm);
    }
    .todo-item:hover {
      border-color: var(--line-strong);
    }
    .todo-item app-icon:first-child {
      color: var(--green);
    }
    .todo-item.warn app-icon:first-child {
      color: var(--orange);
    }
    .todo-item.danger app-icon:first-child {
      color: var(--danger);
    }
    .todo-item app-icon:last-child {
      color: var(--muted);
    }
    .tiles {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 1rem;
      margin-bottom: 1rem;
    }
    /* 4 tuiles ou 2 × 2, jamais une tuile seule sur sa ligne. */
    @media (max-width: 1100px) {
      .tiles {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    .tile,
    .card {
      background: var(--white);
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      padding: 1rem 1.25rem;
    }
    .tile {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 0.25rem;
      align-content: start;
    }
    .t-label {
      font-size: var(--fs-sm);
      color: var(--muted);
    }
    .t-val {
      font-size: 1.375rem;
      font-weight: 600;
      margin: 0;
    }
    .t-note {
      font-size: var(--fs-xs);
      color: var(--muted);
    }
    .card-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
      margin-bottom: 0.5rem;
    }
    .card-head .h2 {
      margin: 0;
    }
    .trend {
      margin-bottom: 1rem;
    }
    .grid2,
    .grid3 {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(420px, 100%), 1fr));
      gap: 1rem;
    }
    .grid3 {
      grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr));
    }
    .section {
      margin: 1.5rem 0 0.75rem;
      font-size: var(--fs-lg);
    }
    .figure {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0.25rem 0.5rem;
      margin: 0 0 0.75rem;
    }
    .foot {
      margin: 0.75rem 0 0;
    }
    .seg {
      display: inline-flex;
      background: var(--surface);
      border-radius: 999px;
      padding: 3px;
    }
    .seg button {
      border: 0;
      background: none;
      padding: 0.3rem 0.75rem;
      border-radius: 999px;
      font: inherit;
      font-size: var(--fs-xs);
      font-weight: 600;
      color: var(--muted);
      cursor: pointer;
    }
    .seg button.on {
      background: var(--white);
      color: var(--ink);
      box-shadow: 0 1px 3px rgba(21, 34, 27, 0.12);
    }
    .more {
      margin-top: 1rem;
      background: var(--white);
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      padding: 0.875rem 1.25rem;
    }
    .more > summary {
      cursor: pointer;
      font-weight: 600;
      font-size: var(--fs-sm);
      color: var(--muted);
    }
    .more[open] > summary {
      margin-bottom: 1rem;
      color: var(--ink);
    }
    .more .card {
      border-color: #edf1ee;
    }
    .boxes-head {
      margin-bottom: 0.75rem;
    }
    .d {
      display: block;
    }
    .r {
      text-align: right;
    }
    .exp-format {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem 1.25rem;
      font-size: var(--fs-sm);
    }
    .exp-format label {
      display: inline-flex;
      gap: 0.375rem;
      align-items: center;
      min-height: 32px;
      cursor: pointer;
    }
    .exp-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin-top: 0.75rem;
    }
    .defs {
      margin-top: 1rem;
      font-size: var(--fs-sm);
    }
    .defs summary {
      cursor: pointer;
      font-weight: 600;
    }
    .defs dl {
      display: grid;
      gap: 0.375rem;
      margin: 0.75rem 0 0;
    }
    .defs dt {
      font-weight: 600;
    }
    .defs dd {
      margin: 0 0 0.25rem;
      color: var(--muted);
    }
    @media (max-width: 640px) {
      .tiles {
        gap: 0.625rem;
      }
      .tile {
        padding: 0.875rem;
      }
      .t-val {
        font-size: clamp(1rem, 4.8vw, 1.375rem);
      }
      .card,
      .more {
        padding-inline: 1rem;
      }
      .todo {
        display: grid;
        gap: 0.5rem;
      }
      .todo-item app-icon:last-child {
        margin-left: auto;
      }
      .seg button {
        padding-block: 0.5rem;
      }
      .exp-actions .btn {
        flex: 1 1 100%;
      }
    }
  `,
})
export class DashboardPage {
  private api = inject(AdminApiService);
  protected auth = inject(AdminAuthService);
  private toast = inject(ToastService);
  protected exporting = signal<ExportName | null>(null);
  protected exportFormat = signal<ExportFormat>('xlsx');
  protected period = signal<Period>(defaultPeriod());
  protected groupBy = signal<'box' | 'box_product'>('box');

  protected summary = signal<DashboardSummary | null>(null);
  protected loadingSummary = signal(true);
  protected summaryError = signal<ApiError | null>(null);
  protected perf = signal<BoxPerformance | null>(null);
  protected loadingBoxes = signal(false);
  protected boxesError = signal<ApiError | null>(null);

  protected metric = signal<'orders' | 'value'>('orders');
  protected countFmt = (v: number) => `${new Intl.NumberFormat('fr-FR').format(v)} commande(s)`;
  protected moneyFmt = (v: number) => formatXof(v);
  private boxesOpened = false;

  /** Au-delà d'un trimestre, une courbe au jour est illisible : on regroupe par mois. */
  protected monthly = computed(() => (this.summary()?.daily?.length ?? 0) > 92);
  private series = computed(() => {
    const daily = this.summary()?.daily ?? [];
    if (!this.monthly()) return daily;
    const months = new Map<string, { date: string; orders: number; value_xof: number }>();
    for (const d of daily) {
      const date = `${d.date.slice(0, 7)}-01`;
      const m = months.get(date) ?? { date, orders: 0, value_xof: 0 };
      m.orders += d.orders;
      m.value_xof += d.value_xof;
      months.set(date, m);
    }
    return [...months.values()];
  });
  protected dailyOrders = computed(() => this.series().map((d) => d.orders));
  protected dailyValue = computed(() => this.series().map((d) => d.value_xof));
  protected trend = computed(() =>
    this.series().map((d) => ({
      date: d.date,
      value: this.metric() === 'orders' ? d.orders : d.value_xof,
    })),
  );
  protected trendTitle = computed(
    () =>
      (this.metric() === 'orders' ? 'Commandes' : 'Valeur des commandes') +
      (this.monthly() ? ' par mois' : ' par jour'),
  );
  protected statusParts = computed(() =>
    this.byStatus().map((b) => ({ label: b.label, value: b.value })),
  );
  protected qrBars = computed<BarItem[]>(() => {
    const q = this.summary()?.qr;
    if (!q || (!q.scans && !q.orders_attributed)) return [];
    return [
      { label: 'Scans des QR de box', value: q.box_scans },
      { label: 'Scans des QR d’articles', value: q.product_scans },
      { label: 'Visiteurs différents', value: q.unique_visitors },
      { label: 'Commandes après un scan', value: q.orders_attributed },
    ];
  });
  protected internalParts = computed(() => {
    const c = this.summary()?.customers;
    return [
      { label: 'Internes (INP-HB)', value: c?.internal ?? 0 },
      { label: 'Externes', value: c?.external ?? 0 },
    ];
  });
  protected affiliationParts = computed(() =>
    (this.summary()?.customers?.by_affiliation ?? []).map((a) => ({
      label: a.label,
      value: a.total,
    })),
  );
  protected ordersByAffiliation = computed<BarItem[]>(() =>
    (this.summary()?.customers?.by_affiliation ?? [])
      .filter((a) => a.orders)
      .map((a) => ({
        label: a.label,
        value: a.orders,
        display: `${a.orders} cmd · ${formatXof(a.value_xof)}`,
      })),
  );
  protected todo = computed(() => {
    const s = this.summary();
    if (!s) return [];
    const items: {
      label: string;
      count: number;
      icon: string;
      tone: string;
      link: string;
      params: Record<string, string>;
    }[] = [];
    if (s.orders_to_prepare)
      items.push({
        label: 'commande(s) à préparer',
        count: s.orders_to_prepare,
        icon: 'bag',
        tone: '',
        link: '/admin/orders',
        params: { status: 'pending' },
      });
    if (s.orders_ready)
      items.push({
        label: 'prête(s), en attente de retrait',
        count: s.orders_ready,
        icon: 'box',
        tone: '',
        link: '/admin/orders',
        params: { status: 'ready_for_pickup' },
      });
    if (s.out_of_stock_variants)
      items.push({
        label: 'article(s) en rupture',
        count: s.out_of_stock_variants,
        icon: 'alert',
        tone: 'danger',
        link: '/admin/products',
        params: { onglet: 'alertes' },
      });
    if (s.low_stock_variants)
      items.push({
        label: 'article(s) en stock bas',
        count: s.low_stock_variants,
        icon: 'alert',
        tone: 'warn',
        link: '/admin/products',
        params: { onglet: 'alertes' },
      });
    return items;
  });

  protected byStatus = computed<BarItem[]>(() => {
    const raw = this.summary()?.orders_by_status;
    if (!raw) return [];
    const list = Array.isArray(raw)
      ? raw
      : Object.entries(raw).map(([status, count]) => ({
          status: status as OrderStatus,
          count: count ?? 0,
          label: undefined,
        }));
    return list.map((x) => ({
      label: x.label ?? STATUS_LABELS[x.status] ?? x.status,
      value: x.count,
    }));
  });
  protected topSold = computed<BarItem[]>(() =>
    (this.summary()?.top_products_sold ?? []).map((p) => ({
      label: p.name,
      value: p.units,
      display: `${p.units} u.`,
    })),
  );
  protected byCategory = computed<BarItem[]>(() =>
    (this.summary()?.sales_by_category ?? []).map((c) => ({
      label: c.category,
      value: c.value_xof,
      display: formatXof(c.value_xof),
    })),
  );
  protected byPickup = computed<BarItem[]>(() =>
    (this.summary()?.sales_by_pickup_point ?? []).map((c) => ({
      label: c.pickup_point,
      value: c.orders,
      display: `${c.orders} cmd`,
    })),
  );
  protected byPayment = computed<BarItem[]>(() =>
    (this.summary()?.sales_by_payment_method ?? []).map((c) => ({
      label: c.method,
      value: c.value_xof,
      display: formatXof(c.value_xof),
    })),
  );
  protected definitions = computed(() =>
    Object.entries(this.perf()?.definitions ?? {})
      .filter(([k]) => k !== '…')
      .map(([key, value]) => ({ key, value })),
  );

  constructor() {
    this.load();
  }

  protected setPeriod(p: Period): void {
    this.period.set(p);
    this.load();
  }

  protected setGroup(g: 'box' | 'box_product'): void {
    this.groupBy.set(g);
    this.loadBoxes();
  }

  protected onBoxesToggle(event: Event): void {
    if ((event.target as HTMLDetailsElement).open && !this.boxesOpened) {
      this.boxesOpened = true;
      this.loadBoxes();
    }
  }

  load(): void {
    this.loadingSummary.set(true);
    this.summaryError.set(null);
    this.api
      .dashboardSummary(this.period())
      .pipe(catchError((e: ApiError) => (this.summaryError.set(e), of(null))))
      .subscribe((s) => {
        this.summary.set(s);
        this.loadingSummary.set(false);
      });
    if (this.boxesOpened) this.loadBoxes();
  }

  loadBoxes(): void {
    this.loadingBoxes.set(true);
    this.boxesError.set(null);
    this.api
      .boxPerformance({ ...this.period(), group_by: this.groupBy() })
      .pipe(catchError((e: ApiError) => (this.boxesError.set(e), of(null))))
      .subscribe((p) => {
        this.perf.set(p);
        this.loadingBoxes.set(false);
      });
  }

  protected exportFile(name: ExportName, extra: Record<string, unknown> = {}): void {
    this.exporting.set(name);
    this.api.exportFile(name, this.exportFormat(), { ...this.period(), ...extra }).subscribe({
      next: (file) => {
        this.exporting.set(null);
        saveFile(file);
      },
      error: (e: ApiError) => {
        this.exporting.set(null);
        this.toast.show(e.message, 'error', 6000);
      },
    });
  }

  protected statusCount(status: OrderStatus): number | undefined {
    return this.byStatus().find((b) => b.label === STATUS_LABELS[status])?.value;
  }

  /** Une valeur absente de la réponse n'est jamais remplacée par 0. */
  protected show(v: number | null | undefined): string {
    return v === undefined || v === null ? '—' : new Intl.NumberFormat('fr-FR').format(v);
  }

  protected money(v: number | null | undefined): string {
    return v === undefined || v === null ? '—' : formatXof(v);
  }
}
