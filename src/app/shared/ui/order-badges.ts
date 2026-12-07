import { Component, computed, input } from '@angular/core';
import { OrderStatus, PaymentStatus } from '../../core/models/api.models';
import { paymentTone } from '../../core/payment/payment.models';

const ORDER_TONE: Record<OrderStatus, string> = {
  pending: 'badge-orange',
  preparing: 'badge-blue',
  ready_for_pickup: 'badge-green',
  collected: 'badge-grey',
  shipped: 'badge-blue',
  delivered: 'badge-grey',
  cancelled: 'badge-red',
};

/** Statut de commande ; libellé fourni par le serveur (status_label). */
@Component({
  selector: 'app-order-status',
  template: `<span [class]="'badge ' + tone()">{{ label() }}</span>`,
})
export class OrderStatusBadge {
  readonly status = input.required<OrderStatus>();
  readonly label = input.required<string>();
  protected tone = computed(() => ORDER_TONE[this.status()] ?? 'badge-grey');
}

/** Statut de paiement, toujours affiché à part du statut de commande. */
@Component({
  selector: 'app-payment-status',
  template: `<span [class]="'badge ' + tone()">{{ label() }}</span>`,
})
export class PaymentStatusBadge {
  readonly status = input.required<PaymentStatus>();
  readonly label = input.required<string>();
  protected tone = computed(() => paymentTone(this.status()));
}
