import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { BehaviorSubject, catchError, combineLatest, of, switchMap, tap } from 'rxjs';
import { AdminApiService, ExportFormat, saveFile } from '../core/admin/admin-api.service';
import { AdminAuthService } from '../core/admin/admin-auth';
import { ApiError } from '../core/api/api-error';
import { AdminOrder, AdminOrderList } from '../core/models/admin.models';
import { OrderStatus } from '../core/models/api.models';
import { FrDatePipe, XofPipe } from '../shared/ui/format';
import { OrderStatusBadge, PaymentStatusBadge } from '../shared/ui/order-badges';
import { StateView } from '../shared/ui/state-view';
import { ThumbStrip } from '../shared/ui/thumb';
import { ToastService } from '../shared/ui/toast';

const STATUS_TABS: { value: OrderStatus | ''; label: string }[] = [
  { value: '', label: 'Toutes' },
  { value: 'pending', label: 'À valider' },
  { value: 'preparing', label: 'En préparation' },
  { value: 'ready_for_pickup', label: 'Prêtes' },
  { value: 'collected', label: 'Retirées' },
  { value: 'cancelled', label: 'Annulées' },
];

export function customerName(o: AdminOrder): string {
  const first = o.customer?.first_name ?? o.customer_first_name ?? '';
  const last = o.customer?.last_name ?? o.customer_last_name ?? '';
  return `${first} ${last}`.trim() || '—';
}

@Component({
  selector: 'app-admin-orders',
  imports: [
    RouterLink,
    XofPipe,
    FrDatePipe,
    StateView,
    OrderStatusBadge,
    PaymentStatusBadge,
    ThumbStrip,
  ],
  template: `
    <div class="row-between head">
      <h1 class="h1">Commandes & Click & Collect</h1>
    </div>

    @if (auth.can('orders.manage')) {
      <form class="panel pickup" (submit)="$event.preventDefault(); lookup(code.value)">
        <div class="field grow">
          <label for="pc">Retrait au comptoir</label>
          <input
            #code
            id="pc"
            class="input num"
            placeholder="Code de retrait (6 caractères) ou contenu du QR de retrait"
            autocomplete="off"
            autocapitalize="characters"
          />
        </div>
        <button type="submit" class="btn btn-primary" [disabled]="looking()">
          Retrouver la commande
        </button>
        @if (lookupError(); as e) {
          <p class="notice notice-error full" role="alert">
            {{ e.status === 404 ? 'Aucune commande ne correspond à ce code.' : e.message }}
          </p>
        }
      </form>
    }

    <div class="tabs" role="tablist" aria-label="Filtrer par statut">
      @for (t of tabs; track t.value) {
        <button
          role="tab"
          type="button"
          [attr.aria-selected]="(params()['status'] ?? '') === t.value"
          (click)="set({ status: t.value || null })"
        >
          {{ t.label }}
          @if (t.value && counts()[t.value] !== undefined) {
            <span class="cnt num">{{ counts()[t.value] }}</span>
          }
        </button>
      }
    </div>

    <form
      class="filters"
      (submit)="
        $event.preventDefault();
        set({
          search: q.value.trim() || null,
          date_from: df.value || null,
          date_to: dt.value || null,
        })
      "
    >
      <div class="field grow">
        <label for="oq">Recherche</label
        ><input
          #q
          id="oq"
          class="input"
          type="search"
          [value]="params()['search'] ?? ''"
          placeholder="Référence, nom ou téléphone"
        />
      </div>
      <div class="field">
        <label for="odf">Du</label
        ><input #df id="odf" class="input" type="date" [value]="params()['date_from'] ?? ''" />
      </div>
      <div class="field">
        <label for="odt">Au</label
        ><input #dt id="odt" class="input" type="date" [value]="params()['date_to'] ?? ''" />
      </div>
      <div class="field">
        <label for="opay">Paiement</label>
        <select
          id="opay"
          class="select"
          [value]="params()['payment_status'] ?? ''"
          (change)="set({ payment_status: $any($event.target).value || null })"
        >
          <option value="">Tous</option>
          <option value="unpaid">Non payée</option>
          <option value="pending">Paiement en cours</option>
          <option value="paid">Payée</option>
          <option value="failed">Paiement échoué</option>
        </select>
      </div>
      <button class="btn btn-secondary btn-sm" type="submit">Filtrer</button>
      @if (canExport()) {
        <div class="export" role="group" aria-label="Exporter les commandes filtrées">
          <button
            class="btn btn-sm"
            type="button"
            [disabled]="exporting()"
            (click)="exportFile('xlsx')"
            title="Commandes correspondant aux filtres, en classeur Excel"
          >
            {{ exporting() ? 'Export en cours…' : 'Exporter (Excel)' }}
          </button>
          <button
            class="btn btn-sm csv"
            type="button"
            [disabled]="exporting()"
            (click)="exportFile('csv')"
            title="Mêmes commandes, au format CSV"
            aria-label="Exporter en CSV"
          >
            CSV
          </button>
        </div>
      }
    </form>

    <app-state
      [loading]="loading()"
      [error]="error()"
      [empty]="!!list() && list()!.results.length === 0"
      emptyText="Aucune commande pour ces critères."
      (retry)="reload()"
    >
      <div class="table-wrap">
        <table class="table fiches">
          <thead>
            <tr>
              <th>Référence</th>
              <th>Articles</th>
              <th>Date</th>
              <th>Client</th>
              <th>Retrait</th>
              <th>Source</th>
              <th class="r">Total</th>
              <th>Commande</th>
              <th>Paiement</th>
            </tr>
          </thead>
          <tbody>
            @for (o of list()?.results ?? []; track o.id) {
              <tr>
                <td data-label="Référence">
                  <a [routerLink]="['/admin/orders', o.id]" class="num"
                    ><strong>{{ o.public_reference }}</strong></a
                  >
                </td>
                <td data-label="Articles">
                  <a [routerLink]="['/admin/orders', o.id]" class="thumbs" tabindex="-1">
                    <app-thumb-strip [items]="o.items_preview" [max]="3" [size]="40" />
                  </a>
                  <span class="small muted">{{ o.items_count }} unité(s)</span>
                </td>
                <td class="nowrap" data-label="Date">{{ o.created_at | frDate }}</td>
                <td data-label="Client">{{ name(o) }}</td>
                <td [class.vide]="!o.pickup_point" data-label="Retrait">
                  {{ o.pickup_point?.name ?? '—' }}
                </td>
                <td [class.vide]="!o.source_box" data-label="Source">
                  {{ o.source_box?.code ?? '—' }}
                </td>
                <td class="r num" data-label="Total">{{ o.total_xof | xof }}</td>
                <td data-label="Commande">
                  <app-order-status [status]="o.status" [label]="o.status_label" />
                </td>
                <td data-label="Paiement">
                  <app-payment-status
                    [status]="o.payment_status"
                    [label]="o.payment_status_label"
                  />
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
            (click)="page(-1)"
          >
            Précédent
          </button>
          <span class="small">Page {{ currentPage() }} — {{ list()!.count }} commandes</span>
          <button type="button" class="btn btn-sm" [disabled]="!list()?.next" (click)="page(1)">
            Suivant
          </button>
        </nav>
      }
    </app-state>
  `,
  styles: `
    .head {
      margin-bottom: 1rem;
    }
    .thumbs {
      display: block;
      min-width: 9.5rem;
      text-decoration: none;
    }
    .h1 {
      font-size: var(--fs-2xl);
      margin: 0;
    }
    .pickup {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
      align-items: flex-end;
      margin-bottom: 1.25rem;
      border-left: 4px solid var(--green);
    }
    .grow {
      flex: 1;
      min-width: 220px;
    }
    .full {
      flex-basis: 100%;
      margin: 0;
    }
    .tabs {
      display: flex;
      gap: 0.25rem;
      border-bottom: 1px solid var(--line);
      margin-bottom: 1rem;
      overflow-x: auto;
    }
    .tabs button {
      display: inline-flex;
      gap: 0.375rem;
      align-items: center;
      border: 0;
      background: none;
      padding: 0.75rem 1rem;
      font: inherit;
      font-weight: 700;
      color: var(--muted);
      cursor: pointer;
      border-bottom: 3px solid transparent;
      margin-bottom: -1px;
      white-space: nowrap;
    }
    .tabs button[aria-selected='true'] {
      color: var(--green);
      border-bottom-color: var(--green);
    }
    .cnt {
      min-width: 1.5rem;
      padding: 0 0.375rem;
      border-radius: 999px;
      background: var(--surface);
      font-size: var(--fs-xs);
      color: var(--ink);
    }
    .filters {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
      align-items: flex-end;
      margin-bottom: 1rem;
    }
    .filters .input,
    .filters .select {
      min-height: 40px;
    }
    .export {
      display: inline-flex;
    }
    .export .btn {
      white-space: nowrap;
    }
    @media (max-width: 900px) {
      .export {
        grid-column: 1 / -1;
        display: flex;
        width: 100%;
      }
      .export .btn:first-child {
        flex: 1;
      }
    }
    .export .btn:first-child {
      border-top-right-radius: 0;
      border-bottom-right-radius: 0;
    }
    .export .csv {
      border-top-left-radius: 0;
      border-bottom-left-radius: 0;
      margin-left: -1px;
      font-weight: 600;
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
export class OrdersPage {
  private api = inject(AdminApiService);
  protected auth = inject(AdminAuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  protected tabs = STATUS_TABS;

  protected params = toSignal(this.route.queryParams, { initialValue: {} as Params });
  protected currentPage = computed(() => Number(this.params()['page'] ?? 1));
  protected list = signal<AdminOrderList | null>(null);
  protected counts = computed(() => this.list()?.meta?.status_counts ?? {});
  protected loading = signal(true);
  protected error = signal<ApiError | null>(null);
  protected looking = signal(false);
  protected lookupError = signal<ApiError | null>(null);
  private reload$ = new BehaviorSubject<void>(undefined);
  protected name = customerName;
  private toast = inject(ToastService);
  protected exporting = signal(false);
  /** Les commandes contiennent des données personnelles : lecture des commandes ET droit d'export. */
  protected canExport = computed(
    () => this.auth.can('orders.view') && this.auth.can('analytics.export'),
  );

  constructor() {
    combineLatest([this.route.queryParams, this.reload$])
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
        }),
        switchMap(([p]) =>
          this.api
            .orders({ page_size: 25, ...p })
            .pipe(catchError((e: ApiError) => (this.error.set(e), of(null)))),
        ),
      )
      .subscribe((r) => {
        this.list.set(r);
        this.loading.set(false);
      });
  }

  protected set(p: Params): void {
    this.router.navigate([], { queryParams: { ...p, page: null }, queryParamsHandling: 'merge' });
  }

  protected page(delta: number): void {
    const next = this.currentPage() + delta;
    this.router.navigate([], {
      queryParams: { page: next > 1 ? next : null },
      queryParamsHandling: 'merge',
    });
  }

  protected reload(): void {
    this.reload$.next();
  }

  /** Exporte toutes les commandes des filtres actifs (sans pagination). */
  protected exportFile(format: ExportFormat): void {
    const { page: _page, ...filters } = this.params();
    this.exporting.set(true);
    this.api.exportFile('orders', format, filters).subscribe({
      next: (file) => {
        this.exporting.set(false);
        saveFile(file);
      },
      error: (e: ApiError) => {
        this.exporting.set(false);
        this.toast.show(e.message, 'error', 6000);
      },
    });
  }

  protected lookup(raw: string): void {
    const code = raw.trim().toUpperCase();
    if (!code) return;
    this.looking.set(true);
    this.lookupError.set(null);
    this.api.pickupLookup(code).subscribe({
      next: (o) => {
        this.looking.set(false);
        this.router.navigate(['/admin/orders', o.id], { queryParams: { retrait: 1 } });
      },
      error: (e: ApiError) => {
        this.looking.set(false);
        this.lookupError.set(e);
      },
    });
  }
}
