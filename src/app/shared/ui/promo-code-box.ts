import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CustomerAuthService } from '../../core/customer/customer-auth';
import { CartStore } from '../../core/services/cart.store';
import { AppConfigService } from '../../core/services/public-api.service';
import { XofPipe } from './format';

/**
 * Code promo du panier. Le calcul et l'éligibilité viennent du serveur (R01) :
 * cet encart ne fait qu'afficher son verdict. Un code réservé aux comptes
 * propose la connexion au lieu d'un simple refus.
 */
@Component({
  selector: 'app-promo-code-box',
  imports: [RouterLink, XofPipe],
  template: `
    @if (enabled()) {
      <div class="promo">
        @if (!cart.promoCode()) {
          @if (open()) {
            <form class="entry" (submit)="$event.preventDefault(); apply(code.value)">
              <label for="promo-code" class="sr-only">Code promo</label>
              <input
                #code
                id="promo-code"
                class="input"
                placeholder="Code promo"
                autocomplete="off"
                autocapitalize="characters"
                spellcheck="false"
                maxlength="30"
              />
              <button type="submit" class="btn btn-secondary btn-sm">Appliquer</button>
            </form>
          } @else {
            <button type="button" class="link-btn small" (click)="open.set(true)">
              J’ai un code promo
            </button>
          }
        } @else {
          <div
            class="state"
            [class.ok]="result()?.status === 'applied'"
            [class.ko]="result()?.status === 'rejected'"
            role="status"
            aria-live="polite"
          >
            <div class="line">
              <span class="tag num">{{ cart.promoCode() }}</span>
              @if (!result()) {
                <span class="small muted"
                  ><span class="spinner" aria-hidden="true"></span> Vérification…</span
                >
              } @else if (result()!.status === 'applied') {
                <span class="small">− {{ result()!.discount_xof | xof }}</span>
              }
              <button type="button" class="link-btn small remove" (click)="cart.removePromo()">
                Retirer<span class="sr-only"> le code {{ cart.promoCode() }}</span>
              </button>
            </div>
            @if (result(); as r) {
              @if (r.label) {
                <p class="small label">{{ r.label }}</p>
              }
              @if (r.status === 'rejected') {
                <p class="small msg">{{ r.message }}</p>
                @if (r.reason === 'promo_login_required' && !customer.isAuthenticated()) {
                  <p class="small">
                    <a routerLink="/connexion" [queryParams]="{ next: returnTo() }">Se connecter</a>
                    ou
                    <a routerLink="/inscription" [queryParams]="{ next: returnTo() }"
                      >créer un compte</a
                    >
                    pour en profiter.
                  </p>
                }
                @if (!readonly()) {
                  <p class="small muted">Ce code ne sera pas appliqué à la commande.</p>
                }
              }
            }
          </div>
        }

        @if (
          accountOffer() &&
          !customer.isAuthenticated() &&
          result()?.reason !== 'promo_login_required'
        ) {
          <p class="offer small">
            {{ accountOffer() }}
            <a routerLink="/inscription" [queryParams]="{ next: returnTo() }">Créer un compte</a>
          </p>
        }
      </div>
    }
  `,
  styles: `
    .promo {
      display: grid;
      gap: 0.5rem;
      padding-top: 0.75rem;
      border-top: 1px solid var(--line);
    }
    .entry {
      display: flex;
      gap: 0.5rem;
    }
    .entry .input {
      min-height: 40px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .state {
      padding: 0.625rem 0.75rem;
      border-radius: var(--r-sm);
      background: var(--surface);
    }
    .state.ok {
      background: var(--green-soft);
      color: var(--green-strong);
    }
    .state.ko {
      background: var(--orange-soft);
      color: var(--orange-ink);
    }
    .line {
      display: flex;
      align-items: center;
      gap: 0.625rem;
      flex-wrap: wrap;
    }
    .tag {
      font-weight: 800;
      letter-spacing: 0.06em;
    }
    .remove {
      margin-left: auto;
      color: inherit;
    }
    .label,
    .msg {
      margin: 0.25rem 0 0;
    }
    .state p {
      margin: 0.25rem 0 0;
    }
    .offer {
      margin: 0;
      padding: 0.5rem 0.75rem;
      border-left: 3px solid var(--orange);
      background: var(--orange-soft);
      color: var(--orange-ink);
      border-radius: 0 var(--r-sm) var(--r-sm) 0;
    }
    .offer a {
      color: var(--orange-ink);
      font-weight: 700;
    }
  `,
})
export class PromoCodeBox {
  /** Dans le récapitulatif de commande, l'encart reste modifiable mais sans aide superflue. */
  readonly readonly = input(false);
  readonly returnTo = input('/panier');
  protected cart = inject(CartStore);
  protected customer = inject(CustomerAuthService);
  private config = inject(AppConfigService).current;

  protected open = signal(false);
  protected result = this.cart.promo;
  protected enabled = computed(() => this.config()?.features.promo_codes === true);
  protected accountOffer = computed(() =>
    this.config()?.features.customer_accounts
      ? (this.config()?.promotions?.account_offer ?? null)
      : null,
  );

  protected apply(code: string): void {
    if (!code.trim()) return;
    this.cart.applyPromo(code);
  }
}
