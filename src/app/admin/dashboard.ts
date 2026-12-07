import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import { AdminApiService, CsvExport, saveFile } from '../core/admin/admin-api.service';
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
              {{ metric() === 'orders' ? 'Commandes' : 'Valeur des commandes' }} par jour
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
              [label]="(metric() === 'orders' ? 'Commandes' : 'Valeur des commandes') + ' par jour'"
            />
          } @else {
            <p class="small muted">Aucune donnée journalière.</p>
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
          <section class="card" aria-labelledby="fu">
            <h2 id="fu" class="h2">Du QR code à la commande</h2>
            <app-bars [items]="funnel()" emptyText="Aucune visite enregistrée." />
            @if (s.cart_abandonment_rate !== undefined && s.cart_abandonment_rate !== null) {
              <p class="small muted foot">
                Paniers abandonnés : {{ s.cart_abandonment_rate | rate }}
              </p>
            }
          </section>
        </div>

        <details class="more">
          <summary>Plus de détails</summary>
          <div class="grid2">
            <section class="card">
              <h2 class="h2">Produits les plus consultés</h2>
              <app-bars [items]="topViewed()" emptyText="Aucune consultation enregistrée." />
            </section>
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
            Par produit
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
            <table class="table">
              <caption class="sr-only">
                Indicateurs par box sur la période
              </caption>
              <thead>
                <tr>
                  <th scope="col">Box</th>
                  @if (groupBy() === 'box_product') {
                    <th scope="col">Produit</th>
                  }
                  <th scope="col" class="r">Scans</th>
                  <th scope="col" class="r">Visiteurs</th>
                  <th scope="col" class="r">Commandes</th>
                  <th scope="col" class="r">Scan → commande</th>
                  <th scope="col" class="r">Valeur</th>
                </tr>
              </thead>
              <tbody>
                @for (r of p.results; track $index) {
                  <tr>
                    <td>
                      {{ r.box.code }}
                      <span class="muted small d">{{ r.box.label }}</span>
                    </td>
                    @if (groupBy() === 'box_product') {
                      <td>{{ r.product?.name ?? '—' }}</td>
                    }
                    <td class="r num">{{ r.scans }}</td>
                    <td class="r num">{{ r.unique_visitors }}</td>
                    <td class="r num">{{ r.orders_attributed }}</td>
                    <td class="r num">{{ r.rates.scan_to_order | rate }}</td>
                    <td class="r num">{{ r.order_value_attributed_xof | xof }}</td>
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
        <summary>Exporter (Excel)</summary>
        <p class="small muted">
          Fichiers CSV de la période affichée, ouverts directement par Excel.
        </p>
        <div class="exp-actions">
          <button
            type="button"
            class="btn btn-sm"
            [disabled]="exporting() !== null"
            (click)="exportCsv('box-performance', { group_by: groupBy() })"
          >
            {{ exporting() === 'box-performance' ? 'Export…' : 'Performance des boxes' }}
          </button>
          <button
            type="button"
            class="btn btn-sm"
            [disabled]="exporting() !== null"
            (click)="exportCsv('products')"
          >
            {{ exporting() === 'products' ? 'Export…' : 'Ventes et vues par produit' }}
          </button>
          @if (auth.can('orders.view')) {
            <button
              type="button"
              class="btn btn-sm"
              [disabled]="exporting() !== null"
              (click)="exportCsv('orders')"
            >
              {{ exporting() === 'orders' ? 'Export…' : 'Commandes' }}
            </button>
          }
          @if (auth.can('stock.view')) {
            <button
              type="button"
              class="btn btn-sm"
              [disabled]="exporting() !== null"
              (click)="exportCsv('stock-movements')"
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
    .grid2 {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(340px, 100%), 1fr));
      gap: 1rem;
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
  `,
})
export class DashboardPage {
  private api = inject(AdminApiService);
  protected auth = inject(AdminAuthService);
  private toast = inject(ToastService);
  protected exporting = signal<CsvExport | null>(null);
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

  protected dailyOrders = computed(() => (this.summary()?.daily ?? []).map((d) => d.orders));
  protected dailyValue = computed(() => (this.summary()?.daily ?? []).map((d) => d.value_xof));
  protected trend = computed(() =>
    (this.summary()?.daily ?? []).map((d) => ({
      date: d.date,
      value: this.metric() === 'orders' ? d.orders : d.value_xof,
    })),
  );
  protected statusParts = computed(() =>
    this.byStatus().map((b) => ({ label: b.label, value: b.value })),
  );
  protected funnel = computed<BarItem[]>(() => {
    const f = this.summary()?.funnel;
    if (!f || (!f.scans && !f.product_views)) return [];
    return [
      { label: 'Scans de QR code', value: f.scans },
      { label: 'Fiches produit vues', value: f.product_views },
      { label: 'Ajouts au panier', value: f.add_to_cart },
      { label: 'Commandes passées', value: f.orders },
    ];
  });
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
  protected topViewed = computed<BarItem[]>(() =>
    (this.summary()?.top_products_viewed ?? []).map((p) => ({ label: p.name, value: p.views })),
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

  protected exportCsv(name: CsvExport, extra: Record<string, unknown> = {}): void {
    this.exporting.set(name);
    this.api.exportCsv(name, { ...this.period(), ...extra }).subscribe({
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
