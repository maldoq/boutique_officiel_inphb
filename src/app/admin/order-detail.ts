import { Component, ElementRef, computed, inject, input, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AdminApiService } from '../core/admin/admin-api.service';
import { AdminAuthService } from '../core/admin/admin-auth';
import { ApiError } from '../core/api/api-error';
import { AdminOrder } from '../core/models/admin.models';
import { OrderStatus } from '../core/models/api.models';
import { FrDatePipe, XofPipe } from '../shared/ui/format';
import { OrderStatusBadge, PaymentStatusBadge } from '../shared/ui/order-badges';
import { StateView } from '../shared/ui/state-view';
import { Thumb } from '../shared/ui/thumb';
import { ToastService } from '../shared/ui/toast';
import { customerName } from './orders';

/**
 * Transitions proposées à l'écran (matrice E.4). C'est une aide de saisie :
 * l'API reste seule à valider la transition (409 invalid_status_transition sinon).
 */
const NEXT: Record<OrderStatus, OrderStatus[]> = {
  pending: ['preparing', 'ready_for_pickup', 'cancelled'],
  preparing: ['ready_for_pickup', 'cancelled'],
  ready_for_pickup: ['collected', 'cancelled'],
  collected: [],
  shipped: [],
  delivered: [],
  cancelled: [],
};

const ACTION_LABEL: Partial<Record<OrderStatus, string>> = {
  preparing: 'Passer en préparation',
  ready_for_pickup: 'Marquer prête au retrait',
  collected: 'Remettre au client',
  cancelled: 'Annuler la commande',
};

@Component({
  selector: 'app-admin-order-detail',
  imports: [
    RouterLink,
    FormsModule,
    XofPipe,
    FrDatePipe,
    StateView,
    OrderStatusBadge,
    PaymentStatusBadge,
    Thumb,
  ],
  template: `
    <p class="small"><a routerLink="/admin/orders">← Commandes</a></p>
    <app-state [loading]="loading()" [error]="error()" (retry)="load()">
      @if (order(); as o) {
        <div class="row-between head">
          <div>
            <h1 class="h1 num">{{ o.public_reference }}</h1>
            <p class="small muted">
              Passée le {{ o.created_at | frDate }}
              @if (o.channel) {
                — canal {{ o.channel }}
              }
            </p>
          </div>
          <div class="badges">
            <span class="small muted">Commande</span>
            <app-order-status [status]="o.status" [label]="o.status_label" />
            <span class="small muted">Paiement</span>
            <app-payment-status [status]="o.payment_status" [label]="o.payment_status_label" />
            @if (o.payment_method_label) {
              <span class="small muted">Moyen choisi</span>
              <strong class="small">{{ o.payment_method_label }}</strong>
            }
          </div>
        </div>

        @if (o.pickup_deadline_at && !finished(o.status)) {
          <p class="notice notice-warn">
            ⏳ À récupérer avant le <strong>{{ o.pickup_deadline_at | frDate }}</strong
            >. Passé ce délai, la commande est annulée et le stock remis en vente automatiquement.
          </p>
        }

        @if (o.shipment; as sh) {
          <section class="panel shipment" aria-labelledby="sh-t">
            <h2 id="sh-t" class="h2">Livraison — {{ sh.status_label }}</h2>
            <p class="small">
              {{ sh.recipient_name }} ·
              <a [href]="'tel:' + sh.recipient_phone">{{ sh.recipient_phone }}</a> —
              @if (sh.room_code) {
                <strong>Chambre {{ sh.room_code }}</strong> ({{ sh.zone?.name }})
              } @else if (sh.campus_place) {
                <strong>{{ sh.campus_place }}</strong> ({{ sh.zone?.name }})
              } @else {
                {{ sh.city }}{{ sh.district ? ', ' + sh.district : '' }}
                @if (sh.landmark) {
                  <br /><span class="muted">Repère : {{ sh.landmark }}</span>
                }
              }
              @if (sh.instructions) {
                <br /><span class="muted">Instructions : {{ sh.instructions }}</span>
              }
            </p>
            @if (sh.directions_url) {
              <p class="small">
                <a [href]="sh.directions_url" target="_blank" rel="noopener">{{
                  sh.latitude
                    ? '📍 Voir l’itinéraire (position exacte du client)'
                    : '🗺️ Voir l’itinéraire (d’après l’adresse, approximatif)'
                }}</a>
              </p>
            }
            @if (o.customer?.affiliation_label) {
              <p class="small muted">Client : {{ o.customer!.affiliation_label }}</p>
            }
            @if (sh.courier_name) {
              <p class="small">
                🛵 Livreur : <strong>{{ sh.courier_name }}</strong>
                @if (sh.courier_phone) {
                  · <a [href]="'tel:' + sh.courier_phone">{{ sh.courier_phone }}</a>
                }
              </p>
            } @else if (o.status === 'ready_for_pickup') {
              <p class="notice notice-info small">
                En file d’attente des livreurs.
                <a routerLink="/admin/livraisons">Confier à un livreur</a>
              </p>
            }
            <p class="small muted">
              {{ sh.carrier || 'Transporteur à désigner' }}
              @if (sh.tracking_number) {
                · suivi {{ sh.tracking_number }}
              }
              @if (sh.estimated_delivery_date) {
                · estimée le {{ sh.estimated_delivery_date | frDate: false }}
              }
            </p>
            <ol class="small">
              @for (e of sh.events; track e.id) {
                <li>
                  {{ e.occurred_at | frDate }} — <strong>{{ e.status_label }}</strong>
                  @if (e.location) {
                    ({{ e.location }})
                  }
                  @if (e.note) {
                    — {{ e.note }}
                  }
                </li>
              }
            </ol>
          </section>
        }

        @if (o.payment_status !== 'paid') {
          <p class="notice notice-info">
            Paiement non encaissé par la plateforme. Un éventuel règlement au comptoir n’est pas
            enregistré comme paiement en ligne.
          </p>
        }

        @if (auth.can('orders.manage') && actions().length) {
          <div class="actions panel">
            <span class="field-label">Étape suivante</span>
            <div class="row">
              @for (a of actions(); track a) {
                <button
                  type="button"
                  class="btn btn-sm"
                  [class.btn-primary]="a !== 'cancelled'"
                  [class.btn-danger]="a === 'cancelled'"
                  [disabled]="busy()"
                  (click)="act(a)"
                >
                  {{ label(a) }}
                </button>
              }
            </div>
            @if (actionError(); as e) {
              <p class="notice notice-error" role="alert">{{ e.message }}</p>
            }
          </div>
        }

        <div class="grid">
          <section class="panel">
            <h2 class="h2">Client</h2>
            <dl class="kv">
              <div>
                <dt>Nom</dt>
                <dd>{{ name(o) }}</dd>
              </div>
              <div>
                <dt>Téléphone</dt>
                <dd>{{ o.customer?.phone ?? o.customer_phone ?? '—' }}</dd>
              </div>
              <div>
                <dt>E-mail</dt>
                <dd>{{ o.customer?.email ?? o.customer_email ?? '—' }}</dd>
              </div>
            </dl>
            @if (o.customer_note) {
              <p class="note"><strong>Message du client :</strong> {{ o.customer_note }}</p>
            }
          </section>

          <section class="panel" [hidden]="o.fulfillment_method === 'delivery'">
            <h2 class="h2">Retrait</h2>
            <dl class="kv">
              <div>
                <dt>Point</dt>
                <dd>{{ o.pickup_point?.name ?? '—' }}</dd>
              </div>
              <div>
                <dt>Code de retrait</dt>
                <dd class="num code">{{ o.pickup_code ?? '—' }}</dd>
              </div>
              <div>
                <dt>Prête le</dt>
                <dd>{{ o.ready_at | frDate }}</dd>
              </div>
              <div>
                <dt>Retirée le</dt>
                <dd>{{ o.collected_at | frDate }}</dd>
              </div>
              @if (o.cancelled_at) {
                <div>
                  <dt>Annulée le</dt>
                  <dd>{{ o.cancelled_at | frDate }}</dd>
                </div>
              }
              @if (o.cancellation_reason) {
                <div>
                  <dt>Motif</dt>
                  <dd>{{ o.cancellation_reason }}</dd>
                </div>
              }
            </dl>
            <p class="small muted">
              Le code est demandé au client lors de la remise ; ne le lui communiquez pas par
              téléphone.
            </p>
          </section>

          <section class="panel wide">
            <h2 class="h2">Articles</h2>
            <div class="table-wrap">
              <table class="table fiches">
                <thead>
                  <tr>
                    <th>Produit</th>
                    <th>Variante / SKU</th>
                    <th>Source (box / QR)</th>
                    <th class="r">Prix unitaire</th>
                    <th class="r">Qté</th>
                    <th class="r">Total</th>
                  </tr>
                </thead>
                <tbody>
                  @for (i of o.items ?? []; track $index) {
                    <tr>
                      <td data-label="Produit">
                        <div class="prod">
                          <app-thumb [src]="i.image_url" [alt]="i.product_name" [size]="56" />
                          <span>
                            @if (i.product_id && auth.can('catalog.view')) {
                              <a [routerLink]="['/admin/products', i.product_id]"
                                ><strong>{{ i.product_name }}</strong></a
                              >
                            } @else {
                              <strong>{{ i.product_name }}</strong>
                            }
                            @if (i.product_reference) {
                              <br /><span class="small muted">{{ i.product_reference }}</span>
                            }
                          </span>
                        </div>
                      </td>
                      <td data-label="Variante / SKU">
                        {{ i.variant_label }}<br /><span class="small muted num">{{ i.sku }}</span>
                      </td>
                      <td data-label="Source (box / QR)">
                        @if (i.source?.box_code) {
                          <span class="badge badge-orange">{{ i.source!.box_code }}</span>
                          <span class="small muted num">{{ i.source!.qr_code }}</span>
                        } @else {
                          <span class="muted">Sans QR</span>
                        }
                      </td>
                      <td class="r num" data-label="Prix unitaire">{{ i.unit_price_xof | xof }}</td>
                      <td class="r num" data-label="Qté">{{ i.quantity }}</td>
                      <td class="r num" data-label="Total">{{ i.line_total_xof | xof }}</td>
                    </tr>
                  }
                </tbody>
                <tfoot>
                  @if (o.discount_xof) {
                    <tr>
                      <th colspan="5" class="r">
                        Remise
                        @if (o.promo_code) {
                          (code <span class="num">{{ o.promo_code }}</span
                          >)
                        }
                      </th>
                      <td class="r num">− {{ o.discount_xof | xof }}</td>
                    </tr>
                  }
                  <tr>
                    <th colspan="5" class="r">Total (calculé par le serveur)</th>
                    <td class="r num">
                      <strong>{{ o.total_xof | xof }}</strong>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          <section class="panel">
            <h2 class="h2">Historique</h2>
            <ol class="hist">
              @for (h of o.status_history ?? []; track $index) {
                <li>
                  <strong>{{ h.to_status_label ?? h.to_status }}</strong>
                  <span class="small muted"
                    >{{ h.created_at | frDate }}
                    @if (h.changed_by) {
                      — {{ h.changed_by }}
                    }
                  </span>
                  @if (h.note) {
                    <span class="small">{{ h.note }}</span>
                  }
                </li>
              } @empty {
                <li class="muted small">Historique non fourni.</li>
              }
            </ol>
          </section>

          <section class="panel">
            <h2 class="h2">Note interne</h2>
            <label class="sr-only" for="inote">Note interne</label>
            <textarea
              id="inote"
              class="textarea"
              rows="3"
              [(ngModel)]="note"
              [disabled]="!auth.can('orders.manage')"
            ></textarea>
            @if (auth.can('orders.manage')) {
              <button
                type="button"
                class="btn btn-sm btn-secondary mt"
                (click)="saveNote()"
                [disabled]="busy() || note === (o.internal_note ?? '')"
              >
                Enregistrer la note
              </button>
            }
          </section>
        </div>
      }
    </app-state>

    <dialog #cancelDlg class="modal" aria-labelledby="cx">
      <form class="modal-body" (submit)="$event.preventDefault(); confirmCancel()">
        <h2 id="cx" class="h2">Annuler la commande ?</h2>
        <p class="small">Les articles seront remis en stock. Cette action est définitive.</p>
        <div class="field">
          <label for="reason">Motif (obligatoire)</label>
          <input
            id="reason"
            class="input"
            name="reason"
            [(ngModel)]="reason"
            maxlength="255"
            required
          />
        </div>
        @if (dialogError(); as e) {
          <p class="notice notice-error mt">{{ e.message }}</p>
        }
        <div class="modal-actions">
          <button type="button" class="btn" (click)="cancelDlg.close()">Ne pas annuler</button>
          <button type="submit" class="btn btn-danger" [disabled]="!reason.trim() || busy()">
            Annuler la commande
          </button>
        </div>
      </form>
    </dialog>

    <dialog #collectDlg class="modal" aria-labelledby="cl">
      <form class="modal-body" (submit)="$event.preventDefault(); confirmCollect()">
        <h2 id="cl" class="h2">Remettre la commande</h2>
        <p class="small">
          Demandez au client son code de retrait et saisissez-le pour confirmer la remise.
        </p>
        <div class="field">
          <label for="pcode">Code de retrait</label>
          <input
            id="pcode"
            class="input num big"
            name="pcode"
            [(ngModel)]="pickupCode"
            maxlength="8"
            autocomplete="off"
            autocapitalize="characters"
            required
          />
        </div>
        @if (dialogError(); as e) {
          <p class="notice notice-error mt">
            {{ e.code === 'invalid_pickup_code' ? 'Code de retrait incorrect.' : e.message }}
          </p>
        }
        <div class="modal-actions">
          <button type="button" class="btn" (click)="collectDlg.close()">Annuler</button>
          <button type="submit" class="btn btn-primary" [disabled]="!pickupCode.trim() || busy()">
            Confirmer la remise
          </button>
        </div>
      </form>
    </dialog>
  `,
  styles: `
    .head {
      margin-bottom: 1rem;
      align-items: flex-start;
    }
    .prod {
      display: flex;
      gap: 0.75rem;
      align-items: center;
    }
    .h1 {
      font-size: var(--fs-2xl);
      margin: 0;
    }
    .head p {
      margin: 0.25rem 0 0;
    }
    .badges {
      display: flex;
      gap: 0.5rem;
      align-items: center;
      flex-wrap: wrap;
    }
    .actions {
      display: grid;
      gap: 0.75rem;
      margin: 1rem 0;
      border-left: 4px solid var(--green);
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 1rem;
      margin-top: 1rem;
    }
    .wide {
      grid-column: 1 / -1;
    }
    .h2 {
      font-size: var(--fs-lg);
    }
    .kv {
      display: grid;
      gap: 0.375rem;
      margin: 0;
    }
    .kv div {
      display: flex;
      justify-content: space-between;
      gap: 1rem;
    }
    .kv dt {
      color: var(--muted);
      font-size: var(--fs-sm);
    }
    .kv dd {
      margin: 0;
      font-weight: 600;
      text-align: right;
    }
    .code {
      letter-spacing: 0.15em;
    }
    .note {
      margin-top: 1rem;
      font-size: var(--fs-sm);
    }
    .hist {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 0.75rem;
    }
    .hist li {
      display: grid;
      padding-left: 1rem;
      border-left: 2px solid var(--green);
    }
    .mt {
      margin-top: 0.75rem;
    }
    .big {
      font-size: 1.5rem;
      letter-spacing: 0.2em;
      text-align: center;
    }
    @media (max-width: 860px) {
      .grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class OrderDetailPage {
  readonly id = input.required<string>();
  readonly retrait = input<string>();
  private api = inject(AdminApiService);
  protected auth = inject(AdminAuthService);
  private toast = inject(ToastService);
  private cancelDlg = viewChild<ElementRef<HTMLDialogElement>>('cancelDlg');
  private collectDlg = viewChild<ElementRef<HTMLDialogElement>>('collectDlg');

  protected order = signal<AdminOrder | null>(null);
  protected loading = signal(true);
  protected error = signal<ApiError | null>(null);
  protected busy = signal(false);
  protected actionError = signal<ApiError | null>(null);
  protected dialogError = signal<ApiError | null>(null);
  protected note = '';
  protected reason = '';
  protected pickupCode = '';
  protected name = customerName;
  /** Transitions annoncées par le serveur (selon le mode de réception), sinon table locale. */
  protected actions = computed(() => {
    const o = this.order();
    if (!o) return [];
    return (o.allowed_transitions ?? NEXT[o.status] ?? []).filter((s) => s in ACTION_LABEL);
  });

  ngOnInit(): void {
    this.load(true);
  }

  load(fromLookup = false): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.order(this.id()).subscribe({
      next: (o) => {
        this.order.set(o);
        this.note = o.internal_note ?? '';
        this.loading.set(false);
        if (
          fromLookup &&
          this.retrait() &&
          o.status === 'ready_for_pickup' &&
          this.auth.can('orders.manage')
        ) {
          queueMicrotask(() => this.act('collected'));
        }
      },
      error: (e: ApiError) => {
        this.error.set(e);
        this.loading.set(false);
      },
    });
  }

  protected finished(s: OrderStatus): boolean {
    return ['collected', 'delivered', 'cancelled'].includes(s);
  }

  protected label(s: OrderStatus): string {
    if (s === 'ready_for_pickup' && this.order()?.fulfillment_method === 'delivery')
      return 'Prête : mettre en file des livreurs';
    return ACTION_LABEL[s] ?? s;
  }

  protected act(target: OrderStatus): void {
    this.actionError.set(null);
    this.dialogError.set(null);
    if (target === 'cancelled') {
      this.reason = '';
      this.cancelDlg()?.nativeElement.showModal();
      return;
    }
    if (target === 'collected') {
      this.pickupCode = '';
      this.collectDlg()?.nativeElement.showModal();
      return;
    }
    this.changeStatus(target);
  }

  private changeStatus(status: OrderStatus, reason?: string): void {
    const o = this.order();
    if (!o) return;
    this.busy.set(true);
    this.api.changeStatus(o.id, { status, ...(reason ? { reason } : {}) }).subscribe({
      next: (u) => {
        this.busy.set(false);
        this.order.set(u);
        this.cancelDlg()?.nativeElement.close();
        this.toast.show(`Statut : ${u.status_label}.`);
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        if (this.cancelDlg()?.nativeElement.open) this.dialogError.set(e);
        else this.actionError.set(e);
        if (e.code === 'invalid_status_transition') this.load();
      },
    });
  }

  protected confirmCancel(): void {
    if (this.reason.trim()) this.changeStatus('cancelled', this.reason.trim());
  }

  protected confirmCollect(): void {
    const o = this.order();
    const code = this.pickupCode.trim().toUpperCase();
    if (!o || !code) return;
    this.busy.set(true);
    this.dialogError.set(null);
    this.api.verifyPickup(o.id, code).subscribe({
      next: (u) => {
        this.busy.set(false);
        this.order.set(u);
        this.collectDlg()?.nativeElement.close();
        this.toast.show('Commande remise au client.');
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        this.dialogError.set(e);
      },
    });
  }

  protected saveNote(): void {
    const o = this.order();
    if (!o) return;
    this.busy.set(true);
    this.api.updateInternalNote(o.id, this.note).subscribe({
      next: (u) => {
        this.busy.set(false);
        this.order.set({ ...o, ...u });
        this.toast.show('Note enregistrée.');
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        this.toast.show(e.message, 'error');
      },
    });
  }
}
