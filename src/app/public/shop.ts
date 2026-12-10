import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { BehaviorSubject, catchError, combineLatest, map, of, switchMap, tap } from 'rxjs';
import { ApiError, toApiError } from '../core/api/api-error';
import {
  Availability,
  Category,
  Paginated,
  ProductQuery,
  ProductSummary,
} from '../core/models/api.models';
import { AppConfigService, CatalogService } from '../core/services/public-api.service';
import { formatXof } from '../shared/ui/format';
import { ProductCard } from '../shared/ui/product-card';
import { StateView } from '../shared/ui/state-view';
import { Stars } from '../shared/ui/stars';

const PAGE_SIZE = 24;

const SORTS: { value: NonNullable<ProductQuery['ordering']> | ''; label: string }[] = [
  { value: '', label: 'Pertinence' },
  { value: 'price', label: 'Prix croissant' },
  { value: '-price', label: 'Prix décroissant' },
  { value: 'name', label: 'Nom (A → Z)' },
  { value: '-created_at', label: 'Derniers ajouts' },
  { value: '-rating', label: 'Mieux notés' },
];

/** Filtre par avis : note moyenne minimale des avis publiés. */
const RATINGS = [4, 3, 2] as const;

const AVAILABILITIES: { value: Availability; label: string }[] = [
  { value: 'in_stock', label: 'En stock' },
  { value: 'low_stock', label: 'Stock limité' },
  { value: 'coming_soon', label: 'Bientôt disponible' },
];

interface Filters {
  search: string;
  category: string;
  minPrice: number | null;
  maxPrice: number | null;
  availability: Availability | '';
  minRating: number | null;
  ordering: ProductQuery['ordering'] | '';
  page: number;
  view: 'grille' | 'liste';
}

/** Les filtres vivent dans l'URL (partageable, bouton retour cohérent). */
function readFilters(p: Params): Filters {
  const num = (v: unknown) => {
    const n = Number(v);
    return v !== undefined && v !== '' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
  };
  return {
    search: (p['recherche'] ?? '').toString(),
    category: (p['categorie'] ?? '').toString(),
    minPrice: num(p['prix_min']),
    maxPrice: num(p['prix_max']),
    availability: AVAILABILITIES.some((a) => a.value === p['dispo']) ? p['dispo'] : '',
    minRating: RATINGS.some((r) => String(r) === p['note']) ? Number(p['note']) : null,
    ordering: SORTS.some((s) => s.value === p['tri']) ? p['tri'] : '',
    page: Math.max(1, num(p['page']) ?? 1),
    view: p['vue'] === 'liste' ? 'liste' : 'grille',
  };
}

function flattenCategories(cats: Category[], depth = 0): { cat: Category; depth: number }[] {
  return cats.flatMap((c) => [
    { cat: c, depth },
    ...flattenCategories(c.children ?? [], depth + 1),
  ]);
}

@Component({
  selector: 'app-shop',
  imports: [ProductCard, StateView, Stars],
  template: `
    <div class="container page">
      <div class="top">
        <div>
          <h1 class="title">{{ heading() }}</h1>
          <p class="muted count" aria-live="polite">
            @if (loading()) {
              Recherche en cours…
            } @else if (result()) {
              {{ result()!.count }} produit{{ result()!.count > 1 ? 's' : '' }}
            }
          </p>
        </div>
        <div class="tools">
          <button
            type="button"
            class="btn btn-secondary btn-sm filters-toggle"
            [attr.aria-expanded]="filtersOpen()"
            aria-controls="filtres"
            (click)="filtersOpen.set(!filtersOpen())"
          >
            Filtres
            @if (activeCount()) {
              ({{ activeCount() }})
            }
          </button>
          <label class="sr-only" for="tri">Trier par</label>
          <select
            id="tri"
            class="select sort"
            [value]="f().ordering"
            (change)="set({ tri: $any($event.target).value || null })"
          >
            @for (s of sorts(); track s.value) {
              <option [value]="s.value">{{ s.label }}</option>
            }
          </select>
          <div class="views" role="group" aria-label="Mode d’affichage">
            <button
              type="button"
              [class.on]="f().view === 'grille'"
              [attr.aria-pressed]="f().view === 'grille'"
              (click)="set({ vue: null })"
              aria-label="Afficher en grille"
            >
              <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                <path d="M2 2h7v7H2zM11 2h7v7h-7zM2 11h7v7H2zM11 11h7v7h-7z" fill="currentColor" />
              </svg>
            </button>
            <button
              type="button"
              [class.on]="f().view === 'liste'"
              [attr.aria-pressed]="f().view === 'liste'"
              (click)="set({ vue: 'liste' })"
              aria-label="Afficher en liste"
            >
              <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                <path d="M2 3h16v3H2zM2 8.5h16v3H2zM2 14h16v3H2z" fill="currentColor" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      @if (activeChips().length) {
        <ul class="active" aria-label="Filtres actifs">
          @for (c of activeChips(); track c.key) {
            <li>
              <button type="button" class="chip" (click)="set(c.clear)">
                {{ c.label }} <span aria-hidden="true">×</span
                ><span class="sr-only">— retirer ce filtre</span>
              </button>
            </li>
          }
          <li>
            <button type="button" class="link-btn small" (click)="reset()">
              Réinitialiser les filtres
            </button>
          </li>
        </ul>
      }

      <div class="layout">
        <aside id="filtres" class="filters" [class.open]="filtersOpen()" aria-label="Filtres">
          <form (submit)="$event.preventDefault(); applySearch(s.value)" class="field">
            <label for="s">Recherche</label>
            <div class="row nowrap">
              <input
                #s
                id="s"
                class="input"
                type="search"
                [value]="f().search"
                placeholder="Nom, référence…"
              />
              <button class="btn btn-secondary btn-sm" type="submit">OK</button>
            </div>
          </form>

          <div class="field">
            <label for="cat">Catégorie</label>
            <select
              id="cat"
              class="select"
              [value]="f().category"
              (change)="set({ categorie: $any($event.target).value || null })"
            >
              <option value="">Toutes les catégories</option>
              @for (c of flatCats(); track c.cat.id) {
                <option [value]="c.cat.slug">{{ c.depth ? '— ' : '' }}{{ c.cat.name }}</option>
              }
            </select>
          </div>

          <fieldset class="field">
            <legend class="field-label">Disponibilité</legend>
            <label class="check"
              ><input
                type="radio"
                name="dispo"
                [checked]="!f().availability"
                (change)="set({ dispo: null })"
              />
              Tous les produits</label
            >
            @for (a of availabilities; track a.value) {
              <label class="check"
                ><input
                  type="radio"
                  name="dispo"
                  [checked]="f().availability === a.value"
                  (change)="set({ dispo: a.value })"
                />
                {{ a.label }}</label
              >
            }
          </fieldset>

          @if (reviewsOn()) {
            <fieldset class="field">
              <legend class="field-label">Avis clients</legend>
              <label class="check"
                ><input
                  type="radio"
                  name="note"
                  [checked]="f().minRating === null"
                  (change)="set({ note: null })"
                />
                Toutes les notes</label
              >
              @for (r of ratings; track r) {
                <label class="check rating"
                  ><input
                    type="radio"
                    name="note"
                    [checked]="f().minRating === r"
                    (change)="set({ note: r })"
                  />
                  <app-stars [value]="r" [size]="15" />
                  <span>{{ r }} et plus</span></label
                >
              }
            </fieldset>
          }

          <form class="field" (submit)="$event.preventDefault(); applyPrice(min.value, max.value)">
            <span class="field-label">Prix (F CFA)</span>
            <div class="price-row">
              <label class="sr-only" for="pmin">Prix minimum</label>
              <input
                #min
                id="pmin"
                class="input"
                type="number"
                min="0"
                step="500"
                inputmode="numeric"
                placeholder="Min"
                [value]="f().minPrice ?? ''"
              />
              <span aria-hidden="true">–</span>
              <label class="sr-only" for="pmax">Prix maximum</label>
              <input
                #max
                id="pmax"
                class="input"
                type="number"
                min="0"
                step="500"
                inputmode="numeric"
                placeholder="Max"
                [value]="f().maxPrice ?? ''"
              />
            </div>
            @if (priceError()) {
              <p class="error">{{ priceError() }}</p>
            }
            <button class="btn btn-secondary btn-sm" type="submit">Appliquer le prix</button>
          </form>

          <p class="small muted note">
            Le filtre par box vitrée n’est pas proposé : l’API publique ne l’expose pas. Il est
            disponible dans l’espace d’administration.
          </p>
          <button
            type="button"
            class="btn btn-primary btn-block close-m"
            (click)="filtersOpen.set(false)"
          >
            Voir les résultats
          </button>
        </aside>

        <section class="results" aria-label="Résultats" [attr.aria-busy]="loading()">
          <app-state
            [loading]="loading()"
            [error]="error()"
            [empty]="!!result() && result()!.results.length === 0"
            emptyText="Aucun produit ne correspond à ces critères."
            loadingText="Chargement des produits…"
            (retry)="reload()"
          >
            <button empty-action type="button" class="btn btn-secondary btn-sm" (click)="reset()">
              Réinitialiser les filtres
            </button>
            <div [class.grid]="f().view === 'grille'" [class.list]="f().view === 'liste'">
              @for (p of result()?.results ?? []; track p.id) {
                <app-product-card [product]="p" [compact]="f().view === 'liste'" />
              }
            </div>
            @if (pages() > 1) {
              <nav class="pager" aria-label="Pagination">
                <button
                  type="button"
                  class="btn btn-sm"
                  [disabled]="f().page <= 1"
                  (click)="goPage(f().page - 1)"
                >
                  Précédent
                </button>
                <span class="small num">Page {{ f().page }} sur {{ pages() }}</span>
                <button
                  type="button"
                  class="btn btn-sm"
                  [disabled]="f().page >= pages()"
                  (click)="goPage(f().page + 1)"
                >
                  Suivant
                </button>
              </nav>
            }
          </app-state>
        </section>
      </div>
    </div>
  `,
  styles: `
    .top {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 1rem;
      flex-wrap: wrap;
      margin-bottom: 1rem;
    }
    .title {
      font-size: var(--fs-2xl);
      margin: 0;
    }
    .count {
      margin: 0.25rem 0 0;
    }
    .tools {
      display: flex;
      gap: 0.5rem;
      align-items: center;
    }
    .sort {
      min-height: 40px;
      width: auto;
    }
    .views {
      display: flex;
      border: 1.5px solid var(--line-strong);
      border-radius: var(--r-sm);
      overflow: hidden;
    }
    .views button {
      width: 40px;
      height: 37px;
      display: grid;
      place-items: center;
      border: 0;
      background: var(--white);
      color: var(--muted);
      cursor: pointer;
    }
    .views button.on {
      background: var(--green-soft);
      color: var(--green);
    }
    .active {
      list-style: none;
      padding: 0;
      margin: 0 0 1.25rem;
      display: flex;
      gap: 0.5rem;
      flex-wrap: wrap;
      align-items: center;
    }
    .chip {
      display: inline-flex;
      gap: 0.375rem;
      align-items: center;
      padding: 0.3rem 0.75rem;
      border: 1.5px solid var(--green);
      border-radius: 999px;
      background: var(--green-soft);
      color: var(--green-strong);
      font: inherit;
      font-size: var(--fs-sm);
      font-weight: 600;
      cursor: pointer;
    }
    .chip:hover {
      background: var(--white);
    }
    .layout {
      display: grid;
      grid-template-columns: 250px minmax(0, 1fr);
      gap: 2rem;
      align-items: start;
    }
    .filters {
      position: sticky;
      top: calc(var(--header-h) + 1rem);
      display: grid;
      gap: 1.25rem;
    }
    fieldset {
      border: 0;
      padding: 0;
      margin: 0;
    }
    legend {
      margin-bottom: 0.375rem;
    }
    .check.rating {
      align-items: center;
    }
    .check.rating input {
      margin-top: 0;
    }
    .price-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
      gap: 0.5rem;
      align-items: center;
    }
    .note {
      margin: 0;
    }
    .close-m,
    .filters-toggle {
      display: none;
    }
    .grid {
      display: grid;
      gap: 1rem;
      grid-template-columns: repeat(auto-fill, minmax(min(210px, 100%), 1fr));
    }
    .list {
      display: grid;
      gap: 0.75rem;
    }
    .pager {
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 1rem;
      margin-top: 2rem;
    }
    @media (max-width: 860px) {
      .layout {
        grid-template-columns: minmax(0, 1fr);
      }
      .filters-toggle,
      .close-m {
        display: inline-flex;
      }
      .filters {
        display: none;
        position: static;
        padding: 1rem;
        border: 1px solid var(--line);
        border-radius: var(--r-md);
        background: var(--surface);
      }
      .filters.open {
        display: grid;
      }
      .tools {
        width: 100%;
      }
      .sort {
        flex: 1;
      }
    }
    @media (max-width: 640px) {
      .grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 0.625rem;
      }
      .tools > .btn,
      .sort,
      .views button {
        min-height: 42px;
      }
      .sort {
        min-width: 0;
        padding-inline: 0.625rem;
      }
      .pager {
        gap: 0.5rem;
      }
    }
  `,
})
export class ShopPage {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private catalog = inject(CatalogService);

  private config = inject(AppConfigService);
  protected reviewsOn = computed(() => this.config.current()?.features.reviews === true);
  protected sorts = computed(() =>
    this.reviewsOn() ? SORTS : SORTS.filter((s) => s.value !== '-rating'),
  );
  protected readonly ratings = RATINGS;
  protected availabilities = AVAILABILITIES;
  protected filtersOpen = signal(false);
  protected loading = signal(true);
  protected error = signal<ApiError | null>(null);
  protected result = signal<Paginated<ProductSummary> | null>(null);
  protected priceError = signal<string | null>(null);

  protected f = toSignal(this.route.queryParams.pipe(map(readFilters)), {
    initialValue: readFilters({}),
  });
  private cats = toSignal(this.catalog.categories().pipe(catchError(() => of([] as Category[]))), {
    initialValue: [],
  });
  protected flatCats = computed(() => flattenCategories(this.cats()));
  private reload$ = new BehaviorSubject<void>(undefined);

  protected pages = computed(() => Math.max(1, Math.ceil((this.result()?.count ?? 0) / PAGE_SIZE)));
  protected heading = computed(() => {
    const cat = this.flatCats().find((c) => c.cat.slug === this.f().category)?.cat.name;
    if (this.f().search) return `Résultats pour « ${this.f().search} »`;
    return cat ?? 'Toute la boutique';
  });

  protected activeChips = computed(() => {
    const f = this.f();
    const chips: { key: string; label: string; clear: Params }[] = [];
    if (f.search) chips.push({ key: 's', label: `« ${f.search} »`, clear: { recherche: null } });
    if (f.category) {
      const name = this.flatCats().find((c) => c.cat.slug === f.category)?.cat.name ?? f.category;
      chips.push({ key: 'c', label: name, clear: { categorie: null } });
    }
    if (f.availability)
      chips.push({
        key: 'a',
        label: AVAILABILITIES.find((a) => a.value === f.availability)!.label,
        clear: { dispo: null },
      });
    if (f.minRating !== null)
      chips.push({ key: 'note', label: `${f.minRating}★ et plus`, clear: { note: null } });
    if (f.minPrice !== null)
      chips.push({ key: 'min', label: `Dès ${formatXof(f.minPrice)}`, clear: { prix_min: null } });
    if (f.maxPrice !== null)
      chips.push({
        key: 'max',
        label: `Jusqu’à ${formatXof(f.maxPrice)}`,
        clear: { prix_max: null },
      });
    return chips;
  });
  protected activeCount = computed(() => this.activeChips().length);

  constructor() {
    // Chaque changement d'URL relance la requête ; switchMap annule la précédente.
    combineLatest([this.route.queryParams, this.reload$])
      .pipe(
        map(([p]) => readFilters(p)),
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
        }),
        switchMap((f) =>
          this.catalog
            .products({
              search: f.search || undefined,
              category: f.category || undefined,
              min_price: f.minPrice ?? undefined,
              max_price: f.maxPrice ?? undefined,
              availability: f.availability || undefined,
              min_rating: f.minRating ?? undefined,
              ordering: f.ordering || undefined,
              page: f.page,
              page_size: PAGE_SIZE,
            })
            .pipe(catchError((e) => of(toApiError(e)))),
        ),
      )
      .subscribe((r) => {
        this.loading.set(false);
        if (r instanceof ApiError) {
          // Page hors limites (catalogue réduit entre-temps) : revenir à la page 1.
          if (r.status === 404 && this.f().page > 1) return this.set({ page: null });
          this.error.set(r);
          this.result.set(null);
        } else {
          this.result.set(r);
        }
      });
  }

  protected set(params: Params): void {
    const resetsPage = !('page' in params);
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: resetsPage ? { ...params, page: null } : params,
      queryParamsHandling: 'merge',
    });
  }

  protected applySearch(v: string): void {
    this.set({ recherche: v.trim() || null });
  }

  protected applyPrice(min: string, max: string): void {
    const a = min === '' ? null : Math.floor(Number(min));
    const b = max === '' ? null : Math.floor(Number(max));
    if (
      (a !== null && (!Number.isFinite(a) || a < 0)) ||
      (b !== null && (!Number.isFinite(b) || b < 0))
    ) {
      this.priceError.set('Saisissez des montants positifs.');
      return;
    }
    if (a !== null && b !== null && a > b) {
      this.priceError.set('Le prix minimum doit être inférieur au prix maximum.');
      return;
    }
    this.priceError.set(null);
    this.set({ prix_min: a, prix_max: b });
  }

  protected goPage(page: number): void {
    this.set({ page: page > 1 ? page : null });
  }

  protected reset(): void {
    this.priceError.set(null);
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: this.f().view === 'liste' ? { vue: 'liste' } : {},
    });
  }

  protected reload(): void {
    this.reload$.next();
  }
}
