import { Component, computed, input } from '@angular/core';
import { OrderConfirmation, OrderStatus, OrderTracking } from '../core/models/api.models';
import { FrDatePipe, XofPipe } from '../shared/ui/format';
import { OrderStatusBadge, PaymentStatusBadge } from '../shared/ui/order-badges';

const FLOW: {
  status: OrderStatus;
  label: string;
  dateKey?: 'created_at' | 'ready_at' | 'collected_at';
}[] = [
  { status: 'pending', label: 'Commande enregistrée', dateKey: 'created_at' },
  { status: 'preparing', label: 'En préparation' },
  { status: 'ready_for_pickup', label: 'Prête au retrait', dateKey: 'ready_at' },
  { status: 'collected', label: 'Retirée', dateKey: 'collected_at' },
];

@Component({
  selector: 'app-order-view',
  imports: [XofPipe, FrDatePipe, OrderStatusBadge, PaymentStatusBadge],
  template: `
    @let o = order();
    <div class="grid">
      <section class="panel status" aria-labelledby="st">
        <h2 id="st" class="h">Où en est la commande ?</h2>
        <dl class="kv">
          <div>
            <dt>Commande</dt>
            <dd><app-order-status [status]="o.status" [label]="o.status_label" /></dd>
          </div>
          <div>
            <dt>Paiement</dt>
            <dd>
              <app-payment-status [status]="o.payment_status" [label]="o.payment_status_label" />
            </dd>
          </div>
          <div>
            <dt>Passée le</dt>
            <dd>{{ o.created_at | frDate }}</dd>
          </div>
        </dl>

        @if (o.status === 'cancelled') {
          <p class="notice notice-error">
            Cette commande a été annulée
            @if (o.cancelled_at) {
              le {{ o.cancelled_at | frDate }}
            }
            .
          </p>
        } @else {
          <ol class="timeline" aria-label="Étapes de la commande">
            @for (step of flow; track step.status; let i = $index) {
              <li
                [class.done]="i <= currentIndex()"
                [class.current]="i === currentIndex()"
                [attr.aria-current]="i === currentIndex() ? 'step' : null"
              >
                <span class="dot" aria-hidden="true"></span>
                <span class="lbl">{{ step.label }}</span>
                @if (step.dateKey && $any(o)[step.dateKey]) {
                  <span class="small muted">{{ $any(o)[step.dateKey] | frDate }}</span>
                }
                <span class="sr-only">{{
                  i < currentIndex()
                    ? '(effectuée)'
                    : i === currentIndex()
                      ? '(étape actuelle)'
                      : '(à venir)'
                }}</span>
              </li>
            }
          </ol>
        }
        @if (o.payment_status !== 'paid') {
          <p class="small muted">
            Le paiement en ligne n’est pas encore activé : le règlement se fait selon les modalités
            indiquées par la Boutique.
          </p>
        }
      </section>

      <section class="panel" aria-labelledby="rt">
        <h2 id="rt" class="h">Retrait</h2>
        @if (o.pickup_point; as p) {
          <p class="strong">{{ p.name }}</p>
          @if (p.address) {
            <p class="small muted">{{ p.address }}</p>
          }
          @if (p.opening_hours) {
            <p class="small muted">{{ p.opening_hours }}</p>
          }
        }
        @if (pickupCode()) {
          <div class="code">
            <span class="small">Code de retrait à présenter</span>
            <strong class="num">{{ pickupCode() }}</strong>
          </div>
        } @else if (showCodeHint()) {
          <p class="small muted">
            Le code de retrait est visible après vérification de votre numéro de téléphone.
          </p>
        }
      </section>

      <section class="panel items" aria-labelledby="it">
        <h2 id="it" class="h">Articles</h2>
        <ul>
          @for (line of o.items; track $index) {
            <li>
              <span
                ><strong>{{ line.quantity }} ×</strong> {{ line.product_name }}
                <span class="muted small">— {{ line.variant_label }}</span></span
              >
              <span class="num">{{ line.line_total_xof | xof }}</span>
            </li>
          }
        </ul>
        <dl class="totals">
          <div>
            <dt>Sous-total</dt>
            <dd class="num">{{ o.subtotal_xof | xof }}</dd>
          </div>
          @if (o.discount_xof > 0) {
            <div>
              <dt>
                Remise
                @if (o.promo_code) {
                  <span class="num">({{ o.promo_code }})</span>
                }
              </dt>
              <dd class="num">− {{ o.discount_xof | xof }}</dd>
            </div>
          }
          @if (o.shipping_fee_xof > 0) {
            <div>
              <dt>Frais</dt>
              <dd class="num">{{ o.shipping_fee_xof | xof }}</dd>
            </div>
          }
          <div class="grand">
            <dt>Total</dt>
            <dd class="num">{{ o.total_xof | xof }}</dd>
          </div>
        </dl>
      </section>
    </div>
  `,
  styles: `
    .grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 1.25rem;
    }
    .items {
      grid-column: 1 / -1;
    }
    .h {
      font-size: var(--fs-lg);
    }
    .kv {
      display: grid;
      gap: 0.5rem;
      margin: 0 0 1.25rem;
    }
    .kv div {
      display: flex;
      justify-content: space-between;
      gap: 1rem;
      align-items: center;
    }
    .kv dt {
      color: var(--muted);
      font-size: var(--fs-sm);
    }
    .kv dd {
      margin: 0;
    }
    .timeline {
      list-style: none;
      margin: 0 0 1rem;
      padding: 0;
      display: grid;
      gap: 0;
    }
    .timeline li {
      position: relative;
      display: grid;
      grid-template-columns: 1.25rem 1fr;
      column-gap: 0.75rem;
      padding-bottom: 1rem;
      color: var(--muted);
    }
    .timeline li::before {
      content: '';
      position: absolute;
      left: 0.5625rem;
      top: 1.125rem;
      bottom: 0;
      width: 2px;
      background: var(--line);
    }
    .timeline li:last-child::before {
      display: none;
    }
    .timeline li.done::before {
      background: var(--green);
    }
    .timeline li.current::before {
      background: var(--line);
    }
    .dot {
      width: 1.25rem;
      height: 1.25rem;
      border-radius: 50%;
      border: 2px solid var(--line-strong);
      background: var(--white);
      grid-row: span 2;
      position: relative;
      z-index: 1;
    }
    .done .dot {
      border-color: var(--green);
      background: var(--green);
    }
    .current .dot {
      box-shadow: 0 0 0 4px var(--green-soft);
    }
    .done .lbl {
      color: var(--ink);
      font-weight: 700;
    }
    .strong {
      font-weight: 700;
      margin-bottom: 0.25rem;
    }
    .code {
      margin-top: 1rem;
      display: grid;
      gap: 0.25rem;
      padding: 1rem;
      border: 2px dashed var(--green);
      border-radius: var(--r-md);
      text-align: center;
      background: var(--green-soft);
    }
    .code strong {
      font-size: 2rem;
      letter-spacing: 0.2em;
      color: var(--green-strong);
    }
    ul {
      list-style: none;
      margin: 0 0 1rem;
      padding: 0;
      display: grid;
      gap: 0.5rem;
    }
    ul li {
      display: flex;
      justify-content: space-between;
      gap: 1rem;
    }
    .totals {
      margin: 0;
      display: grid;
      gap: 0.375rem;
      border-top: 1px solid var(--line);
      padding-top: 0.75rem;
    }
    .totals div {
      display: flex;
      justify-content: space-between;
    }
    .totals dd {
      margin: 0;
      font-weight: 700;
    }
    .grand {
      font-size: var(--fs-lg);
    }
    @media (max-width: 760px) {
      .grid {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class OrderView {
  readonly order = input.required<OrderConfirmation | OrderTracking>();
  readonly showCodeHint = input(false);
  protected flow = FLOW;
  protected currentIndex = computed(() => FLOW.findIndex((s) => s.status === this.order().status));
  protected pickupCode = computed(() =>
    'pickup_code' in this.order() ? (this.order() as OrderConfirmation).pickup_code : undefined,
  );
}