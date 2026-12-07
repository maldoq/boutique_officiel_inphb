import { Component, computed, input } from '@angular/core';

/**
 * Vignette carrée d'un article (listes de commandes, catalogue, stocks, livraisons).
 * Sans photo : un pictogramme neutre, jamais une image trompeuse. Optionnel : un badge de quantité.
 */
@Component({
  selector: 'app-thumb',
  template: `
    @if (src()) {
      <img [src]="src()" [alt]="alt()" loading="lazy" decoding="async" />
    } @else {
      <svg viewBox="0 0 48 48" role="img" [attr.aria-label]="'Pas de photo : ' + alt()">
        <rect
          x="7"
          y="9"
          width="34"
          height="30"
          rx="3"
          fill="none"
          stroke="currentColor"
          stroke-width="2.5"
        />
        <path d="M7 31l9-8 7 6 6-5 12 9" fill="none" stroke="currentColor" stroke-width="2.5" />
        <circle cx="31" cy="18" r="3" fill="currentColor" />
      </svg>
    }
    @if (qty() && qty()! > 1) {
      <span class="qty" [attr.aria-label]="qty() + ' unités'">×{{ qty() }}</span>
    }
  `,
  host: { '[style.--s]': "size() + 'px'" },
  styles: `
    :host {
      position: relative;
      flex: none;
      display: inline-grid;
      place-items: center;
      width: var(--s, 44px);
      height: var(--s, 44px);
      border-radius: 8px;
      border: 1px solid var(--line);
      background: var(--surface);
      color: var(--line-strong);
      vertical-align: middle;
    }
    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      border-radius: 7px;
    }
    svg {
      width: 55%;
      height: 55%;
    }
    .qty {
      position: absolute;
      right: -6px;
      bottom: -6px;
      min-width: 1.25rem;
      padding: 0 0.25rem;
      border-radius: 999px;
      background: var(--green);
      color: #fff;
      font-size: 0.6875rem;
      font-weight: 800;
      line-height: 1.25rem;
      text-align: center;
      box-shadow: 0 0 0 2px #fff;
    }
  `,
})
export class Thumb {
  readonly src = input<string | null | undefined>(null);
  readonly alt = input('');
  readonly size = input(44);
  readonly qty = input<number | null>(null);
}

/** Article affichable en vignette (aperçus de commandes, colis à livrer). */
export interface ThumbItem {
  product_name: string;
  variant_label?: string;
  quantity?: number;
  image_url?: string | null;
}

/** Rangée de vignettes : les premiers articles, puis « +N » pour le reste. */
@Component({
  selector: 'app-thumb-strip',
  imports: [Thumb],
  template: `
    @for (it of shown(); track $index) {
      <app-thumb
        [src]="it.image_url"
        [alt]="it.product_name + (it.variant_label ? ' — ' + it.variant_label : '')"
        [size]="size()"
        [qty]="it.quantity ?? null"
        [attr.title]="
          (it.quantity ?? 1) +
          ' × ' +
          it.product_name +
          (it.variant_label ? ' — ' + it.variant_label : '')
        "
      />
    }
    @if (rest() > 0) {
      <span class="more" [style.--s]="size() + 'px'" [attr.title]="rest() + ' autre(s) article(s)'"
        >+{{ rest() }}</span
      >
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      gap: 0.5rem;
      align-items: center;
      flex-wrap: nowrap;
      padding: 0 6px 6px 0;
    }
    .more {
      display: inline-grid;
      place-items: center;
      width: var(--s);
      height: var(--s);
      border-radius: 8px;
      background: var(--green-soft);
      color: var(--green-strong);
      font-weight: 800;
      font-size: var(--fs-sm);
    }
  `,
})
export class ThumbStrip {
  readonly items = input<ThumbItem[] | null | undefined>([]);
  readonly max = input(3);
  readonly size = input(40);
  protected shown = computed(() => (this.items() ?? []).slice(0, this.max()));
  protected rest = computed(() => Math.max(0, (this.items() ?? []).length - this.max()));
}
