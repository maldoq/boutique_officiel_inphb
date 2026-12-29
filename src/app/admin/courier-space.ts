import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminApiService } from '../core/admin/admin-api.service';
import { ApiError } from '../core/api/api-error';
import { CourierRow, DeliveryCard } from '../core/models/admin.models';
import { formatNational } from '../core/payment/payment.models';
import { ConfirmService } from '../shared/ui/confirm';
import { FrDatePipe, XofPipe } from '../shared/ui/format';
import { StateView } from '../shared/ui/state-view';
import { ThumbStrip } from '../shared/ui/thumb';
import { ToastService } from '../shared/ui/toast';
import { destination, waiting } from './deliveries';

const REFRESH_MS = 15_000;
type Step = 'pickup' | 'start' | 'deliver' | 'fail';

/**
 * Espace livreur (/admin/mes-livraisons) : se mettre en service, prendre une commande de la file,
 * puis déclarer récupéré → en route → livré (code donné par le client) ou échec.
 */
@Component({
  selector: 'app-courier-space',
  imports: [FormsModule, XofPipe, FrDatePipe, StateView, ThumbStrip],
  template: `
    <app-state [loading]="!me() && loading()" [error]="me() ? null : error()" (retry)="load()">
      @if (me(); as m) {
        <div class="hero panel">
          <div>
            <h1 class="h1">Bonjour {{ m.first_name }}</h1>
            <p class="small muted">
              {{ m.kind_label }} · {{ m.vehicle_label }}
              @if (m.active_until) {
                · mission jusqu’au {{ m.active_until | frDate: false }}
              }
            </p>
            <p class="small">
              <strong>{{ m.open_deliveries }}</strong
              >/{{ m.max_active_deliveries }} en cours ·
              <strong>{{ m.delivered_today }}</strong> livrée(s) aujourd’hui ·
              {{ m.delivered_total }} au total
            </p>
          </div>
          @if (m.can_work) {
            <button
              type="button"
              class="duty"
              [class.on]="m.is_available"
              [attr.aria-pressed]="m.is_available"
              [disabled]="busy()"
              (click)="toggleDuty(m)"
            >
              <span class="knob" aria-hidden="true"></span>
              {{ m.is_available ? 'En service' : 'Hors service' }}
            </button>
          } @else {
            <p class="notice notice-warn small">
              {{
                !m.is_active
                  ? 'Votre profil livreur est désactivé : contactez la Boutique.'
                  : m.period_state === 'upcoming'
                    ? 'Votre mission n’a pas encore commencé.'
                    : 'Votre mission est terminée.'
              }}
            </p>
          }
        </div>

        <section aria-labelledby="mine-t">
          <h2 id="mine-t" class="h2">Mes livraisons en cours ({{ active().length }})</h2>
          @for (c of active(); track c.order_id) {
            <article class="card panel">
              <header class="card-h">
                <span class="ref">{{ c.public_reference }}</span>
                <span class="badge badge-orange">{{ c.shipment_status_label }}</span>
              </header>
              <p class="dest">{{ destination(c) }}</p>
              <app-thumb-strip class="parcel" [items]="c.items" [max]="4" [size]="40" />
              <p class="small muted">{{ c.zone?.name }}</p>
              @if (c.address_line) {
                <p class="small">{{ c.address_line }}</p>
              }
              @if (c.instructions) {
                <p class="small instr">« {{ c.instructions }} »</p>
              }
              <p>
                Client : <strong>{{ c.recipient_name }}</strong>
              </p>
              <div class="reach">
                @if (c.recipient_phone) {
                  <a class="btn btn-secondary" [href]="'tel:' + c.recipient_phone">
                    <span aria-hidden="true">📞</span>
                    <span
                      >Appeler <strong class="num">{{ phone(c.recipient_phone) }}</strong></span
                    >
                  </a>
                }
                @if (c.directions_url) {
                  <a
                    class="btn btn-secondary"
                    [href]="c.directions_url"
                    target="_blank"
                    rel="noopener"
                  >
                    <span aria-hidden="true">🧭</span> Itinéraire
                  </a>
                }
              </div>
              @if (c.has_location) {
                <p class="small muted">📍 Position exacte partagée par le client</p>
              } @else if (c.directions_url) {
                <p class="small warn-t">
                  Position non partagée : l’itinéraire suit l’adresse, appelez pour préciser.
                </p>
              }
              @if (c.pickup_deadline_at) {
                <p class="small warn-t">
                  À remettre avant le {{ c.pickup_deadline_at | frDate }}, sinon retour en stock
                </p>
              }
              <p class="small">
                {{ c.items_count }} article(s) ·
                @if (c.payment_status === 'paid') {
                  déjà payée
                } @else {
                  <strong>à encaisser : {{ c.total_xof | xof }}</strong>
                  @if (c.payment_method_label) {
                    ({{ c.payment_method_label }})
                  }
                }
              </p>
              @if (c.delivery_attempts > 0) {
                <p class="small warn-t">{{ c.delivery_attempts }} tentative(s) échouée(s)</p>
              }

              @if (codeFor() === c.order_id) {
                <form class="code" (ngSubmit)="step(c, 'deliver')">
                  <label for="code-{{ c.order_id }}">Code remis par le client</label>
                  <input
                    id="code-{{ c.order_id }}"
                    class="input"
                    name="code"
                    [(ngModel)]="code"
                    autocomplete="off"
                    autocapitalize="characters"
                    placeholder="Ex. 7KQ2MX"
                    required
                  />
                  <div class="row">
                    <button
                      type="submit"
                      class="btn btn-primary"
                      [disabled]="busy() || !code.trim()"
                    >
                      Confirmer la livraison
                    </button>
                    <button type="button" class="btn btn-ghost" (click)="codeFor.set(null)">
                      Annuler
                    </button>
                  </div>
                </form>
              } @else if (failFor() === c.order_id) {
                <form class="code" (ngSubmit)="step(c, 'fail')">
                  <label for="fail-{{ c.order_id }}">Que s’est-il passé ?</label>
                  <input
                    id="fail-{{ c.order_id }}"
                    class="input"
                    name="note"
                    [(ngModel)]="note"
                    placeholder="Ex. client absent, injoignable"
                    required
                  />
                  <div class="row">
                    <button
                      type="submit"
                      class="btn btn-danger"
                      [disabled]="busy() || !note.trim()"
                    >
                      Déclarer l’échec
                    </button>
                    <button type="button" class="btn btn-ghost" (click)="failFor.set(null)">
                      Annuler
                    </button>
                  </div>
                </form>
              } @else {
                <div class="row steps">
                  @if (c.order_status === 'ready_for_pickup') {
                    <button
                      type="button"
                      class="btn btn-primary"
                      [disabled]="busy()"
                      (click)="step(c, 'pickup')"
                    >
                      J’ai récupéré le colis
                    </button>
                    <button
                      type="button"
                      class="btn btn-ghost"
                      [disabled]="busy()"
                      (click)="giveBack(c)"
                    >
                      Rendre à la file
                    </button>
                  } @else {
                    @if (c.shipment_status !== 'out_for_delivery') {
                      <button
                        type="button"
                        class="btn btn-secondary"
                        [disabled]="busy()"
                        (click)="step(c, 'start')"
                      >
                        Je pars livrer
                      </button>
                    }
                    <button
                      type="button"
                      class="btn btn-primary"
                      [disabled]="busy()"
                      (click)="openCode(c)"
                    >
                      Livrée
                    </button>
                    <button
                      type="button"
                      class="btn btn-ghost"
                      [disabled]="busy()"
                      (click)="openFail(c)"
                    >
                      Échec
                    </button>
                  }
                </div>
              }
            </article>
          } @empty {
            <p class="muted small empty">
              Aucune livraison en cours.
              {{ m.is_available ? 'Prenez une commande dans la file ci-dessous.' : '' }}
            </p>
          }
        </section>

        <section aria-labelledby="queue-t">
          <h2 id="queue-t" class="h2">
            File d’attente de mes zones ({{ queue().length }})
            <span class="small muted live">actualisée toutes les 15 s</span>
          </h2>
          @if (!m.is_available && m.can_work) {
            <p class="notice small">Mettez-vous en service pour prendre une commande.</p>
          }
          @for (c of queue(); track c.order_id) {
            <article class="card panel row-between q">
              <div>
                <p class="dest">{{ destination(c) }}</p>
                <app-thumb-strip class="parcel" [items]="c.items" [max]="4" [size]="40" />
                <p class="small muted">
                  {{ c.public_reference }} · {{ c.zone?.name }} · {{ c.items_count }} article(s) ·
                  prête {{ waiting(c.waiting_minutes) }}
                </p>
              </div>
              <button
                type="button"
                class="btn btn-primary"
                [disabled]="
                  busy() || !m.is_available || m.open_deliveries >= m.max_active_deliveries
                "
                (click)="claim(c)"
              >
                Prendre
              </button>
            </article>
          } @empty {
            <p class="muted small empty">Aucune commande en attente dans vos zones.</p>
          }
        </section>

        @if (done().length) {
          <section aria-labelledby="done-t">
            <h2 id="done-t" class="h2">Livrées récemment</h2>
            <ul class="done small">
              @for (c of done(); track c.order_id) {
                <li>
                  ✅ {{ c.public_reference }} — {{ destination(c) }} ·
                  {{ c.assignment?.completed_at | frDate }}
                </li>
              }
            </ul>
          </section>
        }
      }
    </app-state>
  `,
  styles: `
    .hero {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
      flex-wrap: wrap;
    }
    .h1 {
      font-size: var(--fs-2xl);
      margin: 0;
    }
    .h2 {
      font-size: var(--fs-lg);
      margin: 1.5rem 0 0.75rem;
    }
    .duty {
      display: inline-flex;
      align-items: center;
      gap: 0.625rem;
      border: 2px solid var(--line-strong);
      border-radius: 999px;
      padding: 0.5rem 1.125rem 0.5rem 0.5rem;
      font: inherit;
      font-weight: 700;
      background: var(--surface);
      cursor: pointer;
      min-height: 3rem;
    }
    .duty .knob {
      width: 1.75rem;
      height: 1.75rem;
      border-radius: 50%;
      background: var(--line-strong);
    }
    .duty.on {
      border-color: var(--green);
      background: var(--green-soft);
    }
    .duty.on .knob {
      background: var(--green);
    }
    .card {
      margin-bottom: 0.75rem;
    }
    .card p {
      margin: 0.25rem 0;
    }
    .card-h {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .ref {
      font-weight: 600;
      font-family: var(--font-mono, monospace);
    }
    .dest {
      font-size: var(--fs-lg);
      font-weight: 600;
    }
    .instr {
      font-style: italic;
    }
    .reach {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(200px, 100%), 1fr));
      gap: 0.5rem;
      margin: 0.75rem 0;
      max-width: 32rem;
    }
    .reach .btn {
      min-height: 3rem;
    }
    .warn-t {
      color: #a35a00;
      font-weight: 600;
    }
    .steps {
      margin-top: 0.75rem;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
    .steps .btn {
      min-height: 2.75rem;
    }
    .code {
      margin-top: 0.75rem;
      display: grid;
      gap: 0.5rem;
      max-width: 22rem;
    }
    .code .input {
      font-size: var(--fs-lg);
      letter-spacing: 0.1em;
      text-transform: uppercase;
      font-weight: 700;
    }
    .q {
      align-items: center;
      gap: 1rem;
    }
    .live {
      font-weight: 400;
      margin-left: 0.5rem;
    }
    .empty {
      margin: 0.5rem 0;
    }
    .done {
      padding-left: 0;
      list-style: none;
      display: grid;
      gap: 0.375rem;
    }
  `,
})
export class CourierSpacePage {
  private api = inject(AdminApiService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);
  protected readonly destination = destination;
  protected readonly waiting = waiting;
  protected readonly phone = formatNational;

  protected me = signal<CourierRow | null>(null);
  protected active = signal<DeliveryCard[]>([]);
  protected done = signal<DeliveryCard[]>([]);
  protected queue = signal<DeliveryCard[]>([]);
  protected loading = signal(false);
  protected busy = signal(false);
  protected error = signal<ApiError | null>(null);
  protected codeFor = signal<string | null>(null);
  protected failFor = signal<string | null>(null);
  protected code = '';
  protected note = '';

  constructor() {
    this.load();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible' && !this.codeFor() && !this.failFor())
        this.load(true);
    }, REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected load(silent = false): void {
    if (!silent) this.loading.set(true);
    this.api.courierMe().subscribe({
      next: (m) => {
        this.me.set(m);
        this.loading.set(false);
        this.error.set(null);
      },
      error: (e: ApiError) => {
        this.loading.set(false);
        if (!silent) this.error.set(e);
      },
    });
    this.api.courierDeliveries().subscribe({
      next: (d) => {
        this.active.set(d.active);
        this.done.set(d.done);
      },
      error: () => undefined,
    });
    this.api.courierQueue().subscribe({ next: (q) => this.queue.set(q), error: () => undefined });
  }

  protected toggleDuty(m: CourierRow): void {
    this.busy.set(true);
    this.api.setCourierAvailability(!m.is_available).subscribe({
      next: (row) => {
        this.busy.set(false);
        this.me.set(row);
        this.toast.show(row.is_available ? 'Vous êtes en service.' : 'Vous êtes hors service.');
        this.load(true);
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        this.toast.show(e.message, 'error');
      },
    });
  }

  protected claim(c: DeliveryCard): void {
    this.busy.set(true);
    this.api.courierAction(c.order_id, 'claim').subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.show(`${c.public_reference} est à vous : récupérez le colis à la Boutique.`);
        this.load(true);
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        this.toast.show(e.message, 'error');
        this.load(true);
      },
    });
  }

  protected openCode(c: DeliveryCard): void {
    this.code = '';
    this.failFor.set(null);
    this.codeFor.set(c.order_id);
  }

  protected openFail(c: DeliveryCard): void {
    this.note = '';
    this.codeFor.set(null);
    this.failFor.set(c.order_id);
  }

  protected step(c: DeliveryCard, step: Step): void {
    this.busy.set(true);
    const body =
      step === 'deliver'
        ? { code: this.code.trim() }
        : step === 'fail'
          ? { note: this.note.trim() }
          : {};
    this.api.courierAction(c.order_id, step, body).subscribe({
      next: () => {
        this.busy.set(false);
        this.codeFor.set(null);
        this.failFor.set(null);
        const messages: Record<Step, string> = {
          pickup: 'Colis récupéré : bonne route !',
          start: 'Le client voit que vous êtes en route.',
          deliver: 'Livraison confirmée. Merci !',
          fail: 'Échec enregistré : la Boutique est prévenue.',
        };
        this.toast.show(messages[step]);
        this.load(true);
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        this.toast.show(e.message, 'error');
      },
    });
  }

  protected async giveBack(c: DeliveryCard): Promise<void> {
    const ok = await this.confirm.ask(
      'Rendre la commande ?',
      `${c.public_reference} retournera dans la file pour un autre livreur.`,
      'Rendre',
    );
    if (!ok) return;
    this.api.courierAction(c.order_id, 'release', { reason: 'Rendue par le livreur' }).subscribe({
      next: () => {
        this.toast.show('Commande rendue à la file.');
        this.load(true);
      },
      error: (e: ApiError) => this.toast.show(e.message, 'error'),
    });
  }
}
