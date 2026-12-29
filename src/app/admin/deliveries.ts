import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AdminApiService } from '../core/admin/admin-api.service';
import { AdminAuthService } from '../core/admin/admin-auth';
import { ApiError } from '../core/api/api-error';
import {
  AdminDeliveryZone,
  CourierInput,
  CourierKind,
  CourierRow,
  DeliveryBoard,
  DeliveryCard,
  DeliverySettings,
} from '../core/models/admin.models';
import { ConfirmService } from '../shared/ui/confirm';
import { FrDatePipe, XofPipe } from '../shared/ui/format';
import { StateView } from '../shared/ui/state-view';
import { ThumbStrip } from '../shared/ui/thumb';
import { ToastService } from '../shared/ui/toast';

type Tab = 'live' | 'couriers' | 'zones';
const REFRESH_MS = 10_000;

const PROFILE_TYPES: Record<CourierKind, { id: CourierInput['profile_type']; label: string }[]> = {
  internal: [
    { id: 'student', label: 'Étudiant(e)' },
    { id: 'agent', label: 'Agent INP-HB' },
  ],
  external: [
    { id: 'independent', label: 'Coursier indépendant' },
    { id: 'company', label: 'Société de livraison' },
  ],
};
const VEHICLES: { id: CourierInput['vehicle']; label: string }[] = [
  { id: 'foot', label: 'À pied' },
  { id: 'bike', label: 'Vélo' },
  { id: 'motorbike', label: 'Moto' },
  { id: 'car', label: 'Voiture' },
  { id: 'van', label: 'Camionnette' },
];

function emptyCourier(kind: CourierKind): CourierInput & { email: string; kind: CourierKind } {
  return {
    email: '',
    first_name: '',
    last_name: '',
    phone: '',
    kind,
    profile_type: kind === 'internal' ? 'student' : 'independent',
    company_name: '',
    student_number: '',
    vehicle: kind === 'internal' ? 'foot' : 'motorbike',
    zones: [],
    max_active_deliveries: kind === 'internal' ? 3 : 5,
    is_active: true,
    active_from: null,
    active_until: null,
    notes: '',
  };
}

/** Où livrer, en une ligne : chambre, lieu du campus ou ville + repère. */
export function destination(c: DeliveryCard): string {
  if (c.room_code) return `Chambre ${c.room_code}`;
  if (c.campus_place) return c.campus_place;
  return [c.city, c.district, c.landmark].filter(Boolean).join(' · ');
}

export function waiting(minutes: number | null): string {
  if (minutes === null) return '';
  if (minutes < 1) return 'à l’instant';
  if (minutes < 60) return `depuis ${minutes} min`;
  const h = Math.floor(minutes / 60);
  return `depuis ${h} h ${String(minutes % 60).padStart(2, '0')}`;
}

@Component({
  selector: 'app-admin-deliveries',
  imports: [FormsModule, RouterLink, XofPipe, FrDatePipe, StateView, ThumbStrip],
  template: `
    <div class="row-between head">
      <div>
        <h1 class="h1">Livraisons</h1>
        <p class="small muted">
          Les commandes à livrer passées « Prêtes » entrent dans la file d’attente des livreurs. Ils
          les prennent eux-mêmes, ou vous les confiez (suggestions classées par pertinence).
        </p>
      </div>
      @if (board(); as b) {
        <span class="badge" [class.badge-green]="b.settings.delivery_enabled">
          {{ b.settings.delivery_enabled ? 'Livraison ouverte aux clients' : 'Livraison fermée' }}
        </span>
      }
    </div>

    <div class="tabs" role="tablist">
      @for (t of tabs; track t.id) {
        <button
          type="button"
          role="tab"
          [attr.aria-selected]="tab() === t.id"
          [class.on]="tab() === t.id"
          (click)="selectTab(t.id)"
        >
          {{ t.label }}
        </button>
      }
    </div>

    @switch (tab()) {
      @case ('live') {
        <app-state
          [loading]="!board() && loading()"
          [error]="board() ? null : error()"
          (retry)="refresh()"
        >
          @if (board(); as b) {
            <div class="kpis">
              <div class="kpi">
                <span class="k">{{ b.counts.preparing }}</span
                ><span class="l">En préparation</span>
              </div>
              <div class="kpi warn" [class.hot]="b.counts.queue > 0">
                <span class="k">{{ b.counts.queue }}</span
                ><span class="l">En file d’attente</span>
              </div>
              <div class="kpi">
                <span class="k">{{ b.counts.in_progress }}</span
                ><span class="l">En cours</span>
              </div>
              <div class="kpi ok">
                <span class="k">{{ b.counts.delivered_today }}</span
                ><span class="l">Livrées aujourd’hui</span>
              </div>
              <div class="kpi">
                <span class="k"
                  >{{ b.counts.couriers_available }}/{{ b.counts.couriers_active }}</span
                ><span class="l">Livreurs en service</span>
              </div>
            </div>

            <div class="toolbar">
              <span class="small muted live">
                <span class="dot" aria-hidden="true"></span> Mis à jour
                {{ b.generated_at | frDate }} — actualisation toutes les 10 s
              </span>
              @if (canManage()) {
                <label class="check small">
                  <input
                    type="checkbox"
                    [ngModel]="b.settings.auto_dispatch_enabled"
                    (ngModelChange)="saveSettings({ auto_dispatch_enabled: $event })"
                  />
                  Répartition automatique
                </label>
                <button
                  type="button"
                  class="btn btn-primary btn-sm"
                  [disabled]="busy() || !b.queue.length"
                  (click)="dispatchAll()"
                >
                  Répartir la file maintenant
                </button>
              }
            </div>

            <div class="board">
              <section class="col" aria-labelledby="q-t">
                <h2 id="q-t" class="col-h">
                  File d’attente <span class="count">{{ b.queue.length }}</span>
                </h2>
                @for (c of b.queue; track c.order_id) {
                  <article class="card" [class.late]="(c.waiting_minutes ?? 0) >= 30">
                    <header class="card-h">
                      <a [routerLink]="['/admin/orders', c.order_id]" class="ref">{{
                        c.public_reference
                      }}</a>
                      <span class="badge" [class.badge-blue]="c.zone?.kind === 'campus'">{{
                        c.zone?.name
                      }}</span>
                    </header>
                    <p class="dest">{{ destination(c) }}</p>
                    <app-thumb-strip class="parcel" [items]="c.items" [max]="4" [size]="40" />
                    <p class="small muted">
                      {{ c.recipient_name }} · {{ c.items_count }} article(s) ·
                      {{ c.total_xof | xof }}
                      @if (c.customer_affiliation_label) {
                        · {{ c.customer_affiliation_label }}
                      }
                    </p>
                    <p class="small wait">Prête {{ waiting(c.waiting_minutes) }}</p>
                    @if (c.suggestions?.length) {
                      <ul class="sugg">
                        @for (s of c.suggestions; track s.courier.id; let first = $first) {
                          <li>
                            <span class="grow">
                              <strong>{{ s.courier.full_name }}</strong>
                              @if (first) {
                                <span class="badge badge-green best">Recommandé</span>
                              }
                              <span class="small muted d"
                                >{{ s.score }} pts · {{ s.reasons.join(' · ') }}</span
                              >
                            </span>
                            @if (canManage()) {
                              <button
                                type="button"
                                class="btn btn-sm"
                                [class.btn-primary]="first"
                                [disabled]="busy()"
                                (click)="assign(c, s.courier.id)"
                              >
                                Confier
                              </button>
                            }
                          </li>
                        }
                      </ul>
                    } @else {
                      <p class="notice notice-warn small">
                        Aucun livreur disponible pour cette zone : elle attend qu’un livreur se
                        mette en service.
                      </p>
                    }
                    @if (canManage()) {
                      <select
                        class="select other"
                        aria-label="Confier à un autre livreur"
                        (change)="assignFromSelect(c, $event)"
                      >
                        <option value="">Confier à un autre livreur…</option>
                        @for (r of couriersFor(c); track r.id) {
                          <option [value]="r.id">
                            {{ r.full_name }} ({{ r.open_deliveries }}/{{ r.max_active_deliveries
                            }}{{ r.is_available ? '' : ', hors service' }})
                          </option>
                        }
                      </select>
                    }
                  </article>
                } @empty {
                  <p class="empty small muted">Aucune commande en attente d’un livreur.</p>
                }
              </section>

              <section class="col" aria-labelledby="p-t">
                <h2 id="p-t" class="col-h">
                  En cours <span class="count">{{ b.in_progress.length }}</span>
                </h2>
                @for (c of b.in_progress; track c.order_id) {
                  <article class="card">
                    <header class="card-h">
                      <a [routerLink]="['/admin/orders', c.order_id]" class="ref">{{
                        c.public_reference
                      }}</a>
                      <span class="badge" [class.badge-orange]="c.order_status === 'shipped'">{{
                        c.shipment_status_label
                      }}</span>
                    </header>
                    <p class="dest">{{ destination(c) }}</p>
                    <app-thumb-strip class="parcel" [items]="c.items" [max]="4" [size]="40" />
                    @if (c.courier; as r) {
                      <p class="small">
                        🛵 <strong>{{ r.full_name }}</strong> ·
                        <a [href]="'tel:' + r.phone">{{ r.phone }}</a>
                      </p>
                    }
                    @if (c.assignment; as a) {
                      <p class="small muted">
                        {{ a.mode_label }} le {{ a.assigned_at | frDate }}
                        @if (a.picked_up_at) {
                          · colis récupéré le {{ a.picked_up_at | frDate }}
                        }
                      </p>
                    }
                    @if (c.delivery_attempts > 0) {
                      <p class="small warn-t">{{ c.delivery_attempts }} tentative(s) échouée(s)</p>
                    }
                    @if (canManage()) {
                      <div class="row actions">
                        <select
                          class="select"
                          aria-label="Réaffecter"
                          (change)="reassignFromSelect(c, $event)"
                        >
                          <option value="">Réaffecter à…</option>
                          @for (r of couriersFor(c); track r.id) {
                            @if (r.id !== c.courier?.id) {
                              <option [value]="r.id">{{ r.full_name }}</option>
                            }
                          }
                        </select>
                        @if (c.order_status === 'ready_for_pickup') {
                          <button
                            type="button"
                            class="btn btn-sm btn-ghost"
                            [disabled]="busy()"
                            (click)="release(c)"
                          >
                            Remettre en file
                          </button>
                        }
                      </div>
                    }
                  </article>
                } @empty {
                  <p class="empty small muted">Aucune livraison en cours.</p>
                }
              </section>

              <section class="col" aria-labelledby="c-t">
                <h2 id="c-t" class="col-h">Livreurs</h2>
                @for (r of b.couriers; track r.id) {
                  <article class="courier" [class.off]="!r.can_work">
                    <div class="row-between">
                      <span>
                        <span
                          class="status"
                          [class.on]="r.is_available && r.can_work"
                          aria-hidden="true"
                        ></span>
                        <strong>{{ r.full_name }}</strong>
                      </span>
                      <span class="small muted">{{
                        r.kind === 'internal' ? 'Interne' : 'Externe'
                      }}</span>
                    </div>
                    <p class="small muted">
                      {{ r.vehicle_label }} ·
                      {{
                        !r.can_work ? stateLabel(r) : r.is_available ? 'en service' : 'hors service'
                      }}
                      · {{ r.delivered_today }} livrée(s) aujourd’hui
                    </p>
                    <div
                      class="load"
                      role="meter"
                      [attr.aria-valuenow]="r.open_deliveries"
                      [attr.aria-valuemax]="r.max_active_deliveries"
                      [attr.aria-label]="'Charge de ' + r.full_name"
                    >
                      <span
                        [style.width.%]="(100 * r.open_deliveries) / r.max_active_deliveries"
                      ></span>
                    </div>
                    <p class="small">
                      {{ r.open_deliveries }}/{{ r.max_active_deliveries }} en cours
                      @if (r.deliveries?.length) {
                        : {{ r.deliveries!.join(', ') }}
                      }
                    </p>
                  </article>
                } @empty {
                  <p class="empty small muted">
                    Aucun livreur. Ajoutez-en dans l’onglet « Livreurs ».
                  </p>
                }
              </section>
            </div>
          }
        </app-state>
      }

      @case ('couriers') {
        @if (canManage() && !editing()) {
          <div class="row add">
            <button type="button" class="btn btn-primary btn-sm" (click)="startCreate('internal')">
              + Livreur interne (campus)
            </button>
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              (click)="startCreate('external')"
            >
              + Livreur externe (longues distances)
            </button>
          </div>
        }
        @if (password(); as p) {
          <div class="notice notice-success" role="status">
            <strong>Mot de passe temporaire de {{ p.name }} :</strong>
            <code class="pw">{{ p.value }}</code>
            <p class="small">
              Communiquez-le au livreur : il le changera à sa première connexion sur
              <strong>/admin</strong>. Il ne sera plus affiché.
            </p>
            <button type="button" class="btn btn-sm" (click)="password.set(null)">J’ai noté</button>
          </div>
        }
        @if (editing(); as f) {
          <form class="panel form" (ngSubmit)="saveCourier()" #cf="ngForm">
            <h2 class="h2">
              {{ f.id ? 'Modifier ' + f.first_name + ' ' + f.last_name : 'Nouveau livreur' }}
              — {{ f.kind === 'internal' ? 'interne (campus)' : 'externe (longues distances)' }}
            </h2>
            <div class="form-grid">
              <div class="field">
                <label for="c-fn">Prénom</label>
                <input id="c-fn" class="input" name="fn" [(ngModel)]="f.first_name" required />
              </div>
              <div class="field">
                <label for="c-ln">Nom</label>
                <input id="c-ln" class="input" name="ln" [(ngModel)]="f.last_name" required />
              </div>
              <div class="field">
                <label for="c-em">E-mail (identifiant de connexion)</label>
                <input
                  id="c-em"
                  class="input"
                  type="email"
                  name="em"
                  [(ngModel)]="f.email"
                  [disabled]="!!f.id"
                  required
                />
              </div>
              <div class="field">
                <label for="c-ph">Téléphone</label>
                <input
                  id="c-ph"
                  class="input"
                  type="tel"
                  name="ph"
                  [(ngModel)]="f.phone"
                  required
                />
              </div>
              <div class="field">
                <label for="c-pt">Profil</label>
                <select id="c-pt" class="select" name="pt" [(ngModel)]="f.profile_type">
                  @for (p of profileTypes(f.kind); track p.id) {
                    <option [value]="p.id">{{ p.label }}</option>
                  }
                </select>
              </div>
              @if (f.profile_type === 'company') {
                <div class="field">
                  <label for="c-co">Société</label>
                  <input id="c-co" class="input" name="co" [(ngModel)]="f.company_name" />
                </div>
              }
              @if (f.kind === 'internal') {
                <div class="field">
                  <label for="c-sn"
                    >Matricule / n° agent <span class="optional">(facultatif)</span></label
                  >
                  <input id="c-sn" class="input" name="sn" [(ngModel)]="f.student_number" />
                </div>
              }
              <div class="field">
                <label for="c-ve">Moyen de déplacement</label>
                <select id="c-ve" class="select" name="ve" [(ngModel)]="f.vehicle">
                  @for (v of vehicles; track v.id) {
                    <option [value]="v.id">{{ v.label }}</option>
                  }
                </select>
              </div>
              <div class="field">
                <label for="c-mx">Livraisons simultanées au maximum</label>
                <input
                  id="c-mx"
                  class="input"
                  type="number"
                  min="1"
                  max="20"
                  name="mx"
                  [(ngModel)]="f.max_active_deliveries"
                />
              </div>
              <div class="field">
                <label for="c-af"
                  >Actif à partir du
                  <span class="optional">{{
                    f.kind === 'internal' ? '(facultatif)' : ''
                  }}</span></label
                >
                <input id="c-af" class="input" type="date" name="af" [(ngModel)]="f.active_from" />
              </div>
              <div class="field">
                <label for="c-au"
                  >Actif jusqu’au
                  <span class="optional">{{
                    f.kind === 'internal' ? '(facultatif, ex. fin d’année)' : '(fin de mission)'
                  }}</span></label
                >
                <input
                  id="c-au"
                  class="input"
                  type="date"
                  name="au"
                  [(ngModel)]="f.active_until"
                  [required]="f.kind === 'external'"
                />
              </div>
            </div>
            <fieldset class="zones">
              <legend>
                Zones couvertes <span class="optional">(aucune cochée : toutes ses zones)</span>
              </legend>
              @for (z of zonesFor(f.kind); track z.id) {
                <label class="check">
                  <input
                    type="checkbox"
                    [checked]="f.zones.includes(z.id)"
                    (change)="toggleZone(f, z.id)"
                  />
                  {{ z.name }}
                </label>
              } @empty {
                <p class="small muted">
                  Aucune zone de ce type : créez-en dans « Zones & réglages ».
                </p>
              }
            </fieldset>
            <div class="field">
              <label for="c-no">Notes internes <span class="optional">(facultatif)</span></label>
              <textarea
                id="c-no"
                class="textarea"
                name="no"
                rows="2"
                [(ngModel)]="f.notes"
              ></textarea>
            </div>
            <label class="check">
              <input type="checkbox" name="ac" [(ngModel)]="f.is_active" /> Profil activé
            </label>
            @if (formError(); as e) {
              <div class="notice notice-error" role="alert">
                <p>{{ e.message }}</p>
                @for (m of fieldMessages(e); track m) {
                  <p class="small">{{ m }}</p>
                }
              </div>
            }
            <div class="row">
              <button type="submit" class="btn btn-primary" [disabled]="busy()">Enregistrer</button>
              <button type="button" class="btn btn-ghost" (click)="editing.set(null)">
                Annuler
              </button>
            </div>
          </form>
        }
        <app-state
          [loading]="!couriers() && loading()"
          [error]="couriers() ? null : error()"
          [empty]="couriers()?.length === 0"
          emptyText="Aucun livreur pour le moment."
          (retry)="loadCouriers()"
        >
          <div class="table-wrap">
            <table class="table fiches">
              <thead>
                <tr>
                  <th>Livreur</th>
                  <th>Type</th>
                  <th>Zones</th>
                  <th>Période</th>
                  <th class="r">En cours</th>
                  <th class="r">Livrées</th>
                  <th>État</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (r of couriers() ?? []; track r.id) {
                  <tr [class.dim]="!r.can_work">
                    <td data-label="Livreur">
                      <strong>{{ r.full_name }}</strong>
                      <span class="small muted d">{{ r.phone }} · {{ r.email }}</span>
                    </td>
                    <td class="small" data-label="Type">
                      {{ r.kind === 'internal' ? 'Interne' : 'Externe' }}
                      <span class="muted d"
                        >{{ r.profile_type_label
                        }}{{ r.company_name ? ' — ' + r.company_name : '' }} ·
                        {{ r.vehicle_label }}</span
                      >
                    </td>
                    <td class="small" data-label="Zones">
                      {{ r.zones.length ? zoneNames(r) : 'Toutes' }}
                    </td>
                    <td class="small nowrap" data-label="Période">
                      @if (r.active_from || r.active_until) {
                        {{ r.active_from ? (r.active_from | frDate: false) : '…' }} →
                        {{ r.active_until ? (r.active_until | frDate: false) : '…' }}
                      } @else {
                        Sans limite
                      }
                    </td>
                    <td class="r num" data-label="En cours">
                      {{ r.open_deliveries }}/{{ r.max_active_deliveries }}
                    </td>
                    <td class="r num" data-label="Livrées">
                      {{ r.delivered_total }}
                      <span class="small muted">({{ r.delivered_today }} auj.)</span>
                    </td>
                    <td data-label="État">
                      <span
                        class="badge"
                        [class.badge-green]="r.can_work && r.is_available"
                        [class.badge-red]="!r.can_work"
                        >{{
                          !r.can_work
                            ? stateLabel(r)
                            : r.is_available
                              ? 'En service'
                              : 'Hors service'
                        }}</span
                      >
                    </td>
                    <td class="act nowrap r">
                      <button type="button" class="link-btn small" (click)="showHistory(r)">
                        Courses
                      </button>
                      @if (canManage()) {
                        ·
                        <button type="button" class="link-btn small" (click)="startEdit(r)">
                          Modifier
                        </button>
                        ·
                        <button type="button" class="link-btn small" (click)="toggleActive(r)">
                          {{ r.is_active ? 'Désactiver' : 'Activer' }}
                        </button>
                        ·
                        <button type="button" class="link-btn small" (click)="resetPassword(r)">
                          Mot de passe
                        </button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </app-state>
        @if (history(); as h) {
          <section class="panel history" aria-labelledby="h-t">
            <div class="row-between">
              <h2 id="h-t" class="h2">Courses de {{ h.courier.full_name }}</h2>
              <button type="button" class="btn btn-sm btn-ghost" (click)="history.set(null)">
                Fermer
              </button>
            </div>
            <div class="table-wrap">
              <table class="table fiches">
                <thead>
                  <tr>
                    <th>Commande</th>
                    <th>Destination</th>
                    <th>Prise en charge</th>
                    <th>Issue</th>
                  </tr>
                </thead>
                <tbody>
                  @for (c of h.rows; track $index) {
                    <tr>
                      <td data-label="Commande">
                        <a [routerLink]="['/admin/orders', c.order_id]">{{ c.public_reference }}</a>
                      </td>
                      <td class="small" data-label="Destination">
                        {{ c.zone?.name }} — {{ destination(c) }}
                      </td>
                      <td class="small nowrap" data-label="Prise en charge">
                        {{ c.assignment?.assigned_at | frDate }}
                        <span class="muted d">{{ c.assignment?.mode_label }}</span>
                      </td>
                      <td class="small" data-label="Issue">
                        @if (c.released_at) {
                          Rendue : {{ c.release_reason }}
                        } @else if (c.assignment?.completed_at) {
                          Livrée le {{ c.assignment?.completed_at | frDate }}
                        } @else {
                          {{ c.shipment_status_label }}
                        }
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="4" class="muted small">Aucune course pour le moment.</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        }
      }

      @case ('zones') {
        @if (settings(); as s) {
          <section class="panel" aria-labelledby="s-t">
            <h2 id="s-t" class="h2">Activation</h2>
            <div class="toggles">
              <label class="check">
                <input
                  type="checkbox"
                  [disabled]="!canManage()"
                  [ngModel]="s.delivery_enabled"
                  (ngModelChange)="saveSettings({ delivery_enabled: $event })"
                />
                <span
                  ><strong>Livraison ouverte aux clients</strong>
                  <span class="small muted d"
                    >Fermée : l’option reste grisée « Bientôt disponible » à la commande.</span
                  ></span
                >
              </label>
              <label class="check">
                <input
                  type="checkbox"
                  [disabled]="!canManage()"
                  [ngModel]="s.campus_delivery_enabled"
                  (ngModelChange)="saveSettings({ campus_delivery_enabled: $event })"
                />
                <span
                  ><strong>Livraison sur le campus</strong> — livreurs internes
                  <span class="small muted d"
                    >Réservée aux étudiants et au personnel, jusqu’en chambre.</span
                  ></span
                >
              </label>
              <label class="check">
                <input
                  type="checkbox"
                  [disabled]="!canManage()"
                  [ngModel]="s.national_delivery_enabled"
                  (ngModelChange)="saveSettings({ national_delivery_enabled: $event })"
                />
                <span
                  ><strong>Livraison hors campus</strong> — livreurs externes
                  <span class="small muted d">Yamoussoukro, Abidjan, intérieur du pays.</span></span
                >
              </label>
              <label class="check">
                <input
                  type="checkbox"
                  [disabled]="!canManage()"
                  [ngModel]="s.auto_dispatch_enabled"
                  (ngModelChange)="saveSettings({ auto_dispatch_enabled: $event })"
                />
                <span
                  ><strong>Répartition automatique</strong>
                  <span class="small muted d"
                    >Une commande prête est confiée d’office au livreur en service le mieux placé
                    (charge, tournée en cours, zone, équité).</span
                  ></span
                >
              </label>
              <label class="hold">
                <span
                  ><strong>Délai pour récupérer une commande non payée</strong>
                  <span class="small muted d"
                    >Paiement au retrait ou à la livraison (INP-HB). Compté dès que la commande est
                    prête, ou dès la première absence du client. Ensuite, elle est annulée et le
                    stock remis en vente. S’applique aux prochaines commandes prêtes.</span
                  ></span
                >
                <select
                  class="input"
                  [disabled]="!canManage()"
                  [ngModel]="s.pickup_hold_days"
                  (ngModelChange)="saveSettings({ pickup_hold_days: $event })"
                >
                  @for (d of holdChoices(s.pickup_hold_days); track d) {
                    <option [ngValue]="d">
                      {{ d === 0 ? 'Sans limite' : d === 1 ? '1 jour' : d + ' jours' }}
                    </option>
                  }
                </select>
              </label>
            </div>
          </section>
        }
        <app-state
          [loading]="!zones() && loading()"
          [error]="zones() ? null : error()"
          (retry)="loadZones()"
        >
          @for (kind of zoneKinds; track kind.id) {
            <section class="panel" [attr.aria-labelledby]="'z-' + kind.id">
              <h2 class="h2" [id]="'z-' + kind.id">{{ kind.label }}</h2>
              <div class="table-wrap">
                <table class="table fiches">
                  <thead>
                    <tr>
                      <th>Zone</th>
                      <th class="r">Frais</th>
                      <th>Délai (jours)</th>
                      <th class="r">Livreurs</th>
                      <th>Active</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (z of zonesOf(kind.id); track z.id) {
                      <tr [class.dim]="!z.is_active">
                        <td data-label="Zone">
                          <strong>{{ z.name }}</strong>
                          <span class="small muted d">{{ z.code }} · {{ z.description }}</span>
                          @if (z.kind === 'campus') {
                            <div class="places">
                              @for (p of z.places; track p.id) {
                                <button
                                  type="button"
                                  class="tag"
                                  [class.off]="!p.is_active"
                                  [disabled]="!canManage()"
                                  [title]="
                                    p.is_active ? 'Cliquer pour retirer' : 'Cliquer pour rétablir'
                                  "
                                  (click)="togglePlace(p.id, !p.is_active)"
                                >
                                  {{ p.name }}
                                </button>
                              }
                              @if (canManage()) {
                                <form
                                  class="add-place"
                                  (submit)="$event.preventDefault(); addPlace(z, pl)"
                                >
                                  <input
                                    #pl
                                    class="input input-xs"
                                    placeholder="Nouveau lieu de remise"
                                    aria-label="Nouveau lieu de remise"
                                  />
                                  <button type="submit" class="btn btn-sm">Ajouter</button>
                                </form>
                              }
                            </div>
                          }
                        </td>
                        <td class="r" data-label="Frais">
                          <input
                            class="input input-xs num r"
                            type="number"
                            min="0"
                            step="100"
                            [disabled]="!canManage()"
                            [ngModel]="z.fee_xof"
                            (change)="updateZone(z, { fee_xof: +$any($event.target).value })"
                            [attr.aria-label]="'Frais ' + z.name"
                          />
                        </td>
                        <td class="nowrap" data-label="Délai (jours)">
                          <input
                            class="input input-xs num"
                            type="number"
                            min="0"
                            [disabled]="!canManage()"
                            [ngModel]="z.min_days"
                            (change)="updateZone(z, { min_days: +$any($event.target).value })"
                            [attr.aria-label]="'Délai minimal ' + z.name"
                          />
                          à
                          <input
                            class="input input-xs num"
                            type="number"
                            min="0"
                            [disabled]="!canManage()"
                            [ngModel]="z.max_days"
                            (change)="updateZone(z, { max_days: +$any($event.target).value })"
                            [attr.aria-label]="'Délai maximal ' + z.name"
                          />
                        </td>
                        <td class="r num" data-label="Livreurs">{{ z.couriers_count }}</td>
                        <td data-label="Active">
                          <input
                            type="checkbox"
                            [disabled]="!canManage()"
                            [checked]="z.is_active"
                            (change)="updateZone(z, { is_active: $any($event.target).checked })"
                            [attr.aria-label]="'Zone ' + z.name + ' active'"
                          />
                        </td>
                      </tr>
                    } @empty {
                      <tr>
                        <td colspan="5" class="small muted">Aucune zone.</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              @if (canManage()) {
                <form
                  class="row add-zone"
                  (submit)="$event.preventDefault(); addZone(kind.id, zn, zf)"
                >
                  <input #zn class="input" placeholder="Nom de la nouvelle zone" aria-label="Nom" />
                  <input
                    #zf
                    class="input input-xs"
                    type="number"
                    min="0"
                    step="100"
                    placeholder="Frais"
                    aria-label="Frais"
                  />
                  <button type="submit" class="btn btn-sm">Ajouter la zone</button>
                </form>
              }
            </section>
          }
        </app-state>
      }
    }
  `,
  styles: `
    .hold {
      display: grid;
      gap: 0.375rem;
    }
    .hold .input {
      max-width: 12rem;
    }
    .head {
      align-items: flex-start;
      gap: 1rem;
    }
    .h1 {
      font-size: var(--fs-2xl);
      margin: 0;
    }
    .h2 {
      font-size: var(--fs-lg);
      margin: 0 0 0.75rem;
    }
    .tabs {
      display: flex;
      gap: 0.25rem;
      border-bottom: 1px solid var(--line);
      margin: 1rem 0;
      overflow-x: auto;
    }
    .tabs button {
      background: none;
      border: 0;
      padding: 0.625rem 1rem;
      font: inherit;
      font-weight: 600;
      color: var(--muted);
      border-bottom: 3px solid transparent;
      cursor: pointer;
      white-space: nowrap;
    }
    .tabs button.on {
      color: var(--ink);
      border-color: var(--green);
    }
    .kpis {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
      gap: 0.75rem;
    }
    .kpi {
      background: var(--white);
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      padding: 0.75rem 1rem;
      display: flex;
      flex-direction: column;
    }
    .kpi .k {
      font-size: var(--fs-2xl);
      font-weight: 600;
    }
    .kpi .l {
      font-size: var(--fs-sm);
      color: var(--muted);
    }
    .kpi.warn.hot {
      border-color: var(--orange, #e8890c);
      background: #fff7ec;
    }
    .kpi.ok .k {
      color: var(--green);
    }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 1rem;
      margin: 1rem 0;
    }
    .live {
      flex: 1;
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
    }
    .dot {
      width: 0.5rem;
      height: 0.5rem;
      border-radius: 50%;
      background: var(--green);
      animation: pulse 2s infinite;
    }
    @keyframes pulse {
      50% {
        opacity: 0.3;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .dot {
        animation: none;
      }
    }
    .board {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr));
      gap: 1rem;
      align-items: start;
    }
    .col {
      background: var(--white);
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      padding: 0.75rem;
      display: grid;
      gap: 0.625rem;
    }
    .col-h {
      font-size: var(--fs-md);
      margin: 0;
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .count {
      background: var(--surface);
      border-radius: 999px;
      padding: 0 0.5rem;
      font-size: var(--fs-sm);
    }
    .card,
    .courier {
      border: 1px solid var(--line-strong);
      border-radius: var(--r-md);
      padding: 0.75rem;
      background: var(--white);
    }
    .card.late {
      border-color: var(--orange, #e8890c);
      box-shadow: inset 3px 0 0 var(--orange, #e8890c);
    }
    .card p {
      margin: 0.25rem 0;
    }
    .card-h {
      display: flex;
      justify-content: space-between;
      gap: 0.5rem;
      align-items: center;
    }
    .ref {
      font-weight: 600;
      font-family: var(--font-mono, monospace);
      white-space: nowrap;
    }
    .dest {
      font-weight: 700;
      font-size: var(--fs-md);
    }
    .wait {
      color: var(--muted);
    }
    .card.late .wait,
    .warn-t {
      color: #a35a00;
      font-weight: 600;
    }
    .sugg {
      list-style: none;
      padding: 0;
      margin: 0.5rem 0;
      display: grid;
      gap: 0.375rem;
    }
    .sugg li {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.375rem 0.5rem;
      border-radius: var(--r-sm, 6px);
      background: var(--surface);
    }
    .best {
      margin-left: 0.25rem;
    }
    .grow {
      flex: 1;
      min-width: 0;
    }
    .d {
      display: block;
    }
    .other,
    .actions .select {
      width: 100%;
      margin-top: 0.25rem;
    }
    .actions {
      flex-wrap: nowrap;
      gap: 0.5rem;
    }
    .empty {
      padding: 1rem 0.25rem;
      margin: 0;
    }
    .courier.off {
      opacity: 0.6;
    }
    .courier p {
      margin: 0.25rem 0;
    }
    .status {
      display: inline-block;
      width: 0.625rem;
      height: 0.625rem;
      border-radius: 50%;
      background: var(--line-strong);
      margin-right: 0.375rem;
    }
    .status.on {
      background: var(--green);
    }
    .load {
      height: 0.375rem;
      background: var(--surface);
      border-radius: 999px;
      overflow: hidden;
    }
    .load span {
      display: block;
      height: 100%;
      background: var(--green);
    }
    .add {
      gap: 0.5rem;
      margin-bottom: 1rem;
    }
    .form {
      margin-bottom: 1rem;
    }
    .zones {
      border: 0;
      padding: 0;
      margin: 0.75rem 0;
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem 1.25rem;
    }
    .zones legend {
      font-weight: 600;
      margin-bottom: 0.375rem;
    }
    .pw {
      font-size: var(--fs-lg);
      font-weight: 600;
      margin: 0 0.5rem;
      user-select: all;
    }
    .dim {
      opacity: 0.6;
    }
    .r {
      text-align: right;
    }
    .history {
      margin-top: 1rem;
    }
    .toggles {
      display: grid;
      gap: 0.75rem;
    }
    .toggles .check {
      align-items: flex-start;
    }
    .panel + .panel {
      margin-top: 1rem;
    }
    .input-xs {
      width: 6rem;
      padding: 0.25rem 0.5rem;
      display: inline-block;
    }
    .places {
      display: flex;
      flex-wrap: wrap;
      gap: 0.375rem;
      margin-top: 0.5rem;
      align-items: center;
    }
    .tag {
      border: 1px solid var(--line-strong);
      background: var(--green-soft);
      border-radius: 999px;
      padding: 0.125rem 0.625rem;
      font: inherit;
      font-size: var(--fs-sm);
      cursor: pointer;
    }
    .tag.off {
      background: var(--surface);
      text-decoration: line-through;
      color: var(--muted);
    }
    .add-place {
      display: inline-flex;
      gap: 0.25rem;
    }
    .add-place .input-xs {
      width: 12rem;
    }
    .add-zone {
      margin-top: 0.75rem;
      gap: 0.5rem;
    }
    @media (max-width: 900px) {
      .add-place {
        display: flex;
        flex: 1 1 100%;
      }
      .add-place .input-xs {
        flex: 1;
        width: auto;
        min-width: 0;
      }
      .tag {
        padding: 0.375rem 0.75rem;
      }
      .toolbar {
        gap: 0.5rem;
      }
      .live {
        flex: 1 1 100%;
      }
      .toolbar .btn {
        flex: 1;
      }
      .fiches .input-xs {
        width: 5rem;
        min-height: 40px;
      }
      .fiches td.nowrap .input-xs {
        width: 3.25rem;
      }
    }
  `,
})
export class DeliveriesPage {
  private api = inject(AdminApiService);
  private auth = inject(AdminAuthService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);

  protected readonly tabs: { id: Tab; label: string }[] = [
    { id: 'live', label: 'En direct' },
    { id: 'couriers', label: 'Livreurs' },
    { id: 'zones', label: 'Zones & réglages' },
  ];
  protected readonly zoneKinds = [
    { id: 'campus' as const, label: 'Campus INP-HB — livreurs internes' },
    { id: 'national' as const, label: 'Hors campus — livreurs externes' },
  ];
  protected readonly vehicles = VEHICLES;
  protected readonly destination = destination;
  protected readonly waiting = waiting;

  protected tab = signal<Tab>('live');
  protected loading = signal(false);
  protected busy = signal(false);
  protected error = signal<ApiError | null>(null);
  protected board = signal<DeliveryBoard | null>(null);
  protected couriers = signal<CourierRow[] | null>(null);
  protected zones = signal<AdminDeliveryZone[] | null>(null);
  protected settings = signal<DeliverySettings | null>(null);
  protected editing = signal<
    (CourierInput & { id?: number; email: string; kind: CourierKind }) | null
  >(null);
  protected formError = signal<ApiError | null>(null);
  protected password = signal<{ name: string; value: string } | null>(null);
  protected history = signal<{ courier: CourierRow; rows: DeliveryCard[] } | null>(null);
  protected canManage = computed(() => this.auth.can('delivery.manage'));

  constructor() {
    this.refresh();
    this.loadZones();
    const timer = setInterval(() => {
      if (this.tab() === 'live' && document.visibilityState === 'visible') this.refresh(true);
    }, REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected selectTab(t: Tab): void {
    this.tab.set(t);
    if (t === 'live') this.refresh();
    if (t === 'couriers') this.loadCouriers();
    if (t === 'zones') {
      this.loadZones();
      this.api.deliverySettings().subscribe((s) => this.settings.set(s));
    }
  }

  protected refresh(silent = false): void {
    if (!silent) this.loading.set(true);
    this.api.deliveryBoard().subscribe({
      next: (b) => {
        this.board.set(b);
        this.settings.set(b.settings);
        this.couriers.set(b.couriers);
        this.loading.set(false);
        this.error.set(null);
      },
      error: (e: ApiError) => {
        this.loading.set(false);
        if (!silent) this.error.set(e);
      },
    });
  }

  protected loadCouriers(): void {
    this.loading.set(true);
    this.api.couriers().subscribe({
      next: (rows) => {
        this.couriers.set(rows);
        this.loading.set(false);
      },
      error: (e: ApiError) => {
        this.error.set(e);
        this.loading.set(false);
      },
    });
  }

  protected loadZones(): void {
    this.api.deliveryZones().subscribe({
      next: (z) => this.zones.set(z),
      error: (e: ApiError) => this.error.set(e),
    });
  }

  // ---- Tableau de bord ------------------------------------------------------

  protected couriersFor(c: DeliveryCard): CourierRow[] {
    const kind = c.zone?.kind === 'campus' ? 'internal' : 'external';
    return (this.board()?.couriers ?? []).filter(
      (r) =>
        r.can_work &&
        r.kind === kind &&
        (!r.zones.length || r.zones.some((z) => z.id === c.zone?.id)),
    );
  }

  protected stateLabel(r: CourierRow): string {
    if (!r.is_active) return 'Désactivé';
    if (r.period_state === 'upcoming') return 'Mission à venir';
    if (r.period_state === 'expired') return 'Mission terminée';
    return 'Compte suspendu';
  }

  protected assign(c: DeliveryCard, courierId: number, force = false): void {
    this.busy.set(true);
    this.api.assignDelivery(c.order_id, { courier_id: courierId, force }).subscribe({
      next: (card) => {
        this.busy.set(false);
        this.toast.show(`${card.public_reference} confiée à ${card.courier?.full_name}.`);
        this.refresh(true);
      },
      error: async (e: ApiError) => {
        this.busy.set(false);
        if (e.code === 'courier_unavailable' && !force && e.message.includes('maximum')) {
          const ok = await this.confirm.ask(
            'Livreur déjà chargé',
            `${e.message} Confier quand même ?`,
          );
          if (ok) this.assign(c, courierId, true);
          return;
        }
        this.toast.show(e.message, 'error');
        this.refresh(true);
      },
    });
  }

  protected assignFromSelect(c: DeliveryCard, event: Event): void {
    const select = event.target as HTMLSelectElement;
    const id = Number(select.value);
    select.value = '';
    if (id) this.assign(c, id);
  }

  protected async reassignFromSelect(c: DeliveryCard, event: Event): Promise<void> {
    const select = event.target as HTMLSelectElement;
    const id = Number(select.value);
    select.value = '';
    if (!id) return;
    const target = this.board()?.couriers.find((r) => r.id === id);
    const ok = await this.confirm.ask(
      'Réaffecter la livraison ?',
      `${c.public_reference} passera de ${c.courier?.full_name} à ${target?.full_name}.` +
        (c.assignment?.picked_up_at ? ' Le colis devra lui être remis en main propre.' : ''),
      'Réaffecter',
    );
    if (!ok) return;
    this.busy.set(true);
    this.api
      .assignDelivery(c.order_id, { courier_id: id, reason: 'Réaffectation par la Boutique' })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.toast.show('Livraison réaffectée.');
          this.refresh(true);
        },
        error: (e: ApiError) => {
          this.busy.set(false);
          this.toast.show(e.message, 'error');
        },
      });
  }

  protected async release(c: DeliveryCard): Promise<void> {
    const ok = await this.confirm.ask(
      'Remettre en file d’attente ?',
      `${c.public_reference} ne sera plus confiée à ${c.courier?.full_name}.`,
      'Remettre en file',
    );
    if (!ok) return;
    this.api.releaseDelivery(c.order_id, 'Retirée par la Boutique').subscribe({
      next: () => {
        this.toast.show('Commande remise dans la file.');
        this.refresh(true);
      },
      error: (e: ApiError) => this.toast.show(e.message, 'error'),
    });
  }

  protected dispatchAll(): void {
    this.busy.set(true);
    this.api.dispatchDeliveries().subscribe({
      next: (r) => {
        this.busy.set(false);
        const waitingText = r.waiting.length
          ? ` ${r.waiting.length} en attente (aucun livreur disponible).`
          : '';
        this.toast.show(`${r.assigned.length} commande(s) confiée(s).${waitingText}`);
        this.refresh(true);
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        this.toast.show(e.message, 'error');
      },
    });
  }

  /** 0 à 7 jours, plus la valeur actuelle si elle a été réglée ailleurs. */
  protected holdChoices(current = 1): number[] {
    return [...new Set([0, 1, 2, 3, 5, 7, current])].sort((a, b) => a - b);
  }

  protected saveSettings(patch: Partial<DeliverySettings>): void {
    this.api.updateDeliverySettings(patch).subscribe({
      next: (s) => {
        this.settings.set(s);
        const b = this.board();
        if (b) this.board.set({ ...b, settings: s });
        this.toast.show('Réglage enregistré.');
        this.refresh(true);
      },
      error: (e: ApiError) => {
        this.toast.show(e.message, 'error');
        this.api.deliverySettings().subscribe((s) => this.settings.set(s));
      },
    });
  }

  // ---- Livreurs -------------------------------------------------------------

  protected profileTypes(kind: CourierKind) {
    return PROFILE_TYPES[kind];
  }

  protected zonesFor(kind: CourierKind): AdminDeliveryZone[] {
    const zoneKind = kind === 'internal' ? 'campus' : 'national';
    return (this.zones() ?? []).filter((z) => z.kind === zoneKind);
  }

  protected zoneNames(r: CourierRow): string {
    return r.zones.map((z) => z.name).join(', ');
  }

  protected toggleZone(f: CourierInput, id: number): void {
    f.zones = f.zones.includes(id) ? f.zones.filter((z) => z !== id) : [...f.zones, id];
  }

  protected startCreate(kind: CourierKind): void {
    this.formError.set(null);
    this.history.set(null);
    this.editing.set(emptyCourier(kind));
  }

  protected startEdit(r: CourierRow): void {
    this.formError.set(null);
    this.editing.set({
      id: r.id,
      email: r.email,
      kind: r.kind,
      first_name: r.first_name,
      last_name: r.last_name,
      phone: r.phone,
      profile_type: r.profile_type,
      company_name: r.company_name,
      student_number: r.student_number,
      vehicle: r.vehicle,
      zones: r.zones.map((z) => z.id),
      max_active_deliveries: r.max_active_deliveries,
      is_active: r.is_active,
      active_from: r.active_from,
      active_until: r.active_until,
      notes: r.notes,
    });
  }

  protected fieldMessages(e: ApiError): string[] {
    return Object.values(e.fieldErrors()).flat();
  }

  protected saveCourier(): void {
    const f = this.editing();
    if (!f) return;
    this.busy.set(true);
    this.formError.set(null);
    const { id, email, kind, ...rest } = f;
    const body = {
      ...rest,
      active_from: rest.active_from || null,
      active_until: rest.active_until || null,
    };
    const request = id
      ? this.api.updateCourier(id, body)
      : this.api.createCourier({ ...body, email, kind });
    request.subscribe({
      next: (r) => {
        this.busy.set(false);
        this.editing.set(null);
        if (r.temporary_password)
          this.password.set({ name: r.full_name, value: r.temporary_password });
        this.toast.show(id ? 'Livreur mis à jour.' : 'Livreur ajouté.');
        this.loadCouriers();
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        this.formError.set(e);
      },
    });
  }

  protected async toggleActive(r: CourierRow): Promise<void> {
    if (r.is_active) {
      const ok = await this.confirm.ask(
        `Désactiver ${r.full_name} ?`,
        'Il ne verra plus la file d’attente et ne pourra plus prendre de commande. Ses courses en cours restent à terminer ou à réaffecter.',
        'Désactiver',
        true,
      );
      if (!ok) return;
    }
    this.api.updateCourier(r.id, { is_active: !r.is_active }).subscribe({
      next: () => {
        this.toast.show(r.is_active ? 'Livreur désactivé.' : 'Livreur activé.');
        this.loadCouriers();
      },
      error: (e: ApiError) => this.toast.show(e.message, 'error'),
    });
  }

  protected async resetPassword(r: CourierRow): Promise<void> {
    const ok = await this.confirm.ask(
      'Nouveau mot de passe temporaire ?',
      `L’ancien mot de passe de ${r.full_name} ne fonctionnera plus.`,
      'Générer',
    );
    if (!ok) return;
    this.api.resetCourierPassword(r.id).subscribe({
      next: (row) =>
        this.password.set({ name: row.full_name, value: row.temporary_password ?? '' }),
      error: (e: ApiError) => this.toast.show(e.message, 'error'),
    });
  }

  protected showHistory(r: CourierRow): void {
    this.editing.set(null);
    this.api.courierAssignments(r.id).subscribe({
      next: (rows) => this.history.set({ courier: r, rows }),
      error: (e: ApiError) => this.toast.show(e.message, 'error'),
    });
  }

  // ---- Zones ----------------------------------------------------------------

  protected zonesOf(kind: 'campus' | 'national'): AdminDeliveryZone[] {
    return (this.zones() ?? []).filter((z) => z.kind === kind);
  }

  protected updateZone(z: AdminDeliveryZone, patch: Partial<AdminDeliveryZone>): void {
    this.api.updateDeliveryZone(z.id, patch).subscribe({
      next: () => {
        this.toast.show('Zone mise à jour.');
        this.loadZones();
      },
      error: (e: ApiError) => {
        this.toast.show(e.message, 'error');
        this.loadZones();
      },
    });
  }

  protected addZone(
    kind: 'campus' | 'national',
    name: HTMLInputElement,
    fee: HTMLInputElement,
  ): void {
    const label = name.value.trim();
    if (!label) return;
    const code = label
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40);
    this.api
      .createDeliveryZone({
        code,
        name: label,
        kind,
        fee_xof: Number(fee.value) || 0,
        min_days: kind === 'campus' ? 0 : 1,
        max_days: kind === 'campus' ? 1 : 3,
        position: this.zonesOf(kind).length,
      })
      .subscribe({
        next: () => {
          name.value = '';
          fee.value = '';
          this.toast.show('Zone ajoutée.');
          this.loadZones();
        },
        error: (e: ApiError) => this.toast.show(e.message, 'error'),
      });
  }

  protected addPlace(z: AdminDeliveryZone, input: HTMLInputElement): void {
    const name = input.value.trim();
    if (!name) return;
    this.api.createCampusPlace({ zone: z.id, name, position: z.places.length }).subscribe({
      next: () => {
        input.value = '';
        this.loadZones();
      },
      error: (e: ApiError) => this.toast.show(e.message, 'error'),
    });
  }

  protected togglePlace(id: number, active: boolean): void {
    this.api.updateCampusPlace(id, { is_active: active }).subscribe({
      next: () => this.loadZones(),
      error: (e: ApiError) => this.toast.show(e.message, 'error'),
    });
  }
}
