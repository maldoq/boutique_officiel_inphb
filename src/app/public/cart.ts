import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CartValidationLine } from '../core/models/api.models';
import { CartLine, CartStore } from '../core/services/cart.store';
import { XofPipe } from '../shared/ui/format';
import { ProductImage } from '../shared/ui/product-image';
import { QtyStepper } from '../shared/ui/qty-stepper';
import { PromoCodeBox } from '../shared/ui/promo-code-box';

@Component({
  selector: 'app-cart',
  imports: [RouterLink, XofPipe, ProductImage, QtyStepper, PromoCodeBox],
  template: `
    <div class="container page">
      <h1 class="title">Votre panier</h1>

      @if (cart.isEmpty()) {
        <div class="empty">
          <p>Votre panier est vide.</p>
          <p class="muted small">
            Parcourez la boutique ou scannez le QR code d’une vitrine du campus pour ajouter un
            produit.
          </p>
          <a routerLink="/boutique" class="btn btn-primary">Découvrir la boutique</a>
        </div>
      } @else {
        <div class="layout">
          <ul class="lines" aria-label="Articles du panier">
            @for (row of rows(); track row.line.key) {
              <li class="line" [class.has-issue]="row.server?.issues?.length">
                <a
                  [routerLink]="['/produits', row.line.product_slug]"
                  class="thumb"
                  tabindex="-1"
                  aria-hidden="true"
                >
                  <app-product-image [src]="row.line.image_url" [alt]="row.line.product_name" />
                </a>
                <div class="desc">
                  <a [routerLink]="['/produits', row.line.product_slug]" class="name">{{
                    row.line.product_name
                  }}</a>
                  <span class="small muted">{{ row.line.variant_label }}</span>
                  @if (row.line.source_box_code) {
                    <span class="small src">Vu dans la vitrine {{ row.line.source_box_code }}</span>
                  }
                  <span class="small">
                    @if (row.server) {
                      Prix unitaire :
                      <strong class="num">{{ row.server.unit_price_xof | xof }}</strong>
                    } @else {
                      Prix unitaire indicatif :
                      <span class="num">{{ row.line.seen_unit_price_xof | xof }}</span>
                    }
                  </span>
                  @for (issue of row.server?.issues ?? []; track issue.code) {
                    <span class="issue" role="alert">{{ issue.message }}</span>
                  }
                </div>
                <div class="actions">
                  <app-qty-stepper
                    [value]="row.line.quantity"
                    [max]="maxFor(row.line, row.server)"
                    [disabled]="row.server?.max_orderable_quantity === 0"
                    [label]="'Quantité pour ' + row.line.product_name"
                    (valueChange)="cart.setQuantity(row.line.key, $event)"
                  />
                  <span class="line-total num">
                    @if (row.server) {
                      {{ row.server.line_total_xof | xof }}
                    } @else {
                      <span class="muted">—</span>
                    }
                  </span>
                  <button
                    type="button"
                    class="link-btn small remove"
                    (click)="cart.remove(row.line.key)"
                  >
                    Retirer<span class="sr-only"> {{ row.line.product_name }}</span>
                  </button>
                </div>
              </li>
            }
          </ul>

          <aside class="summary panel" aria-labelledby="sum-title">
            <h2 id="sum-title" class="h">Récapitulatif</h2>
            @if (cart.validationError(); as e) {
              <div class="notice notice-error" role="alert">
                <strong>Les prix n’ont pas pu être vérifiés.</strong>
                <p>{{ e.message }}</p>
                <button type="button" class="btn btn-secondary btn-sm" (click)="cart.revalidate()">
                  Réessayer
                </button>
              </div>
            } @else if (!cart.validation()) {
              <p class="row muted small" role="status">
                <span class="spinner" aria-hidden="true"></span> Vérification des prix et du stock…
              </p>
            } @else {
              @let v = cart.validation()!;
              <dl class="totals">
                <div>
                  <dt>Sous-total</dt>
                  <dd class="num">{{ v.subtotal_xof | xof }}</dd>
                </div>
                @if (v.discount_xof > 0) {
                  <div class="discount">
                    <dt>
                      Remise
                      @if (v.promo?.code) {
                        <span class="num">({{ v.promo!.code }})</span>
                      }
                    </dt>
                    <dd class="num">− {{ v.discount_xof | xof }}</dd>
                  </div>
                }
                @if (v.fees_xof > 0) {
                  <div>
                    <dt>Frais</dt>
                    <dd class="num">{{ v.fees_xof | xof }}</dd>
                  </div>
                }
                <div>
                  <dt>Retrait en boutique</dt>
                  <dd>Gratuit</dd>
                </div>
                <div class="grand">
                  <dt>Total</dt>
                  <dd class="num">{{ v.total_xof | xof }}</dd>
                </div>
              </dl>
              <p class="small muted">
                Montants calculés par la Boutique ; ils sont confirmés à la validation de la
                commande.
              </p>
              @if (!v.is_valid) {
                <p class="notice notice-warn">
                  Certains articles doivent être ajustés avant de passer commande.
                </p>
              }
            }
            <app-promo-code-box />
            <a
              routerLink="/commande"
              class="btn btn-primary btn-block"
              [class.disabled]="!canCheckout()"
              [attr.aria-disabled]="!canCheckout()"
              (click)="!canCheckout() && $event.preventDefault()"
              >Valider ma commande</a
            >
            <a routerLink="/boutique" class="btn btn-ghost btn-block">Continuer mes achats</a>
          </aside>
        </div>
      }
    </div>
  `,
  styles: `
    .title {
      font-size: var(--fs-2xl);
    }
    .empty {
      text-align: center;
      padding: 3rem 1rem;
      display: grid;
      gap: 0.25rem;
      justify-items: center;
    }
    .empty p:first-child {
      font-weight: 700;
      font-size: var(--fs-lg);
    }
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 340px;
      gap: 2rem;
      align-items: start;
    }
    .lines {
      list-style: none;
      padding: 0;
      margin: 0;
      border-top: 1px solid var(--line);
    }
    .line {
      display: grid;
      grid-template-columns: 88px minmax(0, 1fr) auto;
      gap: 1rem;
      padding: 1rem 0;
      border-bottom: 1px solid var(--line);
      align-items: start;
    }
    .thumb {
      border-radius: var(--r-sm);
      overflow: hidden;
      border: 1px solid var(--line);
    }
    .desc {
      display: grid;
      gap: 0.2rem;
    }
    .name {
      font-weight: 700;
      color: var(--ink);
      text-decoration: none;
    }
    .name:hover {
      color: var(--green);
    }
    .src {
      color: var(--orange-ink);
      font-weight: 600;
    }
    .issue {
      color: var(--danger);
      font-weight: 600;
      font-size: var(--fs-sm);
    }
    .actions {
      display: grid;
      justify-items: end;
      gap: 0.5rem;
    }
    .line-total {
      font-weight: 800;
    }
    .remove {
      color: var(--muted);
    }
    .summary {
      position: sticky;
      top: calc(var(--header-h) + 1rem);
      display: grid;
      gap: 0.75rem;
    }
    .h {
      font-size: var(--fs-xl);
      margin: 0;
    }
    .totals {
      margin: 0;
      display: grid;
      gap: 0.5rem;
    }
    .totals div {
      display: flex;
      justify-content: space-between;
      gap: 1rem;
    }
    .totals dd {
      margin: 0;
      font-weight: 700;
    }
    .discount dd {
      color: var(--green-strong);
    }
    .grand {
      padding-top: 0.75rem;
      border-top: 1px solid var(--line);
      font-size: var(--fs-lg);
    }
    .grand dd {
      font-weight: 800;
      color: var(--green-strong);
    }
    .disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    @media (max-width: 860px) {
      .layout {
        grid-template-columns: minmax(0, 1fr);
      }
      .summary {
        position: static;
      }
      .line {
        grid-template-columns: 72px minmax(0, 1fr);
      }
      .actions {
        grid-column: 1 / -1;
        grid-template-columns: auto minmax(0, 1fr) auto;
        align-items: center;
        justify-items: stretch;
      }
      .line-total {
        text-align: right;
      }
    }
    @media (max-width: 860px) {
      .line {
        gap: 0.75rem;
      }
      .remove {
        padding: 0.5rem 0 0.5rem 0.25rem;
      }
    }
  `,
})
export class CartPage {
  protected cart = inject(CartStore);

  protected rows = computed(() => {
    const aligned = this.cart.validatedLines();
    return this.cart.lines().map((line, i) => ({ line, server: aligned?.[i]?.server ?? null }));
  });

  protected canCheckout = computed(() => {
    const v = this.cart.validation();
    return !this.cart.isEmpty() && !!v && v.is_valid && !this.cart.validating();
  });

  constructor() {
    this.cart.revalidate();
  }

  protected maxFor(line: CartLine, server: CartValidationLine | null): number {
    const limit = this.cart.maxQtyPerLine();
    // La quantité saisie peut dépasser le stock : on laisse la ligne réductible jusqu'à la limite serveur.
    void line;
    return server ? Math.min(limit, Math.max(1, server.max_orderable_quantity)) : limit;
  }
}
