import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { BehaviorSubject, catchError, combineLatest, of, switchMap, tap } from 'rxjs';
import { AdminApiService } from '../core/admin/admin-api.service';
import { AdminAuthService } from '../core/admin/admin-auth';
import { ApiError } from '../core/api/api-error';
import { AdminCategory, AdminProduct, StockAlert } from '../core/models/admin.models';
import { Paginated } from '../core/models/api.models';
import { AvailabilityBadge } from '../shared/ui/availability-badge';
import { XofPipe } from '../shared/ui/format';
import { StateView } from '../shared/ui/state-view';
import { Thumb } from '../shared/ui/thumb';
import { ToastService } from '../shared/ui/toast';

type Tab = 'produits' | 'categories' | 'alertes';

@Component({
  selector: 'app-admin-products',
  imports: [RouterLink, ReactiveFormsModule, XofPipe, StateView, AvailabilityBadge, Thumb],
  template: `
    <div class="row-between head">
      <h1 class="h1">Catalogue & stocks</h1>
      @if (auth.can('catalog.manage')) {
        <a routerLink="/admin/products/new" class="btn btn-primary">Nouveau produit</a>
      }
    </div>

    <div class="tabs" role="tablist">
      <button
        role="tab"
        type="button"
        [attr.aria-selected]="tab() === 'produits'"
        (click)="setTab('produits')"
      >
        Produits
      </button>
      <button
        role="tab"
        type="button"
        [attr.aria-selected]="tab() === 'categories'"
        (click)="setTab('categories')"
      >
        Catégories
      </button>
      @if (auth.can('stock.view')) {
        <button
          role="tab"
          type="button"
          [attr.aria-selected]="tab() === 'alertes'"
          (click)="setTab('alertes')"
        >
          Alertes de stock
        </button>
      }
    </div>

    @switch (tab()) {
      @case ('produits') {
        <form class="filters" (submit)="$event.preventDefault(); set({ search: q.value || null })">
          <div class="field grow">
            <label for="pq">Recherche</label>
            <input
              #q
              id="pq"
              class="input"
              type="search"
              [value]="params()['search'] ?? ''"
              placeholder="Nom ou référence"
            />
          </div>
          <div class="field">
            <label for="pc">Catégorie</label>
            <select
              id="pc"
              class="select"
              [value]="params()['category'] ?? ''"
              (change)="set({ category: $any($event.target).value || null })"
            >
              <option value="">Toutes</option>
              @for (c of categories(); track c.id) {
                <option [value]="c.id">{{ c.name }}</option>
              }
            </select>
          </div>
          <div class="field">
            <label for="pa">État</label>
            <select
              id="pa"
              class="select"
              [value]="params()['is_active'] ?? ''"
              (change)="set({ is_active: $any($event.target).value || null })"
            >
              <option value="">Actifs et inactifs</option>
              <option value="true">Actifs</option>
              <option value="false">Désactivés</option>
            </select>
          </div>
          <div class="field">
            <label for="ps">Stock</label>
            <select
              id="ps"
              class="select"
              [value]="stockFilter()"
              (change)="setStock($any($event.target).value)"
            >
              <option value="">Tous</option>
              <option value="low">Stock faible</option>
              <option value="out">Rupture</option>
            </select>
          </div>
          <button class="btn btn-secondary btn-sm" type="submit">Rechercher</button>
        </form>

        <app-state
          [loading]="loading()"
          [error]="error()"
          [empty]="!!list() && list()!.results.length === 0"
          emptyText="Aucun produit ne correspond à ces filtres."
          (retry)="reload()"
        >
          <div class="table-wrap">
            <table class="table fiches">
              <thead>
                <tr>
                  <th class="ph"><span class="sr-only">Photo</span></th>
                  <th>Référence</th>
                  <th>Produit</th>
                  <th>Catégorie</th>
                  <th class="r">Prix</th>
                  <th>Disponibilité</th>
                  <th class="r">Stock total</th>
                  <th>État</th>
                </tr>
              </thead>
              <tbody>
                @for (p of list()?.results ?? []; track p.id) {
                  <tr>
                    <td class="ph" data-label="Photo">
                      <a [routerLink]="['/admin/products', p.id]" tabindex="-1">
                        <app-thumb [src]="p.thumbnail_url" [alt]="p.name" [size]="48" />
                      </a>
                    </td>
                    <td class="num" data-label="Référence">{{ p.reference }}</td>
                    <td class="titre" data-label="Produit">
                      <a [routerLink]="['/admin/products', p.id]"
                        ><strong>{{ p.name }}</strong></a
                      >
                    </td>
                    <td data-label="Catégorie">{{ catName(p) }}</td>
                    <td class="r num" data-label="Prix">{{ p.price_xof | xof }}</td>
                    <td data-label="Disponibilité">
                      @if (p.availability) {
                        <app-availability-badge
                          [availability]="p.availability"
                          [label]="p.availability_label ?? p.availability"
                        />
                      } @else {
                        —
                      }
                    </td>
                    <td class="r num" data-label="Stock total">{{ p.total_stock ?? '—' }}</td>
                    <td data-label="État">
                      @if (p.is_active) {
                        <span class="badge badge-green">Actif</span>
                      } @else {
                        <span class="badge badge-grey">Désactivé</span>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          @if ((list()?.count ?? 0) > pageSize) {
            <nav class="pager" aria-label="Pagination">
              <button
                type="button"
                class="btn btn-sm"
                [disabled]="!list()?.previous"
                (click)="page(-1)"
              >
                Précédent
              </button>
              <span class="small">Page {{ currentPage() }} — {{ list()!.count }} produits</span>
              <button type="button" class="btn btn-sm" [disabled]="!list()?.next" (click)="page(1)">
                Suivant
              </button>
            </nav>
          }
        </app-state>
      }

      @case ('categories') {
        <div class="cat-grid">
          <app-state
            [loading]="catLoading()"
            [error]="catError()"
            [empty]="categories().length === 0"
            emptyText="Aucune catégorie."
            (retry)="loadCategories()"
          >
            <div class="table-wrap">
              <table class="table fiches">
                <thead>
                  <tr>
                    <th>Nom</th>
                    <th>Catégorie parente</th>
                    <th class="r">Produits</th>
                    <th>État</th>
                    @if (auth.can('catalog.manage')) {
                      <th></th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (c of categories(); track c.id) {
                    <tr>
                      <td data-label="Nom">
                        <div class="prod">
                          <app-thumb [src]="c.image_url" [alt]="c.name" [size]="40" />
                          <span>
                            <strong>{{ c.name }}</strong
                            ><br /><span class="small muted">{{ c.slug }}</span>
                          </span>
                        </div>
                      </td>
                      <td data-label="Catégorie parente">{{ parentName(c) }}</td>
                      <td class="r num" data-label="Produits">{{ c.product_count ?? '—' }}</td>
                      <td data-label="État">
                        @if (c.is_active) {
                          <span class="badge badge-green">Publiée</span>
                        } @else {
                          <span class="badge badge-grey">Masquée</span>
                        }
                      </td>
                      @if (auth.can('catalog.manage')) {
                        <td class="act r">
                          <button type="button" class="btn btn-sm" (click)="toggleCategory(c)">
                            {{ c.is_active ? 'Masquer' : 'Publier' }}
                          </button>
                        </td>
                      }
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </app-state>

          @if (auth.can('catalog.manage')) {
            <form class="panel cat-form" [formGroup]="catForm" (ngSubmit)="createCategory()">
              <h2 class="h3">Nouvelle catégorie</h2>
              <div class="field">
                <label for="cn">Nom</label>
                <input
                  id="cn"
                  class="input"
                  formControlName="name"
                  [attr.aria-invalid]="catErrors()['name'] ? true : null"
                />
                @if (catErrors()['name']) {
                  <p class="error">{{ catErrors()['name'] }}</p>
                }
              </div>
              <div class="field">
                <label for="cp">Catégorie parente <span class="optional">(facultatif)</span></label>
                <select id="cp" class="select" formControlName="parent">
                  <option [ngValue]="null">Aucune</option>
                  @for (c of rootCategories(); track c.id) {
                    <option [ngValue]="c.id">{{ c.name }}</option>
                  }
                </select>
              </div>
              <label class="check"
                ><input type="checkbox" formControlName="is_active" /> Publier immédiatement</label
              >
              @if (catSubmitError()) {
                <p class="notice notice-error">{{ catSubmitError()!.message }}</p>
              }
              <button
                class="btn btn-primary"
                type="submit"
                [disabled]="catForm.invalid || catSaving()"
              >
                Créer la catégorie
              </button>
            </form>
          }
        </div>
      }

      @case ('alertes') {
        <app-state
          [loading]="alertsLoading()"
          [error]="alertsError()"
          [empty]="alerts().length === 0"
          emptyText="Aucune variante en stock faible ou en rupture."
          (retry)="loadAlerts()"
        >
          <div class="table-wrap">
            <table class="table fiches">
              <thead>
                <tr>
                  <th>Produit</th>
                  <th>Variante</th>
                  <th>SKU</th>
                  <th class="r">Stock</th>
                  <th class="r">Seuil</th>
                  <th>État</th>
                </tr>
              </thead>
              <tbody>
                @for (a of alerts(); track a.sku) {
                  <tr>
                    <td data-label="Produit">
                      <div class="prod">
                        <app-thumb
                          [src]="a.product?.thumbnail_url"
                          [alt]="a.product?.name ?? a.product_name ?? ''"
                          [size]="44"
                        />
                        @if (a.product) {
                          <a [routerLink]="['/admin/products', a.product.id]">{{
                            a.product.name
                          }}</a>
                        } @else {
                          {{ a.product_name ?? '—' }}
                        }
                      </div>
                    </td>
                    <td data-label="Variante">{{ a.label ?? '—' }}</td>
                    <td class="num" data-label="SKU">{{ a.sku }}</td>
                    <td class="r num" data-label="Stock">
                      <strong>{{ a.stock_quantity }}</strong>
                    </td>
                    <td class="r num" data-label="Seuil">
                      {{ a.low_stock_threshold ?? 'par défaut' }}
                    </td>
                    <td data-label="État">
                      @if (a.stock_quantity === 0) {
                        <span class="badge badge-red">Rupture</span>
                      } @else {
                        <span class="badge badge-orange">Stock faible</span>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </app-state>
      }
    }
  `,
  styles: `
    .head {
      margin-bottom: 1rem;
    }
    .ph {
      width: 64px;
    }
    .ph a {
      display: inline-block;
    }
    .prod {
      display: flex;
      gap: 0.75rem;
      align-items: center;
    }
    .h1 {
      font-size: var(--fs-2xl);
      margin: 0;
    }
    .h3 {
      font-size: var(--fs-lg);
    }
    .tabs {
      display: flex;
      gap: 0.25rem;
      border-bottom: 1px solid var(--line);
      margin-bottom: 1.25rem;
      overflow-x: auto;
    }
    .tabs button {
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
    .filters {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
      align-items: flex-end;
      margin-bottom: 1rem;
    }
    .filters .grow {
      flex: 1;
      min-width: 200px;
    }
    .filters .select,
    .filters .input {
      min-height: 40px;
    }
    .pager {
      display: flex;
      justify-content: center;
      gap: 1rem;
      align-items: center;
      margin-top: 1rem;
    }
    .cat-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 320px;
      gap: 1.5rem;
      align-items: start;
    }
    .cat-form {
      display: grid;
      gap: 1rem;
    }
    .error {
      color: var(--danger);
      font-size: var(--fs-sm);
      font-weight: 600;
      margin: 0;
    }
    @media (max-width: 960px) {
      .cat-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class ProductsPage {
  private api = inject(AdminApiService);
  protected auth = inject(AdminAuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toast = inject(ToastService);
  private fb = inject(FormBuilder);
  protected pageSize = 25;

  protected params = toSignal(this.route.queryParams, { initialValue: {} as Params });
  protected tab = computed<Tab>(() =>
    ['categories', 'alertes'].includes(this.params()['onglet'])
      ? this.params()['onglet']
      : 'produits',
  );
  protected currentPage = computed(() => Number(this.params()['page'] ?? 1));
  protected stockFilter = computed(() =>
    this.params()['low_stock'] === 'true'
      ? 'low'
      : this.params()['availability'] === 'out_of_stock'
        ? 'out'
        : '',
  );

  protected list = signal<Paginated<AdminProduct> | null>(null);
  protected loading = signal(true);
  protected error = signal<ApiError | null>(null);
  private reload$ = new BehaviorSubject<void>(undefined);

  protected categories = signal<AdminCategory[]>([]);
  protected catLoading = signal(true);
  protected catError = signal<ApiError | null>(null);
  protected rootCategories = computed(() => this.categories().filter((c) => !c.parent));
  protected catForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(120)]],
    parent: [null as number | null],
    is_active: [true],
  });
  protected catSaving = signal(false);
  protected catSubmitError = signal<ApiError | null>(null);
  protected catErrors = signal<Record<string, string>>({});

  protected alerts = signal<StockAlert[]>([]);
  protected alertsLoading = signal(false);
  protected alertsError = signal<ApiError | null>(null);

  constructor() {
    this.loadCategories();
    combineLatest([this.route.queryParams, this.reload$])
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
        }),
        switchMap(([p]) => {
          const { onglet, ...filters } = p;
          void onglet;
          return this.api
            .products({ page_size: this.pageSize, ...filters })
            .pipe(catchError((e: ApiError) => (this.error.set(e), of(null))));
        }),
      )
      .subscribe((r) => {
        this.list.set(r);
        this.loading.set(false);
      });
    if (this.tab() === 'alertes') this.loadAlerts();
  }

  protected setTab(t: Tab): void {
    this.router.navigate([], { queryParams: t === 'produits' ? {} : { onglet: t } });
    if (t === 'alertes') this.loadAlerts();
  }

  protected set(p: Params): void {
    this.router.navigate([], { queryParams: { ...p, page: null }, queryParamsHandling: 'merge' });
  }

  protected setStock(v: string): void {
    this.set({
      low_stock: v === 'low' ? 'true' : null,
      availability: v === 'out' ? 'out_of_stock' : null,
    });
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

  protected catName(p: AdminProduct): string {
    if (typeof p.category === 'object') return p.category.name;
    return this.categories().find((c) => c.id === p.category)?.name ?? '—';
  }

  protected parentName(c: AdminCategory): string {
    return c.parent ? (this.categories().find((x) => x.id === c.parent)?.name ?? '—') : '—';
  }

  loadCategories(): void {
    this.catLoading.set(true);
    this.catError.set(null);
    this.api.categories().subscribe({
      next: (c) => {
        this.categories.set(c);
        this.catLoading.set(false);
      },
      error: (e: ApiError) => {
        this.catError.set(e);
        this.catLoading.set(false);
      },
    });
  }

  protected createCategory(): void {
    if (this.catForm.invalid) return;
    this.catSaving.set(true);
    this.catSubmitError.set(null);
    this.catErrors.set({});
    this.api.createCategory(this.catForm.getRawValue()).subscribe({
      next: (c) => {
        this.categories.update((list) => [...list, c]);
        this.catForm.reset({ name: '', parent: null, is_active: true });
        this.catSaving.set(false);
        this.toast.show(`Catégorie « ${c.name} » créée.`);
      },
      error: (e: ApiError) => {
        this.catSaving.set(false);
        this.catSubmitError.set(e);
        this.catErrors.set(
          Object.fromEntries(Object.entries(e.fieldErrors()).map(([k, v]) => [k, v[0]])),
        );
      },
    });
  }

  protected toggleCategory(c: AdminCategory): void {
    this.api.updateCategory(c.id, { is_active: !c.is_active }).subscribe({
      next: (u) => {
        this.categories.update((list) => list.map((x) => (x.id === u.id ? { ...x, ...u } : x)));
        this.toast.show(u.is_active ? 'Catégorie publiée.' : 'Catégorie masquée.');
      },
      error: (e: ApiError) => this.toast.show(e.message, 'error'),
    });
  }

  loadAlerts(): void {
    this.alertsLoading.set(true);
    this.alertsError.set(null);
    this.api.stockAlerts().subscribe({
      next: (a) => {
        this.alerts.set(a);
        this.alertsLoading.set(false);
      },
      error: (e: ApiError) => {
        this.alertsError.set(e);
        this.alertsLoading.set(false);
      },
    });
  }
}
