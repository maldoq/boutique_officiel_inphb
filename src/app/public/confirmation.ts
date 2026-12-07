import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiError } from '../core/api/api-error';
import { OrderConfirmation, OrderTracking } from '../core/models/api.models';
import { OrderService } from '../core/services/public-api.service';
import { CustomerAuthService } from '../core/customer/customer-auth';
import { readJson } from '../core/util/storage';
import { StateView } from '../shared/ui/state-view';
import { LAST_ORDER_KEY } from './checkout';
import { paymentMethod } from '../core/payment/payment.models';
import { OrderView } from './order-view';

/**
 * Confirmation : affiche la réponse réelle de création (mémorisée pour l'onglet).
 * Si la page est rouverte plus tard, on interroge le suivi public — sans code de retrait.
 */
@Component({
  selector: 'app-confirmation',
  imports: [RouterLink, OrderView, StateView],
  template: `
    <div class="container page">
      <app-state [loading]="loading()" [error]="error()" (retry)="fetch()">
        @if (order(); as o) {
          <header class="head enter">
            <span class="check" aria-hidden="true">✓</span>
            <div>
              <h1>Commande enregistrée — paiement en attente de validation</h1>
              <p class="ref">
                Référence <strong class="num">{{ o.public_reference }}</strong>
              </p>
            </div>
          </header>
          <div class="notice notice-info msg">
            <p>{{ paymentMessage() }}</p>
            @if (mobileMoney() && o.payment_status !== 'paid') {
              <p>
                Moyen choisi : <strong>{{ o.payment_method_label }}</strong> —
                <a [routerLink]="['/commande/paiement', o.public_reference]"
                  >revoir l’étape de paiement</a
                >
              </p>
            }
          </div>
          @if (hasIgnoredAttribution()) {
            <p class="small muted">
              Un code de vitrine n’a pas pu être associé à un article ; la commande n’en est pas
              affectée.
            </p>
          }
          <app-order-view [order]="o" [showCodeHint]="!fromCreation()" />
          <div class="row actions">
            @if (customer.isAuthenticated()) {
              <a [routerLink]="['/commandes', o.public_reference]" class="btn btn-secondary"
                >Voir dans mes commandes</a
              >
            } @else {
              <a [routerLink]="['/suivi', o.public_reference]" class="btn btn-secondary"
                >Suivre cette commande</a
              >
            }
            <a routerLink="/boutique" class="btn btn-ghost">Continuer mes achats</a>
          </div>
          <p class="small muted">
            @if (o.fulfillment_method === 'delivery') {
              Notez votre référence et votre code : le livreur vous le demandera à la remise du
              colis.
            } @else {
              Notez votre référence et votre code de retrait : ils vous seront demandés à la
              Boutique.
            }
          </p>
        }
      </app-state>
    </div>
  `,
  styles: `
    .head {
      display: flex;
      gap: 1rem;
      align-items: flex-start;
      margin-bottom: 1rem;
    }
    .check {
      flex: none;
      width: 3rem;
      height: 3rem;
      border-radius: 50%;
      display: grid;
      place-items: center;
      background: var(--green);
      color: var(--white);
      font-size: 1.5rem;
      font-weight: 800;
    }
    h1 {
      font-size: clamp(1.375rem, 3vw, 1.875rem);
      margin-bottom: 0.25rem;
    }
    .ref {
      margin: 0;
      font-size: var(--fs-lg);
    }
    .msg {
      margin-bottom: 1.25rem;
    }
    .actions {
      margin: 1.5rem 0 0.75rem;
    }
  `,
})
export class ConfirmationPage {
  readonly reference = input.required<string>();
  private orders = inject(OrderService);
  protected customer = inject(CustomerAuthService);
  protected order = signal<OrderConfirmation | OrderTracking | null>(null);
  protected loading = signal(false);
  protected error = signal<ApiError | null>(null);
  protected fromCreation = signal(false);

  protected paymentMessage = computed(
    () =>
      (this.order() as OrderConfirmation | null)?.payment_message ||
      'Le paiement en ligne n’est pas encore activé. Votre commande est enregistrée et en attente de validation par la Boutique.',
  );
  protected mobileMoney = computed(
    () => paymentMethod(this.order()?.payment_method)?.kind === 'mobile_money',
  );
  protected hasIgnoredAttribution = computed(() =>
    ((this.order() as OrderConfirmation | null)?.warnings ?? []).some(
      (w) => w.code === 'attribution_ignored',
    ),
  );

  ngOnInit(): void {
    const last = readJson<OrderConfirmation>(LAST_ORDER_KEY, 'session');
    if (last?.public_reference === this.reference()) {
      this.order.set(last);
      this.fromCreation.set(true);
    } else {
      this.fetch();
    }
  }

  fetch(): void {
    this.loading.set(true);
    this.error.set(null);
    this.orders.track(this.reference()).subscribe({
      next: (o) => {
        this.order.set(o);
        this.loading.set(false);
      },
      error: (e: ApiError) => {
        this.error.set(e);
        this.loading.set(false);
      },
    });
  }
}
