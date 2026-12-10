import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { ApiError } from '../core/api/api-error';
import { ProductDetail, ProductVariant, RatingSummary } from '../core/models/api.models';
import { AttributionStore, CartStore } from '../core/services/cart.store';
import { AppConfigService, CatalogService } from '../core/services/public-api.service';
import { AvailabilityBadge } from '../shared/ui/availability-badge';
import { XofPipe } from '../shared/ui/format';
import { Stars, formatRating } from '../shared/ui/stars';
import { ProductReviews } from './product-reviews';
import { ProductImage } from '../shared/ui/product-image';
import { QtyStepper } from '../shared/ui/qty-stepper';
import { StateView } from '../shared/ui/state-view';
import { ToastService } from '../shared/ui/toast';

type OptionKey = 'size' | 'color' | 'model';
const OPTION_LABELS: Record<OptionKey, string> = {
  size: 'Taille',
  color: 'Couleur',
  model: 'Modèle',
};
const OPTION_SOURCE: Record<OptionKey, 'sizes' | 'colors' | 'models'> = {
  size: 'sizes',
  color: 'colors',
  model: 'models',
};

@Component({
  selector: 'app-product-detail',
  imports: [
    RouterLink,
    AvailabilityBadge,
    XofPipe,
    ProductImage,
    QtyStepper,
    StateView,
    Stars,
    ProductReviews,
  ],
  template: `
    <div class="container page">
      <app-state
        [loading]="loading()"
        [error]="error()?.status === 404 ? null : error()"
        loadingText="Chargement du produit…"
        (retry)="load()"
      >
        @if (error()?.status === 404) {
          <div class="missing">
            <h1>Ce produit n’est plus disponible</h1>
            <p class="muted">Il a peut-être été retiré du catalogue ou le lien est incomplet.</p>
            <a routerLink="/boutique" class="btn btn-primary">Voir la boutique</a>
          </div>
        } @else if (product(); as p) {
          <nav class="crumbs small" aria-label="Fil d’Ariane">
            <a routerLink="/boutique">Boutique</a>
            <span aria-hidden="true">/</span>
            <a [routerLink]="['/boutique']" [queryParams]="{ categorie: p.category.slug }">{{
              p.category.name
            }}</a>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{{ p.name }}</span>
          </nav>

          <div class="layout enter">
            <section class="gallery" aria-label="Photos du produit">
              <div class="main-img">
                <app-product-image
                  [src]="currentImage()?.url || currentImage()?.thumbnail_url"
                  [alt]="currentImage()?.alt || p.name"
                  [eager]="true"
                />
              </div>
              @if (p.images.length > 1) {
                <div class="thumbs">
                  @for (img of p.images; track $index) {
                    <button
                      type="button"
                      class="thumb"
                      [class.on]="$index === imageIndex()"
                      [attr.aria-pressed]="$index === imageIndex()"
                      (click)="imageIndex.set($index)"
                      [attr.aria-label]="'Photo ' + ($index + 1)"
                    >
                      <app-product-image [src]="img.thumbnail_url || img.url" [alt]="''" />
                    </button>
                  }
                </div>
              }
            </section>

            <section class="info" aria-labelledby="p-title">
              @if (provenance(); as src) {
                <p class="provenance">
                  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                    <path
                      d="M3 3h5v5H3zM12 3h5v5h-5zM3 12h5v5H3zM12 12h2v2h-2zM15 15h2v2h-2z"
                      fill="currentColor"
                    />
                  </svg>
                  {{
                    src.source_product_id ? 'Scanné dans la vitrine' : 'Vous venez de la vitrine'
                  }}
                  {{ src.box_label || src.source_box_code }}
                </p>
              }
              <h1 id="p-title" class="name">{{ p.name }}</h1>
              <p class="ref small muted">Référence {{ p.reference }}</p>
              @if (reviewsOn() && rating(); as r) {
                <a class="rating-link" href="#avis" (click)="toReviews($event)">
                  @if (r.count) {
                    <app-stars [value]="r.average" />
                    <span>{{ fmt(r.average) }}</span>
                    <span class="muted">· {{ r.count }} avis</span>
                  } @else {
                    <span class="muted">Aucun avis · Donner le premier</span>
                  }
                </a>
              }

              <div class="price-line">
                <span class="price big">{{ selected()?.price_xof ?? p.price_xof | xof }}</span>
                @if (
                  p.compare_at_price_xof &&
                  p.compare_at_price_xof > (selected()?.price_xof ?? p.price_xof)
                ) {
                  <span class="price-old">{{ p.compare_at_price_xof | xof }}</span>
                  <span class="badge badge-plain badge-orange">Prix réduit</span>
                }
              </div>

              <div class="avail">
                @if (selected(); as v) {
                  <app-availability-badge
                    [availability]="v.availability"
                    [label]="v.availability_label"
                  />
                } @else {
                  <app-availability-badge
                    [availability]="p.availability"
                    [label]="p.availability_label"
                  />
                }
              </div>

              @if (p.short_description) {
                <p class="lead">{{ p.short_description }}</p>
              }

              @if (p.is_coming_soon) {
                <div class="notice notice-info">
                  <strong>Bientôt disponible</strong>Ce produit sera commandable dès son arrivée en
                  boutique.
                </div>
              } @else {
                <div class="buy">
                  @for (key of optionKeys(); track key) {
                    <fieldset class="opt">
                      <legend class="field-label">
                        {{ labels[key] }}
                        @if (choice()[key]) {
                          : <span class="muted">{{ choice()[key] }}</span>
                        }
                      </legend>
                      <div class="opt-values">
                        @for (val of p.options[source[key]]; track val) {
                          <button
                            type="button"
                            class="opt-btn"
                            [class.on]="choice()[key] === val"
                            [class.off]="!isOrderable(key, val)"
                            [attr.aria-pressed]="choice()[key] === val"
                            (click)="pick(key, val)"
                          >
                            {{ val }}
                            @if (!isOrderable(key, val)) {
                              <span class="sr-only">(indisponible)</span>
                            }
                          </button>
                        }
                      </div>
                    </fieldset>
                  }
                  @if (!optionKeys().length && p.variants.length > 1) {
                    <fieldset class="opt">
                      <legend class="field-label">Choix</legend>
                      <div class="opt-values">
                        @for (v of p.variants; track v.id) {
                          <button
                            type="button"
                            class="opt-btn"
                            [class.on]="selectedId() === v.id"
                            [class.off]="v.max_orderable_quantity === 0"
                            [attr.aria-pressed]="selectedId() === v.id"
                            (click)="selectedId.set(v.id)"
                          >
                            {{ v.label }}
                          </button>
                        }
                      </div>
                    </fieldset>
                  }

                  @if (selected(); as v) {
                    @if (maxQty() > 0) {
                      <div class="row qty-row">
                        <app-qty-stepper
                          [value]="qty()"
                          [max]="maxQty()"
                          (valueChange)="qty.set($event)"
                          label="Quantité"
                        />
                        <button type="button" class="btn btn-primary add" (click)="add(p, v)">
                          Ajouter au panier
                        </button>
                      </div>
                      @if (inCart() > 0) {
                        <p class="small muted">
                          Déjà {{ inCart() }} dans votre panier.
                          <a routerLink="/panier">Voir le panier</a>
                        </p>
                      }
                    } @else if (inCart() > 0 && v.max_orderable_quantity > 0) {
                      <p class="notice">
                        Vous avez déjà la quantité maximale autorisée pour ce choix dans votre
                        panier. <a routerLink="/panier">Voir le panier</a>
                      </p>
                    } @else {
                      <p class="notice notice-warn">Ce choix est en rupture de stock.</p>
                    }
                  } @else {
                    <p class="small muted hint">
                      Sélectionnez {{ missingLabel() }} pour ajouter ce produit au panier.
                    </p>
                  }
                  @if (justAdded()) {
                    <p class="notice notice-success added" role="status">
                      Ajouté au panier.
                      <a routerLink="/panier">Voir le panier</a>
                    </p>
                  }
                </div>
              }

              <p class="small muted pickup">
                Retrait gratuit à la Boutique INP-HB Centre. La disponibilité est confirmée au
                moment de la commande.
              </p>

              @if (p.description) {
                <div class="desc">
                  <h2 class="h3">Description</h2>
                  @for (para of paragraphs(); track $index) {
                    <p>{{ para }}</p>
                  }
                </div>
              }
            </section>
          </div>

          @if (reviewsOn()) {
            <app-product-reviews
              [slug]="p.slug"
              [comingSoon]="p.is_coming_soon"
              (ratingChange)="rating.set({ average: $event.average, count: $event.count })"
            />
          }

          @if (p.related_products.length) {
            <section class="related" aria-labelledby="rel-title">
              <h2 id="rel-title" class="h3">Vous aimerez aussi</h2>
              <div class="rel-grid">
                @for (r of p.related_products; track r.id) {
                  <a class="rel" [routerLink]="['/produits', r.slug]">
                    <app-product-image [src]="r.main_image?.thumbnail_url" [alt]="r.name" />
                    <span class="rel-name">{{ r.name }}</span>
                    <span class="price small">{{ r.price_xof | xof }}</span>
                  </a>
                }
              </div>
            </section>
          }
        }
      </app-state>
    </div>
  `,
  styles: `
    .crumbs {
      display: flex;
      gap: 0.5rem;
      flex-wrap: wrap;
      margin-bottom: 1.25rem;
      color: var(--muted);
    }
    .crumbs a {
      color: var(--muted);
    }
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
      gap: clamp(1.5rem, 4vw, 3.5rem);
      align-items: start;
    }
    .gallery {
      position: sticky;
      top: calc(var(--header-h) + 1rem);
    }
    .main-img {
      border-radius: var(--r-lg);
      overflow: hidden;
      border: 1px solid var(--line);
    }
    .thumbs {
      display: flex;
      gap: 0.5rem;
      margin-top: 0.75rem;
      overflow-x: auto;
    }
    .thumb {
      width: 72px;
      flex: none;
      padding: 0;
      border: 2px solid var(--line);
      border-radius: var(--r-sm);
      overflow: hidden;
      background: none;
      cursor: pointer;
    }
    .thumb.on {
      border-color: var(--green);
    }
    .provenance {
      display: inline-flex;
      gap: 0.5rem;
      align-items: center;
      padding: 0.375rem 0.75rem;
      border-radius: 999px;
      background: var(--orange-soft);
      color: var(--orange-ink);
      font-size: var(--fs-sm);
      font-weight: 700;
      margin-bottom: 1rem;
    }
    .name {
      font-size: clamp(1.625rem, 3.5vw, 2.25rem);
      margin-bottom: 0.25rem;
    }
    .ref {
      margin-bottom: 0.5rem;
    }
    .rating-link {
      display: inline-flex;
      gap: 0.375rem;
      align-items: center;
      margin-bottom: 1rem;
      font-size: var(--fs-sm);
      font-weight: 700;
      color: var(--ink);
      text-decoration: none;
    }
    .rating-link:hover span {
      text-decoration: underline;
    }
    .price-line {
      display: flex;
      gap: 0.75rem;
      align-items: baseline;
      flex-wrap: wrap;
    }
    .big {
      font-size: var(--fs-2xl);
      color: var(--green-strong);
    }
    .avail {
      margin: 0.75rem 0 1rem;
    }
    .lead {
      font-size: var(--fs-lg);
      color: var(--muted);
    }
    .buy {
      display: grid;
      gap: 1.25rem;
      padding: 1.25rem;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      margin: 1.5rem 0 1rem;
    }
    .opt {
      border: 0;
      margin: 0;
      padding: 0;
    }
    .opt legend {
      margin-bottom: 0.5rem;
    }
    .opt-values {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    .opt-btn {
      min-width: 48px;
      min-height: 44px;
      padding: 0.5rem 0.875rem;
      border: 1.5px solid var(--line-strong);
      border-radius: var(--r-sm);
      background: var(--white);
      font: inherit;
      font-weight: 600;
      cursor: pointer;
      transition:
        border-color 0.15s,
        background-color 0.15s;
    }
    .opt-btn:hover {
      border-color: var(--ink);
    }
    .opt-btn.on {
      border-color: var(--green);
      background: var(--green-soft);
      color: var(--green-strong);
      box-shadow: inset 0 0 0 1px var(--green);
    }
    .opt-btn.off {
      color: var(--muted);
      text-decoration: line-through;
      text-decoration-color: var(--line-strong);
    }
    .qty-row {
      gap: 0.75rem;
    }
    .add {
      flex: 1;
      min-width: 200px;
    }
    .hint {
      margin: 0;
    }
    .added {
      animation: pop 0.3s var(--ease);
    }
    @keyframes pop {
      from {
        opacity: 0;
        transform: translateY(-4px);
      }
    }
    .pickup {
      margin-bottom: 1.5rem;
    }
    .desc {
      border-top: 1px solid var(--line);
      padding-top: 1.25rem;
    }
    .h3 {
      font-size: var(--fs-xl);
    }
    .related {
      margin-top: 3.5rem;
    }
    .rel-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(140px, 100%), 1fr));
      gap: 1rem;
    }
    .rel {
      display: grid;
      gap: 0.375rem;
      color: var(--ink);
      text-decoration: none;
    }
    .rel app-product-image {
      border-radius: var(--r-md);
      border: 1px solid var(--line);
    }
    .rel:hover .rel-name {
      color: var(--green);
    }
    .rel-name {
      font-weight: 700;
      font-size: var(--fs-sm);
    }
    .missing {
      text-align: center;
      padding: 3rem 1rem;
    }
    @media (max-width: 860px) {
      .layout {
        grid-template-columns: minmax(0, 1fr);
      }
      .gallery {
        position: static;
      }
    }
    @media (max-width: 640px) {
      .crumbs {
        margin-bottom: 0.75rem;
      }
      .thumb {
        width: 60px;
      }
      .thumbs {
        margin-inline: -1rem;
        padding-inline: 1rem;
        scrollbar-width: none;
      }
      .buy {
        padding: 1rem;
        margin-top: 1rem;
      }
      .lead {
        font-size: var(--fs-md);
      }
      .add {
        font-size: var(--fs-sm);
        white-space: nowrap;
        min-width: 0;
        padding-inline: 0.75rem;
      }
      .related {
        margin-top: 2.5rem;
      }
    }
  `,
})
export class ProductDetailPage {
  readonly slug = input.required<string>();
  /** Code QR transmis par la redirection serveur (/produits/{slug}?src=CODE). */
  readonly src = input<string | undefined>();

  private catalog = inject(CatalogService);
  private attribution = inject(AttributionStore);
  protected cart = inject(CartStore);
  private toast = inject(ToastService);
  private config = inject(AppConfigService);
  private title = inject(Title);
  private meta = inject(Meta);

  protected labels = OPTION_LABELS;
  protected source = OPTION_SOURCE;
  protected loading = signal(true);
  protected error = signal<ApiError | null>(null);
  protected product = signal<ProductDetail | null>(null);
  protected imageIndex = signal(0);
  protected choice = signal<Partial<Record<OptionKey, string>>>({});
  protected selectedId = signal<number | null>(null);
  protected qty = signal(1);
  protected justAdded = signal(false);
  protected rating = signal<RatingSummary | null>(null);
  protected reviewsOn = computed(() => this.config.current()?.features.reviews === true);
  protected fmt = formatRating;

  protected currentImage = computed(() => this.product()?.images[this.imageIndex()] ?? null);
  protected paragraphs = computed(() =>
    (this.product()?.description ?? '').split(/\n{2,}/).filter((s) => s.trim()),
  );
  protected optionKeys = computed<OptionKey[]>(() => {
    const p = this.product();
    if (!p) return [];
    return (['size', 'color', 'model'] as OptionKey[]).filter(
      (k) => (p.options[OPTION_SOURCE[k]] ?? []).length > 0,
    );
  });

  /** Variante correspondant aux options choisies (ou choisie directement). */
  protected selected = computed<ProductVariant | null>(() => {
    const p = this.product();
    if (!p) return null;
    if (p.variants.length === 1) return p.variants[0];
    const keys = this.optionKeys();
    if (!keys.length) return p.variants.find((v) => v.id === this.selectedId()) ?? null;
    const c = this.choice();
    if (keys.some((k) => !c[k])) return null;
    return p.variants.find((v) => keys.every((k) => v[k] === c[k])) ?? null;
  });

  protected inCart = computed(() => {
    const v = this.selected();
    return v ? this.cart.quantityInCart(v.id) : 0;
  });
  protected maxQty = computed(() => {
    const v = this.selected();
    return v ? Math.max(0, this.cart.maxFor(v) - this.inCart()) : 0;
  });
  protected missingLabel = computed(() => {
    const c = this.choice();
    const missing = this.optionKeys()
      .filter((k) => !c[k])
      .map((k) => OPTION_LABELS[k].toLowerCase());
    return missing.length ? missing.join(' et ') : 'une option';
  });

  protected provenance = computed(() => {
    const p = this.product();
    return p ? this.attribution.provenanceFor(p.id) : undefined;
  });

  constructor() {
    effect(() => {
      this.slug();
      untracked(() => this.load());
    });
    // Ramène la quantité dans les limites quand la variante change.
    effect(() => {
      const max = this.maxQty();
      untracked(() => {
        if (this.qty() > max) this.qty.set(Math.max(1, max));
        if (this.qty() < 1) this.qty.set(1);
      });
    });
  }

  load(): void {
    const slug = this.slug();
    this.loading.set(true);
    this.error.set(null);
    this.choice.set({});
    this.selectedId.set(null);
    this.imageIndex.set(0);
    this.justAdded.set(false);
    this.catalog.product(slug).subscribe({
      next: (p) => {
        this.product.set(p);
        this.rating.set(p.rating ?? null);
        this.loading.set(false);
        const main = p.images.findIndex((i) => i.is_main);
        this.imageIndex.set(main > 0 ? main : 0);
        this.preselectSingleOptions(p);
        this.title.setTitle(p.seo?.title || `${p.name} — Boutique INP-HB`);
        this.meta.updateTag({
          name: 'description',
          content: p.seo?.description || p.short_description,
        });
      },
      error: (e: ApiError) => {
        this.error.set(e);
        this.product.set(null);
        this.loading.set(false);
        if (e.status === 404) this.title.setTitle('Produit introuvable — Boutique INP-HB');
      },
    });
  }

  protected toReviews(event: Event): void {
    event.preventDefault();
    document.getElementById('avis')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /** Une option qui n'a qu'une valeur est sélectionnée d'office. */
  private preselectSingleOptions(p: ProductDetail): void {
    const c: Partial<Record<OptionKey, string>> = {};
    for (const k of ['size', 'color', 'model'] as OptionKey[]) {
      const values = p.options[OPTION_SOURCE[k]] ?? [];
      if (values.length === 1) c[k] = values[0];
    }
    this.choice.set(c);
  }

  protected pick(key: OptionKey, val: string): void {
    this.justAdded.set(false);
    this.choice.update((c) => ({ ...c, [key]: c[key] === val ? undefined : val }));
  }

  /** Une valeur est grisée si aucune variante compatible avec les autres choix n'est commandable. */
  protected isOrderable(key: OptionKey, val: string): boolean {
    const p = this.product();
    if (!p) return false;
    const c = { ...this.choice(), [key]: val };
    return p.variants.some(
      (v) => v.max_orderable_quantity > 0 && this.optionKeys().every((k) => !c[k] || v[k] === c[k]),
    );
  }

  protected add(p: ProductDetail, v: ProductVariant): void {
    const code = this.attribution.codeFor(p.id, this.src());
    const box = this.attribution.provenanceFor(p.id)?.source_box_code;
    const added = this.cart.add(p, v, this.qty(), code, box);
    if (added > 0) {
      this.justAdded.set(true);
      this.toast.show(`${p.name} ajouté au panier (${added}).`);
      this.qty.set(1);
    } else {
      this.toast.show('Quantité maximale déjà atteinte pour ce choix.', 'info');
    }
  }
}
