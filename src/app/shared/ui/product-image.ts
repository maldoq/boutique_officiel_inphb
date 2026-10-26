import { Component, input } from '@angular/core';

/**
 * Image produit avec emplacement neutre si l'API ne fournit pas de photo
 * (aucune image de remplacement trompeuse).
 */
@Component({
  selector: 'app-product-image',
  template: `
    @if (src()) {
      <img
        [src]="src()"
        [alt]="alt()"
        [attr.loading]="eager() ? 'eager' : 'lazy'"
        decoding="async"
      />
    } @else {
      <div class="empty" role="img" [attr.aria-label]="'Photo non disponible : ' + alt()">
        <svg viewBox="0 0 48 48" aria-hidden="true">
          <rect
            x="7"
            y="9"
            width="34"
            height="30"
            rx="3"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          />
          <path d="M7 31l9-8 7 6 6-5 12 9" fill="none" stroke="currentColor" stroke-width="2" />
          <circle cx="31" cy="18" r="3" fill="currentColor" />
        </svg>
        <span>Photo à venir</span>
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
      aspect-ratio: var(--ratio, 1);
      background: var(--surface);
      overflow: hidden;
      border-radius: inherit;
    }
    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .empty {
      height: 100%;
      display: grid;
      place-content: center;
      justify-items: center;
      gap: 0.25rem;
      color: var(--line-strong);
      font-size: var(--fs-xs);
      font-weight: 600;
    }
    .empty span {
      color: var(--muted);
    }
    svg {
      width: 40px;
      height: 40px;
    }
  `,
})
export class ProductImage {
  readonly src = input<string | null | undefined>(null);
  readonly alt = input('');
  readonly eager = input(false);
}
