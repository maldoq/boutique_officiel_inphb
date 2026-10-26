import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import { AdminApiService } from '../core/admin/admin-api.service';
import { ApiError } from '../core/api/api-error';
import { BoxPerformance, DashboardSummary } from '../core/models/admin.models';
import { OrderStatus } from '../core/models/api.models';
import { FrDatePipe, RatePipe, XofPipe, formatXof } from '../shared/ui/format';
import { StateView } from '../shared/ui/state-view';
import { BarItem, Bars, Period, PeriodPicker, defaultPeriod } from './admin-shared';

const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'En attente de validation',
  preparing: 'En préparation',
  ready_for_pickup: 'Prête au retrait',
  collected: 'Retirée',
  cancelled: 'Annulée',
};

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, XofPipe, RatePipe, FrDatePipe, StateView, Bars, PeriodPicker],
  template: `
    <div class="row-between head">
      <div>
        <h1 class="h1">Tableau de bord</h1>
        <p class="small muted">
          Données calculées par l’API pour la période choisie
          @if (summary()?.period; as p) {
            (du {{ p.date_from | frDate: false }} au {{ p.date_to | frDate: false }})
          }
          .
        </p>
      </div>
      <app-period [value]="period()" (changed)="setPeriod($event)" />
    </div>

    <div class="notice notice-info sep">
      <strong>Paiement en ligne non activé</strong>
      La « valeur des commandes » est le montant des commandes non annulées. Elle n’est pas du
      chiffre d’affaires : seul le CA encaissé compte les commandes réellement payées (0 tant
      qu’aucun opérateur n’est connecté).
    </div>

    <app-state
      [loading]="loadingSummary()"
      [error]="summaryError()"
      (retry)="load()"
      loadingText="Chargement des indicateurs…"
    >
      @if (summary(); as s) {
        <section aria-labelledby="act">
          <h2 id="act" class="h2">Activité commerciale</h2>
          <div class="kpis">
            <div class="kpi">
              <span class="k-label">Commandes</span
              ><span class="k-val num">{{ show(s.orders_count) }}</span
              ><span class="k-note">non annulées</span>
            </div>
            <div class="kpi">
              <span class="k-label">Valeur des commandes</span
              ><span class="k-val num">{{ money(s.order_value_xof) }}</span
              ><span class="k-note">non encaissée</span>
            </div>
            <div class="kpi strong">
              <span class="k-label">Chiffre d’affaires encaissé</span
              ><span class="k-val num">{{ money(s.paid_revenue_xof) }}</span
              ><span class="k-note">commandes payées uniquement</span>
            </div>
            <div class="kpi">
              <span class="k-label">Panier moyen</span
              ><span class="k-val num">{{ money(s.average_order_value_xof) }}</span
              ><span class="k-note">sur la valeur des commandes</span>
            </div>
            @if (s.discounts_xof !== undefined) {
              <div class="kpi">
                <span class="k-label">Remises accordées</span>
                <span class="k-val num">{{ money(s.discounts_xof) }}</span>
                <span class="k-note">{{ show(s.promo_orders_count) }} commande(s) avec code promo</span>
              </div>
            }
          </div>
        </section>

        <section aria-labelledby="ops">
          <h2 id="ops" class="h2">Opérations</h2>
          <div class="kpis">
            <a class="kpi link" routerLink="/admin/orders" [queryParams]="{ status: 'pending' }"
              ><span class="k-label">À préparer</span
              ><span class="k-val num">{{ show(s.orders_to_prepare) }}</span></a
            >
            <a
              class="kpi link"
              routerLink="/admin/orders"
              [queryParams]="{ status: 'ready_for_pickup' }"
              ><span class="k-label">Prêtes au retrait</span
              ><span class="k-val num">{{ show(s.orders_ready) }}</span></a
            >
            <div class="kpi">
              <span class="k-label">Retirées</span
              ><span class="k-val num">{{
                show(s.orders_collected ?? statusCount('collected'))
              }}</span>
            </div>
            <a
              class="kpi link warn"
              routerLink="/admin/products"
              [queryParams]="{ low_stock: 'true' }"
              ><span class="k-label">Variantes en stock faible</span
              ><span class="k-val num">{{ show(s.low_stock_variants) }}</span></a
            >
            <a
              class="kpi link danger"
              routerLink="/admin/products"
              [queryParams]="{ availability: 'out_of_stock' }"
              ><span class="k-label">Variantes en rupture</span
              ><span class="k-val num">{{ show(s.out_of_stock_variants) }}</span></a
            >
            <div class="kpi">
              <span class="k-label">Scans QR</span
              ><span class="k-val num">{{ show(s.scans) }}</span>
            </div>
          </div>
        </section>

        <div class="cols">
          <section class="panel">
            <h3 class="h3">Commandes par statut</h3>
            <app-bars [items]="byStatus()" />
          </section>
          <section class="panel">
            <h3 class="h3">Produits les plus vendus</h3>
            <app-bars [items]="topSold()" emptyText="Aucune vente sur la période." />
          </section>
          <section class="panel">
            <h3 class="h3">Produits les plus consultés</h3>
            <app-bars [items]="topViewed()" emptyText="Aucune consultation enregistrée." />
          </section>
          <section class="panel">
            <h3 class="h3">Valeur par catégorie</h3>
            <app-bars [items]="byCategory()" />
          </section>
          <section class="panel">
            <h3 class="h3">Par point de retrait</h3>
            <app-bars [items]="byPickup()" />
          </section>
          <section class="panel">
            <h3 class="h3">CA encaissé par moyen de paiement</h3>
            <app-bars
              [items]="byPayment()"
              emptyText="Aucun paiement encaissé : le paiement en ligne n’est pas activé."
            />
          </section>
        </div>
      }
    </app-state>

    <section class="boxes" aria-labelledby="bp">
      <div class="row-between">
        <h2 id="bp" class="h2">Performance des boxes et des QR codes</h2>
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
            Par box et produit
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
                  <th scope="col" class="r">Vues produit</th>
                  <th scope="col" class="r">Ajouts panier</th>
                  <th scope="col" class="r">Commandes</th>
                  <th scope="col" class="r">Scan → commande</th>
                  <th scope="col" class="r">Valeur attribuée</th>
                  <th scope="col" class="r">CA encaissé</th>
                </tr>
              </thead>
              <tbody>
                @for (r of p.results; track $index) {
                  <tr>
                    <td>
                      <strong>{{ r.box.code }}</strong
                      ><br /><span class="muted">{{ r.box.label }}</span>
                    </td>
                    @if (groupBy() === 'box_product') {
                      <td>{{ r.product?.name ?? '—' }}</td>
                    }
                    <td class="r num">{{ r.scans }}</td>
                    <td class="r num">{{ r.unique_visitors }}</td>
                    <td class="r num">{{ r.product_views }}</td>
                    <td class="r num">{{ r.add_to_cart }}</td>
                    <td class="r num">{{ r.orders_attributed }}</td>
                    <td class="r num">{{ r.rates.scan_to_order | rate }}</td>
                    <td class="r num">{{ r.order_value_attributed_xof | xof }}</td>
                    <td class="r num">{{ r.paid_revenue_xof | xof }}</td>
                  </tr>
                }
              </tbody>
              @if (p.totals; as t) {
                <tfoot>
                  <tr class="tot">
                    <th scope="row" [attr.colspan]="groupBy() === 'box_product' ? 2 : 1">Total</th>
                    <td class="r num">{{ show(t.scans) }}</td>
                    <td class="r num">{{ show(t.unique_visitors) }}</td>
                    <td class="r num">{{ show(t.product_views) }}</td>
                    <td class="r num">{{ show(t.add_to_cart) }}</td>
                    <td class="r num">{{ show(t.orders_attributed) }}</td>
                    <td class="r num">{{ t.rates?.scan_to_order | rate }}</td>
                    <td class="r num">{{ money(t.order_value_attributed_xof) }}</td>
                    <td class="r num">{{ money(t.paid_revenue_xof) }}</td>
                  </tr>
                </tfoot>
              }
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
          <p class="small muted">
            Les exports CSV/Excel et la comparaison de périodes sont prévus en phase 2.
          </p>
        }
      </app-state>
    </section>
  `,
  styles: `
    .head {
      margin-bottom: 1rem;
      align-items: flex-end;
    }
    .h1 {
      font-size: var(--fs-2xl);
      margin: 0;
    }
    .head p {
      margin: 0.25rem 0 0;
    }
    .sep {
      margin-bottom: 1.5rem;
    }
    .h2 {
      font-size: var(--fs-lg);
      margin: 1.5rem 0 0.75rem;
    }
    .h3 {
      font-size: var(--fs-md);
      margin-bottom: 0.75rem;
    }
    .kpis {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
      gap: 0.75rem;
    }
    .kpi {
      display: grid;
      gap: 0.125rem;
      padding: 1rem;
      background: var(--white);
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      color: var(--ink);
      text-decoration: none;
    }
    .kpi.link:hover {
      border-color: var(--green);
    }
    .kpi.strong {
      border-left: 4px solid var(--green);
    }
    .kpi.warn {
      border-left: 4px solid var(--orange);
    }
    .kpi.danger {
      border-left: 4px solid var(--danger);
    }
    .k-label {
      font-size: var(--fs-sm);
      color: var(--muted);
      font-weight: 600;
    }
    .k-val {
      font-size: 1.5rem;
      font-weight: 800;
    }
    .k-note {
      font-size: var(--fs-xs);
      color: var(--muted);
    }
    .cols {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(320px, 100%), 1fr));
      gap: 1rem;
      margin-top: 1.5rem;
    }
    .boxes {
      margin-top: 2rem;
    }
    .seg {
      display: flex;
      border: 1.5px solid var(--line-strong);
      border-radius: var(--r-sm);
      overflow: hidden;
    }
    .seg button {
      border: 0;
      background: var(--white);
      padding: 0.5rem 0.875rem;
      font: inherit;
      font-size: var(--fs-sm);
      font-weight: 600;
      cursor: pointer;
    }
    .seg button.on {
      background: var(--green);
      color: var(--white);
    }
    .tot th,
    .tot td {
      background: var(--surface);
      font-weight: 800;
    }
    .defs {
      margin-top: 1rem;
      font-size: var(--fs-sm);
    }
    .defs summary {
      cursor: pointer;
      font-weight: 700;
    }
    .defs dl {
      display: grid;
      gap: 0.375rem;
      margin: 0.75rem 0 0;
    }
    .defs dt {
      font-weight: 700;
      font-family: inherit;
    }
    .defs dd {
      margin: 0 0 0.25rem;
      color: var(--muted);
    }
  `,
})
export class DashboardPage {
  private api = inject(AdminApiService);
  protected period = signal<Period>(defaultPeriod());
  protected groupBy = signal<'box' | 'box_product'>('box');

  protected summary = signal<DashboardSummary | null>(null);
  protected loadingSummary = signal(true);
  protected summaryError = signal<ApiError | null>(null);
  protected perf = signal<BoxPerformance | null>(null);
  protected loadingBoxes = signal(true);
  protected boxesError = signal<ApiError | null>(null);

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
    this.loadBoxes();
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