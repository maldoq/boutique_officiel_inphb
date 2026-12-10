import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ProductSummary } from '../../core/models/api.models';
import { AvailabilityBadge } from './availability-badge';
import { XofPipe } from './format';
import { ProductImage } from './product-image';
import { Stars, formatRating } from './stars';

@Component({
  selector: 'app-product-card',
  imports: [RouterLink, AvailabilityBadge, XofPipe, ProductImage, Stars],
  template: `
    @let p = product();
    <article class="card" [class.compact]="compact()">
      <a class="media" [routerLink]="['/produits', p.slug]" tabindex="-1" aria-hidden="true">
        <app-product-image
          [src]="p.main_image?.thumbnail_url || p.main_image?.url"
          [alt]="p.main_image?.alt || p.name"
        />
        @if (p.is_on_sale && p.compare_at_price_xof) {
          <span class="sale badge badge-plain badge-orange">Prix réduit</span>
        }
      </a>
      <div class="body">
        <p class="cat small muted">{{ p.category.name }}</p>
        <h3 class="name">
          <a [routerLink]="['/produits', p.slug]">{{ p.name }}</a>
        </h3>
        @if (compact()) {
          <p class="desc small muted">{{ p.short_description }}</p>
        }
        @if (p.rating?.count) {
          <p class="rating small">
            <app-stars [value]="p.rating!.average" [size]="13" />
            <span>{{ fmt(p.rating!.average) }}</span>
            <span class="muted">({{ p.rating!.count }})</span>
          </p>
        }
        <div class="meta">
          <span class="price">{{ p.price_xof | xof }}</span>
          @if (p.is_on_sale && p.compare_at_price_xof) {
            <span class="price-old">{{ p.compare_at_price_xof | xof }}</span>
          }
        </div>
        <div class="foot">
          <app-availability-badge [availability]="p.availability" [label]="p.availability_label" />
          @if (p.has_variants) {
            <span class="small muted">Plusieurs choix</span>
          }
        </div>
      </div>
    </article>
  `,
  styles: `
    .card {
      position: relative;
      display: grid;
      grid-template-rows: auto 1fr;
      height: 100%;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--white);
      overflow: hidden;
      transition: border-color 0.2s var(--ease);
    }
    .card:hover {
      border-color: var(--green);
    }
    .card:hover app-product-image {
      transform: scale(1.03);
    }
    .card:focus-within {
      border-color: var(--green);
    }
    .media {
      display: block;
      position: relative;
      overflow: hidden;
    }
    app-product-image {
      transition: transform 0.4s var(--ease);
    }
    .sale {
      position: absolute;
      top: 0.625rem;
      left: 0.625rem;
    }
    .body {
      display: grid;
      align-content: start;
      gap: 0.375rem;
      padding: 0.875rem 1rem 1rem;
    }
    .cat {
      margin: 0;
    }
    .name {
      margin: 0;
      font-size: var(--fs-md);
      font-weight: 700;
      line-height: 1.3;
    }
    .name a {
      color: var(--ink);
      text-decoration: none;
    }
    .name a::after {
      content: '';
      position: absolute;
      inset: 0;
    }
    .name a:focus-visible {
      outline: none;
    }
    .card:has(.name a:focus-visible) {
      outline: 3px solid var(--orange);
      outline-offset: 2px;
    }
    .rating app-stars {
      flex: none;
    }
    .rating {
      display: flex;
      gap: 0.3rem;
      align-items: center;
      margin: 0;
      font-weight: 700;
    }
    .desc {
      margin: 0;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .meta {
      display: flex;
      gap: 0.5rem;
      align-items: baseline;
    }
    .foot {
      display: flex;
      gap: 0.5rem;
      align-items: center;
      flex-wrap: wrap;
      margin-top: 0.25rem;
    }
    .compact {
      grid-template-rows: none;
      grid-template-columns: 120px minmax(0, 1fr);
    }
    .compact .media {
      height: 100%;
    }
    .compact app-product-image {
      --ratio: auto;
      height: 100%;
      min-height: 120px;
    }
    @media (max-width: 640px) {
      .card:not(.compact) .body {
        gap: 0.25rem;
        padding: 0.625rem 0.75rem 0.75rem;
      }
      .card:not(.compact) .name {
        font-size: var(--fs-sm);
      }
      .card:not(.compact) .cat {
        font-size: 0.75rem;
      }
      .card:not(.compact) .sale {
        top: 0.375rem;
        left: 0.375rem;
      }
      .meta {
        flex-wrap: wrap;
        gap: 0 0.5rem;
      }
      .compact {
        grid-template-columns: 104px minmax(0, 1fr);
      }
    }
  `,
})
export class ProductCard {
  protected fmt = formatRating;
  readonly product = input.required<ProductSummary>();
  readonly compact = input(false);
}
