import { Component, OnDestroy, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiError } from '../core/api/api-error';
import { OrderConfirmation, OrderTracking } from '../core/models/api.models';
import { paymentMethod } from '../core/payment/payment.models';
import { AppConfigService, OrderService } from '../core/services/public-api.service';
import { readJson } from '../core/util/storage';
import { XofPipe } from '../shared/ui/format';
import { StateView } from '../shared/ui/state-view';
import { LAST_ORDER_KEY } from './checkout';

type Step = 'idle' | 'sending' | 'waiting' | 'done';

/**
 * Étape de paiement Mobile Money — APERÇU (D05) : montre le parcours (demande envoyée, validation sur
 * le téléphone, confirmation) sans aucun appel à l'opérateur. Rien n'est débité, aucune référence
 * de transaction n'est inventée et la commande reste « paiement en attente ».
 * Quand le serveur annoncera payment.enabled, cette page appellera POST /payments/initiate/.
 */
@Component({
  selector: 'app-payment',
  imports: [RouterLink, XofPipe, StateView],
  template: `
    <div class="container page narrow">
      <app-state [loading]="loading()" [error]="error()" (retry)="fetch()">
        @if (order(); as o) {
          @if (method(); as m) {
            <h1>Paiement de votre commande</h1>
            <p class="muted">
              Commande <strong class="num">{{ o.public_reference }}</strong> enregistrée.
            </p>

            @if (!online()) {
              <div class="notice notice-warn" role="note">
                <strong>Aperçu — le paiement en ligne n’est pas encore activé</strong>
                <p>
                  Aucune demande n’est envoyée à {{ m.label }} et aucun montant n’est débité. Ce
                  parcours montre les étapes du futur paiement ; le règlement se fait selon les
                  modalités indiquées par la Boutique.
                </p>
              </div>
            }

            <section class="panel card" aria-labelledby="pay-t">
              <div class="op">
                <span
                  class="logo"
                  [style.background]="m.bg"
                  [style.color]="m.fg"
                  aria-hidden="true"
                  >{{ m.initials }}</span
                >
                <div>
                  <h2 id="pay-t" class="h">{{ m.label }}</h2>
                  <p class="small muted">Bénéficiaire : Boutique INP-HB</p>
                </div>
              </div>
              <dl class="kv">
                <div>
                  <dt>Montant</dt>
                  <dd class="amount num">{{ o.total_xof | xof }}</dd>
                </div>
                <div>
                  <dt>Numéro</dt>
                  <dd class="num">{{ phone() || 'numéro indiqué à la commande' }}</dd>
                </div>
              </dl>

              <ol class="steps" aria-label="Étapes du paiement">
                <li [class.done]="reached('sending')" [class.current]="step() === 'sending'">
                  <span class="dot" aria-hidden="true">1</span>
                  <span>
                    <strong>Demande de paiement</strong>
                    <span class="small muted d">
                      La Boutique envoie une demande de {{ o.total_xof | xof }} à votre compte
                      {{ m.label }}.
                    </span>
                  </span>
                </li>
                <li [class.done]="reached('waiting')" [class.current]="step() === 'waiting'">
                  <span class="dot" aria-hidden="true">2</span>
                  <span>
                    <strong>Validation sur votre téléphone</strong>
                    <span class="small muted d">Vous confirmez {{ m.validation }}.</span>
                  </span>
                </li>
                <li [class.done]="step() === 'done'">
                  <span class="dot" aria-hidden="true">3</span>
                  <span>
                    <strong>Confirmation</strong>
                    <span class="small muted d">
                      La commande passe en « Payée » dès la confirmation de l’opérateur.
                    </span>
                  </span>
                </li>
              </ol>

              <div aria-live="polite">
                @switch (step()) {
                  @case ('idle') {
                    <button type="button" class="btn btn-primary btn-block" (click)="start()">
                      {{ online() ? 'Payer' : 'Voir l’aperçu du paiement' }}
                      {{ o.total_xof | xof }}
                    </button>
                  }
                  @case ('sending') {
                    <p class="status">
                      <span class="spinner" aria-hidden="true"></span> Envoi de la demande à
                      {{ m.label }}…
                      <span class="tag">aperçu</span>
                    </p>
                  }
                  @case ('waiting') {
                    <p class="status">
                      <span class="spinner" aria-hidden="true"></span> En attente de votre
                      validation {{ m.validation }}…
                      <span class="tag">aperçu</span>
                    </p>
                  }
                  @case ('done') {
                    <div class="notice notice-info">
                      <strong>Aperçu terminé — aucun montant n’a été débité</strong>
                      <p>
                        Votre commande reste « paiement en attente ». Tant que le paiement en ligne
                        n’est pas activé, vous la réglez selon les modalités indiquées par la
                        Boutique.
                      </p>
                    </div>
                  }
                }
              </div>
            </section>

            <div class="row actions">
              <a
                [routerLink]="['/commande/confirmation', o.public_reference]"
                class="btn btn-secondary"
                >Voir ma commande et mon code de retrait</a
              >
              <a routerLink="/boutique" class="btn btn-ghost">Continuer mes achats</a>
            </div>
          }
        }
      </app-state>
    </div>
  `,
  styles: `
    .narrow {
      max-width: 40rem;
    }
    h1 {
      font-size: clamp(1.375rem, 3vw, 1.875rem);
      margin-bottom: 0.25rem;
    }
    .notice {
      margin: 1rem 0;
    }
    .card {
      display: grid;
      gap: 1.25rem;
    }
    .op {
      display: flex;
      gap: 0.875rem;
      align-items: center;
    }
    .op p {
      margin: 0;
    }
    .h {
      font-size: var(--fs-xl);
      margin: 0;
    }
    .logo {
      flex: none;
      display: inline-grid;
      place-items: center;
      width: 3.25rem;
      height: 3.25rem;
      border-radius: 0.875rem;
      font-weight: 800;
    }
    .kv {
      margin: 0;
      display: grid;
      gap: 0.5rem;
      border-top: 1px solid var(--line);
      border-bottom: 1px solid var(--line);
      padding: 0.875rem 0;
    }
    .kv div {
      display: flex;
      justify-content: space-between;
      gap: 1rem;
    }
    .kv dd {
      margin: 0;
      font-weight: 700;
    }
    .amount {
      font-size: var(--fs-xl);
      color: var(--green-strong);
    }
    .steps {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 0.875rem;
    }
    .steps li {
      display: flex;
      gap: 0.75rem;
      align-items: flex-start;
      opacity: 0.6;
    }
    .steps li.done,
    .steps li.current {
      opacity: 1;
    }
    .dot {
      flex: none;
      display: inline-grid;
      place-items: center;
      width: 1.75rem;
      height: 1.75rem;
      border-radius: 50%;
      border: 2px solid var(--line-strong);
      font-size: var(--fs-sm);
      font-weight: 800;
    }
    .done .dot {
      background: var(--green);
      border-color: var(--green);
      color: var(--white);
    }
    .current .dot {
      border-color: var(--green);
      color: var(--green);
    }
    .d {
      display: block;
    }
    .status {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      align-items: center;
      margin: 0;
      font-weight: 600;
    }
    .tag {
      font-size: var(--fs-xs);
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      padding: 0.125rem 0.5rem;
      border-radius: 999px;
      background: var(--surface);
      color: var(--muted);
    }
    .actions {
      margin-top: 1.5rem;
    }
  `,
})
export class PaymentPage implements OnDestroy {
  readonly reference = input.required<string>();
  private orders = inject(OrderService);
  private config = inject(AppConfigService);
  private router = inject(Router);
  protected order = signal<OrderConfirmation | OrderTracking | null>(null);
  protected loading = signal(false);
  protected error = signal<ApiError | null>(null);
  protected step = signal<Step>('idle');
  /** Numéro saisi à la commande : transmis par l'état de navigation, jamais stocké. */
  protected phone = signal<string>(
    (this.router.getCurrentNavigation()?.extras.state?.['paymentPhone'] as string | undefined) ??
      (history.state?.paymentPhone as string | undefined) ??
      '',
  );
  protected method = computed(() => paymentMethod(this.order()?.payment_method));
  protected online = computed(() => this.config.current()?.payment?.enabled === true);
  private timers: ReturnType<typeof setTimeout>[] = [];

  ngOnInit(): void {
    this.config.load().subscribe({ error: () => undefined });
    const last = readJson<OrderConfirmation>(LAST_ORDER_KEY, 'session');
    if (last?.public_reference === this.reference()) this.show(last);
    else this.fetch();
  }

  ngOnDestroy(): void {
    this.timers.forEach(clearTimeout);
  }

  fetch(): void {
    this.loading.set(true);
    this.error.set(null);
    this.orders.track(this.reference()).subscribe({
      next: (o) => {
        this.loading.set(false);
        this.show(o);
      },
      error: (e: ApiError) => {
        this.error.set(e);
        this.loading.set(false);
      },
    });
  }

  private show(o: OrderConfirmation | OrderTracking): void {
    // Pas de Mobile Money choisi (ou commande déjà payée) : rien à montrer ici.
    if (paymentMethod(o.payment_method)?.kind !== 'mobile_money' || o.payment_status === 'paid') {
      this.router.navigate(['/commande/confirmation', o.public_reference], { replaceUrl: true });
      return;
    }
    this.order.set(o);
  }

  protected reached(step: Step): boolean {
    const order: Step[] = ['idle', 'sending', 'waiting', 'done'];
    return order.indexOf(this.step()) >= order.indexOf(step);
  }

  /** Aperçu : enchaîne les étapes sans aucun appel réseau vers l'opérateur. */
  protected start(): void {
    this.step.set('sending');
    this.timers.push(setTimeout(() => this.step.set('waiting'), 1400));
    this.timers.push(setTimeout(() => this.step.set('done'), 3600));
  }
}
