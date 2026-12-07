import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { BehaviorSubject, catchError, combineLatest, of, switchMap, tap } from 'rxjs';
import { AdminApiService } from '../core/admin/admin-api.service';
import { ApiError } from '../core/api/api-error';
import { AdminBox, AdminProduct, AdminTrackingEvent, EventType } from '../core/models/admin.models';
import { Paginated } from '../core/models/api.models';
import { FrDatePipe } from '../shared/ui/format';
import { StateView } from '../shared/ui/state-view';
import { refLabel } from './admin-shared';

const EVENT_LABELS: Record<EventType, string> = {
  qr_scan: 'Scan QR',
  product_view: 'Consultation produit',
  add_to_cart: 'Ajout au panier',
  remove_from_cart: 'Retrait du panier',
  checkout_started: 'Début de commande',
  order_created: 'Commande attribuée',
};
const EVENT_TONE: Record<EventType, string> = {
  qr_scan: 'badge-orange',
  product_view: 'badge-blue',
  add_to_cart: 'badge-green',
  remove_from_cart: 'badge-grey',
  checkout_started: 'badge-blue',
  order_created: 'badge-green',
};

@Component({
  selector: 'app-admin-tracking',
  imports: [StateView, FrDatePipe],
  template: `
    <h1 class="h1">Traçabilité</h1>
    <p class="small muted intro">
      Tunnel enregistré par le serveur : scan → consultation → ajout au panier → commande attribuée.
      Horodatage serveur ; les visiteurs sont anonymes (identifiant tronqué).
    </p>

    <form
      class="filters"
      (submit)="
        $event.preventDefault();
        set({
          date_from: df.value || null,
          date_to: dt.value || null,
          qr: qr.value.trim().toUpperCase() || null,
        })
      "
    >
      <div class="field">
        <label for="te">Événement</label>
        <select
          id="te"
          class="select"
          [value]="params()['event_type'] ?? ''"
          (change)="set({ event_type: $any($event.target).value || null })"
        >
          <option value="">Tous</option>
          @for (t of types; track t) {
            <option [value]="t">{{ labels[t] }}</option>
          }
        </select>
      </div>
      <div class="field">
        <label for="tb">Box</label>
        <select
          id="tb"
          class="select"
          [value]="params()['box'] ?? ''"
          (change)="set({ box: $any($event.target).value || null })"
        >
          <option value="">Toutes</option>
          @for (b of boxes(); track b.id) {
            <option [value]="b.id">{{ b.code }}</option>
          }
        </select>
      </div>
      <div class="field">
        <label for="tp">Produit</label>
        <select
          id="tp"
          class="select"
          [value]="params()['product'] ?? ''"
          (change)="set({ product: $any($event.target).value || null })"
        >
          <option value="">Tous</option>
          @for (p of products(); track p.id) {
            <option [value]="p.id">{{ p.name }}</option>
          }
        </select>
      </div>
      <div class="field">
        <label for="tc">Canal</label>
        <select
          id="tc"
          class="select"
          [value]="params()['channel'] ?? ''"
          (change)="set({ channel: $any($event.target).value || null })"
        >
          <option value="">Tous</option>
          <option value="web">Web</option>
          <option value="android">Android</option>
          <option value="ios">iOS</option>
        </select>
      </div>
      <div class="field">
        <label for="tq">Code QR</label
        ><input #qr id="tq" class="input num" [value]="params()['qr'] ?? ''" />
      </div>
      <div class="field">
        <label for="tdf">Du</label
        ><input #df id="tdf" class="input" type="date" [value]="params()['date_from'] ?? ''" />
      </div>
      <div class="field">
        <label for="tdt">Au</label
        ><input #dt id="tdt" class="input" type="date" [value]="params()['date_to'] ?? ''" />
      </div>
      <button class="btn btn-secondary btn-sm" type="submit">Filtrer</button>
      <button class="link-btn small" type="button" (click)="clear()">Effacer</button>
    </form>

    <app-state
      [loading]="loading()"
      [error]="error()"
      [empty]="!!list() && list()!.results.length === 0"
      emptyText="Aucun événement pour ces critères."
      (retry)="reload()"
    >
      <p class="small muted">{{ list()?.count ?? 0 }} événement(s)</p>
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>Date (serveur)</th>
              <th>Événement</th>
              <th>Box</th>
              <th>QR</th>
              <th>Produit</th>
              <th>Variante</th>
              <th class="r">Qté</th>
              <th>Commande</th>
              <th>Canal</th>
              <th>Visiteur</th>
            </tr>
          </thead>
          <tbody>
            @for (e of list()?.results ?? []; track e.id) {
              <tr>
                <td class="nowrap">{{ e.occurred_at | frDate }}</td>
                <td>
                  <span [class]="'badge ' + tone(e.event_type)">{{
                    labels[e.event_type] ?? e.event_type
                  }}</span>
                </td>
                <td class="num">{{ ref(e.box) }}</td>
                <td class="num">{{ ref(e.qr) }}</td>
                <td>{{ ref(e.product, 'name') }}</td>
                <td>{{ ref(e.variant, 'label') }}</td>
                <td class="r num">{{ e.quantity ?? '—' }}</td>
                <td class="num">{{ ref(e.order, 'public_reference') }}</td>
                <td>{{ e.channel }}</td>
                <td class="num muted">{{ e.visitor_id }}</td>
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
          <span class="small">Page {{ currentPage() }}</span>
          <button type="button" class="btn btn-sm" [disabled]="!list()?.next" (click)="page(1)">
            Suivant
          </button>
        </nav>
      }
      <p class="small muted">
        Les exports CSV par box, produit et période sont disponibles depuis le tableau de bord.
      </p>
    </app-state>
  `,
  styles: `
    .h1 {
      font-size: var(--fs-2xl);
      margin: 0;
    }
    .intro {
      margin: 0.25rem 0 1.25rem;
      max-width: 80ch;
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
    .filters #tq {
      width: 9rem;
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
export class TrackingPage {
  private api = inject(AdminApiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  protected labels = EVENT_LABELS;
  protected types = Object.keys(EVENT_LABELS) as EventType[];
  protected ref = refLabel;

  protected params = toSignal(this.route.queryParams, { initialValue: {} as Params });
  protected currentPage = computed(() => Number(this.params()['page'] ?? 1));
  protected list = signal<Paginated<AdminTrackingEvent> | null>(null);
  protected loading = signal(true);
  protected error = signal<ApiError | null>(null);
  protected boxes = signal<AdminBox[]>([]);
  protected products = signal<AdminProduct[]>([]);
  private reload$ = new BehaviorSubject<void>(undefined);

  constructor() {
    this.api.boxes().subscribe({ next: (b) => this.boxes.set(b), error: () => this.boxes.set([]) });
    this.api
      .products({ page_size: 100, ordering: 'name' })
      .subscribe({ next: (r) => this.products.set(r.results), error: () => this.products.set([]) });
    combineLatest([this.route.queryParams, this.reload$])
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
        }),
        switchMap(([p]) =>
          this.api
            .trackingEvents({ page_size: 50, ordering: '-occurred_at', ...p })
            .pipe(catchError((e: ApiError) => (this.error.set(e), of(null)))),
        ),
      )
      .subscribe((r) => {
        this.list.set(r);
        this.loading.set(false);
      });
  }

  protected tone(t: EventType): string {
    return EVENT_TONE[t] ?? 'badge-grey';
  }

  protected set(p: Params): void {
    this.router.navigate([], { queryParams: { ...p, page: null }, queryParamsHandling: 'merge' });
  }

  protected clear(): void {
    this.router.navigate([], { queryParams: {} });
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
}
