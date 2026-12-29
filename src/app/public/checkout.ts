import { Component, computed, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import { ApiError } from '../core/api/api-error';
import {
  AppConfig,
  DeliveryZone,
  OrderConfirmation,
  OrderCreatePayload,
} from '../core/models/api.models';
import { CartStore } from '../core/services/cart.store';
import {
  AFFILIATIONS,
  CustomerAddress,
  CustomerAffiliation,
  CustomerAuthService,
} from '../core/customer/customer-auth';
import { ToastService } from '../shared/ui/toast';
import { environment } from '../../environments/environment';
import { AppConfigService, OrderService } from '../core/services/public-api.service';
import { readString, writeJson, writeString } from '../core/util/storage';
import { uuidv4 } from '../core/util/uuid';
import { XofPipe } from '../shared/ui/format';
import { GeoPoint, LocationPicker } from '../shared/ui/location-picker';
import { PromoCodeBox } from '../shared/ui/promo-code-box';
import {
  PAYMENT_METHODS,
  PaymentMethodInfo,
  formatNational,
  paymentMethod,
  prefixMismatch,
} from '../core/payment/payment.models';

const IDEMPOTENCY_KEY = 'inphb.checkout.idempotency';
export const LAST_ORDER_KEY = 'inphb.last_order';

/** Numéros ivoiriens à 10 chiffres (01, 05, 07, 25, 27…) ou format international. Le serveur normalise. */
const PHONE = /^(\+?225[\s.-]?)?(\d[\s.-]?){10}$|^\+\d[\d\s.-]{7,16}$/;
/** Chambre sur le campus : lettre(s) du bâtiment puis numéro (G72, B-104, H12A). */
const ROOM = /^\s*[A-Za-z]{1,3}\s*-?\s*\d{1,4}\s*[A-Za-z]?\s*$/;

/** Correspondance des erreurs serveur (customer.first_name…) vers les champs du formulaire. */
const FIELD_MAP: Record<string, string> = {
  'customer.first_name': 'first_name',
  'customer.last_name': 'last_name',
  'customer.phone': 'phone',
  'customer.email': 'email',
  'customer.affiliation': 'affiliation',
  'delivery.zone_id': 'zone_id',
  'delivery.room_code': 'room_code',
  'delivery.campus_place_id': 'campus_place_id',
  'delivery.city': 'city',
  'delivery.landmark': 'landmark',
  'delivery.latitude': 'position',
  'delivery.longitude': 'position',
  'delivery.address_line': 'address_line',
  fulfillment_method: 'zone_id',
  pickup_point_id: 'pickup_point_id',
  customer_note: 'customer_note',
  accept_terms: 'accept_terms',
  payment_method: 'payment_method',
};

@Component({
  selector: 'app-checkout',
  imports: [ReactiveFormsModule, RouterLink, XofPipe, PromoCodeBox, LocationPicker],
  template: `
    <div class="container page">
      <h1 class="title">Valider ma commande</h1>

      @if (cart.isEmpty() && !submitting()) {
        <div class="notice">
          <p>Votre panier est vide : il n’y a rien à commander.</p>
          <a routerLink="/boutique" class="btn btn-primary btn-sm">Découvrir la boutique</a>
        </div>
      } @else {
        @if (config()?.maintenance_mode) {
          <div class="notice notice-warn" role="alert">
            Les commandes sont temporairement suspendues. Réessayez plus tard.
          </div>
        }
        @if (accountsEnabled()) {
          @if (customer.customer(); as c) {
            <p class="notice notice-success account-note">
              Connecté en tant que <b>{{ c.first_name }} {{ c.last_name }}</b> : cette commande sera
              ajoutée à <a routerLink="/commandes">vos commandes</a>.
            </p>
          } @else {
            <p class="notice account-note">
              Vous avez un compte ?
              <a routerLink="/connexion" [queryParams]="{ next: '/commande' }">Connectez-vous</a>
              pour retrouver vos coordonnées et suivre cette commande depuis votre espace. Vous
              pouvez aussi commander sans compte.
            </p>
          }
        }
        <form class="layout" [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <div class="steps">
            <section class="panel" aria-labelledby="s1">
              <h2 id="s1" class="h"><span class="n" aria-hidden="true">1</span> Vos coordonnées</h2>
              <p class="small muted">
                Elles servent uniquement à préparer et à vous remettre la commande.
              </p>
              <div class="form-grid">
                <div class="field">
                  <label for="fn">Prénom</label>
                  <input
                    id="fn"
                    class="input"
                    formControlName="first_name"
                    autocomplete="given-name"
                    [attr.aria-invalid]="invalid('first_name')"
                    aria-describedby="fn-e"
                  />
                  @if (invalid('first_name')) {
                    <p id="fn-e" class="error">
                      {{ err('first_name') || 'Indiquez votre prénom (2 caractères minimum).' }}
                    </p>
                  }
                </div>
                <div class="field">
                  <label for="ln">Nom</label>
                  <input
                    id="ln"
                    class="input"
                    formControlName="last_name"
                    autocomplete="family-name"
                    [attr.aria-invalid]="invalid('last_name')"
                    aria-describedby="ln-e"
                  />
                  @if (invalid('last_name')) {
                    <p id="ln-e" class="error">
                      {{ err('last_name') || 'Indiquez votre nom (2 caractères minimum).' }}
                    </p>
                  }
                </div>
                <div class="field">
                  <label for="ph">Téléphone</label>
                  <input
                    id="ph"
                    class="input"
                    type="tel"
                    formControlName="phone"
                    autocomplete="tel"
                    inputmode="tel"
                    placeholder="07 00 00 00 00"
                    [attr.aria-invalid]="invalid('phone')"
                    aria-describedby="ph-h ph-e"
                  />
                  <span id="ph-h" class="hint"
                    >Obligatoire : le livreur vous appelle à ce numéro, et il sert à suivre la
                    commande.</span
                  >
                  @if (invalid('phone')) {
                    <p id="ph-e" class="error">
                      {{
                        err('phone') ||
                          (!form.value.phone?.trim()
                            ? 'Numéro obligatoire : la Boutique ou le livreur doit pouvoir vous joindre.'
                            : null) ||
                          'Saisissez un numéro valide (ex. 07 00 00 00 00, ou +33 6 12 34 56 78 hors Côte d’Ivoire).'
                      }}
                    </p>
                  }
                </div>
                <div class="field">
                  <label for="em">E-mail <span class="optional">(facultatif)</span></label>
                  <input
                    id="em"
                    class="input"
                    type="email"
                    formControlName="email"
                    autocomplete="email"
                    [attr.aria-invalid]="invalid('email')"
                    aria-describedby="em-e"
                  />
                  @if (invalid('email')) {
                    <p id="em-e" class="error">{{ err('email') || 'Adresse e-mail invalide.' }}</p>
                  }
                </div>
              </div>
              <fieldset class="affiliations">
                <legend>Vous êtes <span class="optional">(utile pour la livraison)</span></legend>
                @for (a of affiliations; track a.id) {
                  <label class="aff" [class.on]="form.value.affiliation === a.id">
                    <input type="radio" formControlName="affiliation" [value]="a.id" />
                    <span>
                      <strong>{{ a.label }}</strong>
                      <span class="small muted d">{{ a.hint }}</span>
                    </span>
                  </label>
                }
              </fieldset>
              @if (invalid('affiliation')) {
                <p class="error">
                  {{ err('affiliation') || 'Indiquez votre lien avec l’INP-HB.' }}
                </p>
              }
            </section>

            <section class="panel" aria-labelledby="s2">
              <h2 id="s2" class="h">
                <span class="n" aria-hidden="true">2</span> Mode de réception
              </h2>
              <div class="modes" role="radiogroup" aria-label="Mode de réception">
                <label class="mode" [class.on]="!isDelivery()">
                  <input type="radio" formControlName="fulfillment" value="click_and_collect" />
                  <span class="mode-ico" aria-hidden="true">🏬</span>
                  <span>
                    <strong>Retrait en boutique</strong>
                    <span class="small muted d">Gratuit — présentez votre code de retrait</span>
                  </span>
                </label>
                @if (deliveryOpen()) {
                  <label class="mode" [class.on]="isDelivery()">
                    <input type="radio" formControlName="fulfillment" value="delivery" />
                    <span class="mode-ico" aria-hidden="true">🚚</span>
                    <span>
                      <strong>Livraison</strong>
                      <span class="small muted d">{{ deliveryHint() }}</span>
                    </span>
                  </label>
                } @else {
                  <div
                    class="mode off"
                    role="radio"
                    aria-checked="false"
                    aria-disabled="true"
                    aria-describedby="dl-soon"
                    title="La livraison sera bientôt disponible"
                  >
                    <span class="mode-ico" aria-hidden="true">🚚</span>
                    <span>
                      <strong>Livraison</strong>
                      <span id="dl-soon" class="small muted d"
                        >Sur le campus (jusqu’en chambre), puis toute la Côte d’Ivoire</span
                      >
                    </span>
                    <span class="soon">Bientôt disponible</span>
                  </div>
                }
              </div>
              @if (isDelivery()) {
                <h3 class="sub">Où livrer ?</h3>
                @if (savedAddresses().length) {
                  <div class="saved" role="group" aria-label="Mes adresses enregistrées">
                    <span class="small muted">Mes adresses :</span>
                    @for (a of savedAddresses(); track a.id) {
                      <button
                        type="button"
                        class="chip"
                        [class.on]="usedAddress() === a.id"
                        [attr.aria-pressed]="usedAddress() === a.id"
                        [title]="a.summary"
                        (click)="useAddress(a)"
                      >
                        {{ a.kind === 'campus' ? '🎓' : '🏠' }} {{ a.label }}
                      </button>
                    }
                    <a routerLink="/compte" [queryParams]="{ onglet: 'adresses' }" class="small"
                      >Gérer</a
                    >
                  </div>
                }
                <fieldset class="pickups">
                  <legend class="sr-only">Choisissez la zone de livraison</legend>
                  @for (z of zones(); track z.id) {
                    <label
                      class="pickup"
                      [class.on]="form.value.zone_id === z.id"
                      [class.locked]="!zoneAllowed(z)"
                    >
                      <input
                        type="radio"
                        formControlName="zone_id"
                        [value]="z.id"
                        [attr.disabled]="zoneAllowed(z) ? null : true"
                      />
                      <span class="grow">
                        <strong>{{ z.name }}</strong>
                        @if (z.description) {
                          <span class="small muted d">{{ z.description }}</span>
                        }
                        <span class="small muted d">
                          {{ delay(z) }}
                          @if (!zoneAllowed(z)) {
                            — réservé aux étudiants et au personnel INP-HB
                          }
                        </span>
                      </span>
                      <span class="num fee">{{ z.fee_xof | xof }}</span>
                    </label>
                  } @empty {
                    <p class="notice notice-warn">Aucune zone n’est desservie pour le moment.</p>
                  }
                </fieldset>
                @if (invalid('zone_id')) {
                  <p class="error">{{ err('zone_id') || 'Choisissez une zone de livraison.' }}</p>
                }
                @if (selectedZone(); as z) {
                  @if (z.kind === 'campus') {
                    <div class="spots" role="radiogroup" aria-label="Lieu de remise sur le campus">
                      <label class="chip" [class.on]="form.value.spot === 'room'">
                        <input type="radio" formControlName="spot" value="room" /> En chambre
                      </label>
                      @if (z.places?.length) {
                        <label class="chip" [class.on]="form.value.spot === 'place'">
                          <input type="radio" formControlName="spot" value="place" /> À un lieu du
                          campus
                        </label>
                      }
                    </div>
                    @if (form.value.spot === 'room') {
                      <div class="field">
                        <label for="room">Numéro de chambre</label>
                        <input
                          id="room"
                          class="input room"
                          formControlName="room_code"
                          placeholder="G72"
                          autocomplete="off"
                          [attr.aria-invalid]="invalid('room_code')"
                          aria-describedby="room-h room-e"
                        />
                        <span id="room-h" class="hint"
                          >Bâtiment puis numéro, ex. G72 ou B-104. Le livreur vient jusqu’à votre
                          porte.</span
                        >
                        @if (invalid('room_code')) {
                          <p id="room-e" class="error">
                            {{ err('room_code') || 'Numéro de chambre attendu, ex. G72.' }}
                          </p>
                        }
                      </div>
                    } @else {
                      <div class="field">
                        <label for="place">Lieu de remise</label>
                        <select
                          id="place"
                          class="input"
                          formControlName="campus_place_id"
                          [attr.aria-invalid]="invalid('campus_place_id')"
                        >
                          <option [ngValue]="null" disabled>Choisissez un lieu…</option>
                          @for (p of z.places ?? []; track p.id) {
                            <option [ngValue]="p.id">{{ p.name }}</option>
                          }
                        </select>
                        @if (invalid('campus_place_id')) {
                          <p class="error">
                            {{ err('campus_place_id') || 'Choisissez un lieu de remise.' }}
                          </p>
                        }
                      </div>
                    }
                  } @else {
                    <div class="form-grid">
                      <div class="field">
                        <label for="city">Ville</label>
                        <input
                          id="city"
                          class="input"
                          formControlName="city"
                          autocomplete="address-level2"
                          [attr.aria-invalid]="invalid('city')"
                        />
                        @if (invalid('city')) {
                          <p class="error">{{ err('city') || 'Indiquez la ville.' }}</p>
                        }
                      </div>
                      <div class="field">
                        <label for="district"
                          >Commune / quartier <span class="optional">(facultatif)</span></label
                        >
                        <input id="district" class="input" formControlName="district" />
                      </div>
                    </div>
                    <app-location-picker
                      [point]="position()"
                      (pointChange)="setPosition($event)"
                      [serverError]="err('position')"
                    />
                    <div class="field">
                      <label for="landmark"
                        >Point de repère
                        @if (position()) {
                          <span class="optional">(facultatif)</span>
                        }
                      </label>
                      <input
                        id="landmark"
                        class="input"
                        formControlName="landmark"
                        placeholder="Ex. derrière la pharmacie du Lac"
                        [attr.aria-invalid]="invalid('landmark')"
                      />
                      @if (invalid('landmark')) {
                        <p class="error">
                          {{
                            err('landmark') ||
                              'Partagez votre position ou indiquez un point de repère pour le livreur.'
                          }}
                        </p>
                      }
                    </div>
                    <div class="field">
                      <label for="addr">Adresse <span class="optional">(facultatif)</span></label>
                      <input id="addr" class="input" formControlName="address_line" />
                    </div>
                  }
                  <div class="field">
                    <label for="instr"
                      >Instructions au livreur <span class="optional">(facultatif)</span></label
                    >
                    <input
                      id="instr"
                      class="input"
                      formControlName="instructions"
                      maxlength="500"
                      placeholder="Ex. appeler en arrivant au bâtiment"
                    />
                  </div>
                  <p class="notice small">
                    À la livraison, donnez au livreur votre <strong>code de retrait</strong> : il
                    confirme la remise du colis.
                  </p>
                }
              } @else {
                <h3 class="sub">Point de retrait</h3>
                @if (configError()) {
                  <div class="notice notice-error" role="alert">
                    <p>{{ configError()!.message }}</p>
                    <button type="button" class="btn btn-secondary btn-sm" (click)="loadConfig()">
                      Réessayer
                    </button>
                  </div>
                } @else if (!config()) {
                  <p class="row muted small">
                    <span class="spinner" aria-hidden="true"></span> Chargement des points de
                    retrait…
                  </p>
                } @else {
                  <fieldset class="pickups">
                    <legend class="sr-only">Choisissez un point de retrait</legend>
                    @for (p of config()!.pickup_points; track p.id) {
                      <label class="pickup" [class.on]="form.value.pickup_point_id === p.id">
                        <input type="radio" formControlName="pickup_point_id" [value]="p.id" />
                        <span>
                          <strong>{{ p.name }}</strong>
                          @if (p.address) {
                            <span class="small muted d">{{ p.address }}</span>
                          }
                          @if (p.opening_hours) {
                            <span class="small muted d">{{ p.opening_hours }}</span>
                          }
                        </span>
                      </label>
                    } @empty {
                      <p class="notice notice-warn">
                        Aucun point de retrait n’est ouvert actuellement. La commande ne peut pas
                        être passée.
                      </p>
                    }
                  </fieldset>
                  @if (invalid('pickup_point_id')) {
                    <p class="error">
                      {{ err('pickup_point_id') || 'Choisissez un point de retrait.' }}
                    </p>
                  }
                }
              }
              <div class="field note">
                <label for="note"
                  >Message pour la Boutique <span class="optional">(facultatif)</span></label
                >
                <textarea
                  id="note"
                  class="textarea"
                  formControlName="customer_note"
                  maxlength="500"
                  rows="3"
                ></textarea>
                <span class="hint">{{ form.value.customer_note?.length ?? 0 }} / 500</span>
              </div>
            </section>

            <section class="panel" aria-labelledby="s3">
              <h2 id="s3" class="h"><span class="n" aria-hidden="true">3</span> Paiement</h2>
              <p class="small muted">Choisissez comment vous souhaitez régler cette commande.</p>
              @if (isNational()) {
                <p class="notice small pickup-pay">
                  Le paiement à la livraison est réservé à l’INP-HB (campus et retrait en boutique)
                  : pour cette zone, choisissez un paiement Mobile Money.
                </p>
              }
              <fieldset class="methods" aria-describedby="pm-e">
                <legend class="sr-only">Moyen de paiement</legend>
                @for (m of methods(); track m.id) {
                  <label class="method" [class.on]="form.value.payment_method === m.id">
                    <input type="radio" formControlName="payment_method" [value]="m.id" />
                    <span
                      class="logo"
                      [style.background]="m.bg"
                      [style.color]="m.fg"
                      aria-hidden="true"
                      >{{ m.initials }}</span
                    >
                    <span class="m-text">
                      <strong>{{
                        m.kind !== 'mobile_money' && isDelivery()
                          ? 'Paiement à la livraison'
                          : m.label
                      }}</strong>
                      <span class="small muted">{{
                        m.kind === 'mobile_money'
                          ? 'Mobile Money'
                          : isDelivery()
                            ? 'Espèces ou Mobile Money au livreur'
                            : 'Espèces ou Mobile Money au comptoir'
                      }}</span>
                    </span>
                  </label>
                }
              </fieldset>
              @if (invalid('payment_method')) {
                <p id="pm-e" class="error">
                  {{ err('payment_method') || 'Choisissez un moyen de paiement.' }}
                </p>
              }

              @if (selectedMethod(); as m) {
                @if (m.kind === 'mobile_money') {
                  <div class="field pay-phone">
                    <label for="pp">Numéro {{ m.label }} à débiter</label>
                    <input
                      id="pp"
                      class="input num"
                      type="tel"
                      inputmode="tel"
                      formControlName="payment_phone"
                      autocomplete="tel"
                      placeholder="07 00 00 00 00"
                      [attr.aria-invalid]="invalid('payment_phone')"
                      aria-describedby="pp-h pp-e"
                    />
                    <span id="pp-h" class="hint">
                      Vous validerez la demande {{ m.validation }}.
                      @if (m.prefixes.length) {
                        Numéros {{ m.label }} : {{ m.prefixes.join(', ') }}…
                      }
                    </span>
                    @if (invalid('payment_phone')) {
                      <p id="pp-e" class="error">Saisissez le numéro du compte {{ m.label }}.</p>
                    } @else if (phoneWarning()) {
                      <p class="warn small" role="status">
                        Ce numéro ne semble pas être un numéro {{ m.label }} : vérifiez-le.
                      </p>
                    }
                  </div>
                } @else {
                  <p class="notice small pickup-pay">
                    Vous réglerez
                    <strong>{{ (cart.validation()?.total_xof ?? 0) + deliveryFee() | xof }}</strong>
                    @if (isDelivery()) {
                      au livreur, à la remise du colis, en espèces ou par Mobile Money.
                    } @else {
                      à la Boutique au moment du retrait, en espèces ou par Mobile Money.
                    }
                    @if (holdDelay(); as d) {
                      <br />
                      @if (isDelivery()) {
                        Si vous êtes absent au passage du livreur, vous avez
                        <strong>{{ d }}</strong> pour récupérer votre colis.
                      } @else {
                        Vous avez <strong>{{ d }}</strong> pour la récupérer dès qu’elle est prête.
                      }
                      Passé ce délai, la commande est annulée et les articles remis en vente.
                    }
                  </p>
                }
              }

              @if (!onlinePayment()) {
                <div class="notice notice-info preview">
                  <strong>Aperçu du paiement Mobile Money</strong>
                  <p>
                    Le paiement en ligne n’est pas encore activé : aucun montant ne sera débité.
                    Votre choix est enregistré avec la commande et vous verrez les étapes du
                    paiement, sans transaction réelle.
                    {{
                      isNational()
                        ? 'Le règlement se fait selon les modalités indiquées par la Boutique.'
                        : isDelivery()
                          ? 'Le règlement se fait à la livraison.'
                          : 'Le règlement se fait au retrait.'
                    }}
                  </p>
                </div>
              }
              @if (requiresTerms()) {
                <label class="check terms">
                  <input
                    type="checkbox"
                    formControlName="accept_terms"
                    [attr.aria-invalid]="invalid('accept_terms')"
                  />
                  <span
                    >J’accepte les
                    <a routerLink="/informations/cgv" target="_blank"
                      >conditions générales de vente</a
                    >.</span
                  >
                </label>
                @if (invalid('accept_terms')) {
                  <p class="error">
                    {{
                      err('accept_terms') ||
                        'Vous devez accepter les conditions générales de vente.'
                    }}
                  </p>
                }
              }
            </section>
          </div>

          <aside class="summary panel" aria-labelledby="sum">
            <h2 id="sum" class="h">Votre commande</h2>
            <ul class="items">
              @for (row of cart.validatedLines() ?? []; track row.line.key) {
                <li>
                  <span
                    ><strong>{{ row.line.quantity }} ×</strong> {{ row.line.product_name }}
                    <span class="muted small">— {{ row.line.variant_label }}</span></span
                  >
                  <span class="num">{{ row.server?.line_total_xof | xof }}</span>
                </li>
              }
            </ul>
            @if (cart.validation(); as v) {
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
                @if (isDelivery() && selectedZone(); as z) {
                  <div>
                    <dt>Livraison ({{ z.name }})</dt>
                    <dd class="num">{{ z.fee_xof | xof }}</dd>
                  </div>
                }
                <div class="grand">
                  <dt>{{ totalLabel() }}</dt>
                  <dd class="num">{{ v.total_xof + deliveryFee() | xof }}</dd>
                </div>
              </dl>
              <app-promo-code-box [readonly]="true" returnTo="/commande" />
              @if (!v.is_valid) {
                <div class="notice notice-warn" role="alert">
                  Certains articles ne sont plus disponibles dans la quantité demandée.
                  <a routerLink="/panier">Modifier le panier</a>
                </div>
              }
            } @else if (cart.validationError(); as e) {
              <div class="notice notice-error" role="alert">
                <p>{{ e.message }}</p>
                <button type="button" class="btn btn-secondary btn-sm" (click)="cart.revalidate()">
                  Réessayer
                </button>
              </div>
            } @else {
              <p class="row muted small">
                <span class="spinner" aria-hidden="true"></span> Vérification du panier…
              </p>
            }

            @if (submitError(); as e) {
              <div class="notice notice-error" role="alert" tabindex="-1" id="submit-error">
                <strong>La commande n’a pas été enregistrée.</strong>
                <p>{{ e.message }}</p>
                @if (e.isNetwork) {
                  <p>
                    Vous pouvez réessayer sans risque : une même commande ne sera pas créée deux
                    fois.
                  </p>
                }
                @if (stockProblem()) {
                  <a routerLink="/panier">Modifier le panier</a>
                }
              </div>
            }

            <button type="submit" class="btn btn-primary btn-block" [disabled]="!canSubmit()">
              @if (submitting()) {
                <span class="spinner" aria-hidden="true"></span> Envoi de la commande…
              } @else if (selectedMethod()?.kind === 'mobile_money') {
                Commander et payer avec {{ selectedMethod()!.label }}
              } @else {
                Confirmer la commande
              }
            </button>
            <a routerLink="/panier" class="btn btn-ghost btn-block">Retour au panier</a>
          </aside>
        </form>
      }
    </div>
  `,
  styles: `
    .title {
      font-size: var(--fs-2xl);
    }
    .account-note {
      margin-bottom: 1.25rem;
    }
    .discount dd {
      color: var(--green-strong);
    }
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 360px;
      gap: 2rem;
      align-items: start;
    }
    .steps {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 1.25rem;
    }
    .h {
      display: flex;
      align-items: center;
      gap: 0.625rem;
      font-size: var(--fs-xl);
      margin-bottom: 0.5rem;
    }
    .n {
      display: inline-grid;
      place-items: center;
      width: 1.75rem;
      height: 1.75rem;
      border-radius: 50%;
      background: var(--green);
      color: var(--white);
      font-size: var(--fs-sm);
    }
    .pickups {
      border: 0;
      padding: 0;
      margin: 0 0 1rem;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 0.5rem;
    }
    .pickup {
      display: flex;
      gap: 0.75rem;
      align-items: flex-start;
      padding: 0.875rem 1rem;
      border: 1.5px solid var(--line-strong);
      border-radius: var(--r-md);
      cursor: pointer;
    }
    .pickup.on {
      border-color: var(--green);
      background: var(--green-soft);
    }
    .pickup input {
      margin-top: 0.25rem;
      accent-color: var(--green);
      width: 1.125rem;
      height: 1.125rem;
    }
    .d {
      display: block;
    }
    .note {
      margin-top: 0.5rem;
    }
    .terms {
      margin-top: 1rem;
    }
    .panel > .field,
    .panel > .form-grid,
    app-location-picker {
      display: grid;
      margin-top: 1rem;
    }
    .modes {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr));
      gap: 0.5rem;
      margin: 0.75rem 0 1rem;
    }
    .mode {
      position: relative;
      display: flex;
      gap: 0.75rem;
      align-items: flex-start;
      padding: 0.875rem 1rem;
      border: 1.5px solid var(--line-strong);
      border-radius: var(--r-md);
    }
    .mode.on {
      border-color: var(--green);
      background: var(--green-soft);
      box-shadow: 0 0 0 1px var(--green);
    }
    .mode.off {
      background: var(--surface);
      color: var(--muted);
      border-style: dashed;
      cursor: not-allowed;
      opacity: 0.75;
    }
    .mode-ico {
      font-size: 1.375rem;
      line-height: 1;
    }
    .mode.off .mode-ico {
      filter: grayscale(1);
    }
    label.mode {
      cursor: pointer;
    }
    .mode input,
    .aff input,
    .chip input {
      position: absolute;
      opacity: 0;
      pointer-events: none;
    }
    .mode:has(input:focus-visible),
    .aff:has(input:focus-visible),
    .chip:has(input:focus-visible) {
      outline: 2px solid var(--green);
      outline-offset: 2px;
    }
    .affiliations {
      border: 0;
      padding: 0;
      margin: 1rem 0 0;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
      gap: 0.5rem;
    }
    .affiliations legend {
      font-weight: 600;
      margin-bottom: 0.5rem;
    }
    .aff {
      position: relative;
      padding: 0.625rem 0.875rem;
      border: 1.5px solid var(--line-strong);
      border-radius: var(--r-md);
      cursor: pointer;
    }
    .aff.on {
      border-color: var(--green);
      background: var(--green-soft);
    }
    .pickup.locked {
      opacity: 0.55;
      cursor: not-allowed;
    }
    .grow {
      flex: 1;
    }
    .fee {
      font-weight: 700;
      white-space: nowrap;
    }
    .saved {
      display: flex;
      gap: 0.375rem;
      align-items: center;
      flex-wrap: wrap;
      margin-bottom: 0.75rem;
    }
    .saved .chip {
      cursor: pointer;
      font: inherit;
      font-size: var(--fs-sm);
      background: var(--white);
      color: var(--ink);
    }
    .saved .chip.on {
      border-color: var(--green);
      background: var(--green-soft);
      color: var(--green);
      font-weight: 700;
    }
    .spots {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin: 0 0 0.75rem;
    }
    .chip {
      position: relative;
      padding: 0.375rem 0.875rem;
      border: 1.5px solid var(--line-strong);
      border-radius: 999px;
      cursor: pointer;
      font-weight: 600;
    }
    .chip.on {
      border-color: var(--green);
      background: var(--green-soft);
    }
    .room {
      max-width: 10rem;
      text-transform: uppercase;
      font-weight: 700;
      letter-spacing: 0.05em;
    }
    .soon {
      position: absolute;
      top: 0.5rem;
      right: 0.5rem;
      font-size: var(--fs-xs);
      font-weight: 700;
      padding: 0.125rem 0.5rem;
      border-radius: 999px;
      background: var(--line);
      color: var(--ink);
    }
    .sub {
      font-size: var(--fs-md);
      margin: 0 0 0.5rem;
    }
    .methods {
      border: 0;
      padding: 0;
      margin: 0.75rem 0 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(220px, 100%), 1fr));
      gap: 0.5rem;
    }
    .method {
      display: flex;
      gap: 0.75rem;
      align-items: center;
      padding: 0.75rem 0.875rem;
      border: 1.5px solid var(--line-strong);
      border-radius: var(--r-md);
      cursor: pointer;
      background: var(--white);
    }
    .method.on {
      border-color: var(--green);
      background: var(--green-soft);
      box-shadow: 0 0 0 1px var(--green);
    }
    .method input {
      accent-color: var(--green);
      width: 1.125rem;
      height: 1.125rem;
      flex: none;
    }
    .logo {
      flex: none;
      display: inline-grid;
      place-items: center;
      width: 2.5rem;
      height: 2.5rem;
      border-radius: 0.625rem;
      font-weight: 800;
      font-size: 0.8125rem;
      letter-spacing: -0.02em;
    }
    .m-text {
      display: grid;
      line-height: 1.25;
    }
    .pay-phone {
      margin-top: 1rem;
      max-width: 22rem;
    }
    .pickup-pay {
      margin-top: 1rem;
    }
    .warn {
      color: #b45309;
      font-weight: 600;
      margin: 0.25rem 0 0;
    }
    .preview {
      margin-top: 1rem;
    }
    .error {
      color: var(--danger);
      font-weight: 600;
      font-size: var(--fs-sm);
      margin: 0.25rem 0 0;
    }
    .summary {
      position: sticky;
      top: calc(var(--header-h) + 1rem);
      display: grid;
      gap: 1rem;
    }
    .items {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 0.625rem;
      font-size: var(--fs-sm);
    }
    .items li {
      display: flex;
      justify-content: space-between;
      gap: 1rem;
    }
    .totals {
      margin: 0;
      display: grid;
      gap: 0.5rem;
      border-top: 1px solid var(--line);
      padding-top: 0.75rem;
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
    .grand {
      font-size: var(--fs-lg);
    }
    .grand dd {
      font-weight: 800;
      color: var(--green-strong);
    }
    @media (max-width: 900px) {
      .layout {
        grid-template-columns: minmax(0, 1fr);
      }
      .summary {
        position: static;
      }
    }
  `,
})
export class CheckoutPage {
  protected cart = inject(CartStore);
  private orders = inject(OrderService);
  private configSvc = inject(AppConfigService);
  private router = inject(Router);
  private fb = inject(FormBuilder);
  protected customer = inject(CustomerAuthService);
  private toast = inject(ToastService);
  protected accountsEnabled = computed(() => this.config()?.features.customer_accounts === true);

  protected config = signal<AppConfig | null>(null);
  protected configError = signal<ApiError | null>(null);
  protected submitting = signal(false);
  protected submitError = signal<ApiError | null>(null);
  protected serverErrors = signal<Record<string, string>>({});

  protected form = this.fb.nonNullable.group({
    first_name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
    last_name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
    phone: ['', [Validators.required, Validators.pattern(PHONE)]],
    email: ['', [Validators.email, Validators.maxLength(254)]],
    affiliation: ['' as CustomerAffiliation | ''],
    fulfillment: ['click_and_collect' as 'click_and_collect' | 'delivery'],
    pickup_point_id: [null as number | null, Validators.required],
    zone_id: [null as number | null],
    spot: ['room' as 'room' | 'place'],
    room_code: [''],
    campus_place_id: [null as number | null],
    city: [''],
    district: [''],
    landmark: [''],
    address_line: [''],
    instructions: ['', Validators.maxLength(500)],
    customer_note: ['', Validators.maxLength(500)],
    accept_terms: [false],
    payment_method: [null as string | null, Validators.required],
    /** Numéro Mobile Money : affiché dans l'aperçu du paiement, jamais conservé dans le navigateur. */
    payment_phone: [''],
  });
  protected affiliations = AFFILIATIONS;
  private fulfillmentValue = signal<'click_and_collect' | 'delivery'>('click_and_collect');
  private zoneValue = signal<number | null>(null);
  private affiliationValue = signal<string>('');
  protected isDelivery = computed(() => this.fulfillmentValue() === 'delivery');
  protected zones = computed<DeliveryZone[]>(() => this.config()?.delivery_zones ?? []);
  protected savedAddresses = signal<CustomerAddress[]>([]);
  protected usedAddress = signal<number | null>(null);
  protected deliveryOpen = computed(
    () => this.config()?.features.delivery === true && this.zones().length > 0,
  );
  protected selectedZone = computed(() => this.zones().find((z) => z.id === this.zoneValue()));
  protected isNational = computed(
    () => this.isDelivery() && !!this.selectedZone() && this.selectedZone()!.kind !== 'campus',
  );
  /** Position GPS partagée par le client (livraison hors campus). */
  protected position = signal<GeoPoint | null>(null);
  /** Délai pour récupérer une commande payable au retrait ou à la livraison (vide : sans limite). */
  protected holdDelay = computed(() => {
    const days = this.config()?.limits.pickup_hold_days ?? 0;
    return days === 1 ? '24 heures' : days ? `${days} jours` : '';
  });
  protected deliveryFee = computed(() =>
    this.isDelivery() ? (this.selectedZone()?.fee_xof ?? 0) : 0,
  );
  protected deliveryHint = computed(() => {
    const kinds = new Set(this.zones().map((z) => z.kind ?? 'national'));
    if (kinds.has('campus') && kinds.has('national'))
      return 'Sur le campus jusqu’en chambre, ou en ville';
    return kinds.has('campus') ? 'Sur le campus INP-HB, jusqu’en chambre' : 'À votre adresse';
  });
  protected zoneAllowed(z: DeliveryZone): boolean {
    const allowed = z.restricted_to ?? [];
    return !allowed.length || allowed.includes(this.affiliationValue());
  }
  protected delay(z: DeliveryZone): string {
    if (z.max_days === 0) return 'Livré le jour même';
    if (z.min_days === 0 && z.max_days === 1) return 'Livré aujourd’hui ou demain';
    if (z.min_days === 0 || z.min_days === z.max_days)
      return `Sous ${z.max_days} jour${z.max_days > 1 ? 's' : ''}`;
    return `Sous ${z.min_days} à ${z.max_days} jours`;
  }
  private paymentMethodValue = signal<string | null>(null);
  private paymentPhoneValue = signal('');
  /** Moyens annoncés par le serveur (ordre et libellés), complétés par l'aspect visuel local. */
  protected methods = computed<PaymentMethodInfo[]>(() =>
    // Hors INP-HB : pas de paiement à la livraison (le serveur le refuse aussi).
    this.allMethods().filter((m) => m.kind === 'mobile_money' || !this.isNational()),
  );
  private allMethods = computed<PaymentMethodInfo[]>(() => {
    const server = this.config()?.payment?.methods;
    if (!server?.length) return PAYMENT_METHODS;
    return server
      .map((s) => {
        const local = paymentMethod(s.id);
        return local ? { ...local, label: s.label } : undefined;
      })
      .filter((m): m is PaymentMethodInfo => !!m);
  });
  protected selectedMethod = computed(() =>
    this.methods().find((m) => m.id === this.paymentMethodValue()),
  );
  protected onlinePayment = computed(() => this.config()?.payment?.enabled === true);
  protected phoneWarning = computed(() => {
    const m = this.selectedMethod();
    return !!m && m.kind === 'mobile_money' && prefixMismatch(m, this.paymentPhoneValue());
  });
  protected totalLabel = computed(() =>
    this.selectedMethod()?.kind === 'mobile_money' || this.isNational()
      ? 'Total à payer'
      : this.isDelivery()
        ? 'Total à régler à la livraison'
        : 'Total à régler au retrait',
  );

  private submitted = signal(false);
  protected requiresTerms = computed(() =>
    (this.config()?.legal_pages ?? []).some((p) => p.slug === 'cgv'),
  );
  /** Code refusé à la création (épuisé entre-temps, déjà utilisé…) : on revalide pour l'afficher. */
  protected promoProblem = computed(() => (this.submitError()?.code ?? '').startsWith('promo_'));
  protected stockProblem = computed(() =>
    ['insufficient_stock', 'product_unavailable', 'quantity_limit_exceeded'].includes(
      this.submitError()?.code ?? '',
    ),
  );
  protected canSubmit = computed(() => {
    const v = this.cart.validation();
    return (
      !this.submitting() &&
      !!v &&
      v.is_valid &&
      !!this.config() &&
      !this.config()!.maintenance_mode &&
      (this.isDelivery() ? this.deliveryOpen() : this.config()!.pickup_points.length > 0)
    );
  });

  constructor() {
    this.cart.revalidate();
    this.loadConfig();
    // Client connecté : coordonnées préremplies (le client peut les modifier pour cette commande).
    this.customer.restore().subscribe(() => {
      this.prefillFromAccount();
      if (this.customer.customer())
        this.customer.addresses().subscribe({
          next: (list) => this.savedAddresses.set(list),
          error: () => undefined, // facultatif : la saisie manuelle reste possible
        });
    });
    this.form.valueChanges.subscribe(() => this.serverErrors.set({}));
    this.form.controls.payment_phone.valueChanges.subscribe((v) => this.paymentPhoneValue.set(v));
    const f = this.form.controls;
    f.affiliation.valueChanges.subscribe((a) => {
      this.affiliationValue.set(a);
      const zone = this.selectedZone();
      if (zone && !this.zoneAllowed(zone)) f.zone_id.setValue(null);
    });
    f.fulfillment.valueChanges.subscribe((m) => {
      this.fulfillmentValue.set(m);
      this.applyDeliveryValidators();
      // Première bascule en livraison : l'adresse principale est proposée d'office.
      const main = this.savedAddresses().find((a) => a.is_default);
      if (m === 'delivery' && main && this.usedAddress() === null && !f.zone_id.value)
        this.useAddress(main);
    });
    f.zone_id.valueChanges.subscribe((id) => {
      this.zoneValue.set(id);
      this.applyDeliveryValidators();
    });
    f.spot.valueChanges.subscribe(() => this.applyDeliveryValidators());
    this.form.controls.payment_method.valueChanges.subscribe((id) => {
      this.paymentMethodValue.set(id);
      const phone = this.form.controls.payment_phone;
      if (paymentMethod(id)?.kind === 'mobile_money') {
        phone.setValidators([Validators.required, Validators.pattern(PHONE)]);
        // Proposé par défaut : le téléphone de contact (modifiable).
        if (!phone.value && this.form.controls.phone.valid)
          phone.setValue(this.form.controls.phone.value);
      } else {
        phone.clearValidators();
      }
      phone.updateValueAndValidity({ emitEvent: false });
    });
  }

  loadConfig(): void {
    this.configError.set(null);
    this.configSvc
      .load()
      .pipe(catchError((e: ApiError) => (this.configError.set(e), of(null))))
      .subscribe((c) => {
        if (!c) return;
        this.config.set(c);
        this.cart.setLimit(c.limits.max_qty_per_line);
        // Un seul point ouvert (cas du MVP : Boutique INP-HB Centre) : présélectionné.
        if (c.pickup_points.length === 1 && !this.form.value.pickup_point_id) {
          this.form.controls.pickup_point_id.setValue(c.pickup_points[0].id);
        }
        if (c.legal_pages.some((p) => p.slug === 'cgv'))
          this.form.controls.accept_terms.addValidators(Validators.requiredTrue);
        // Option « compte obligatoire » (environment.requireAccountForCheckout), si le serveur gère les comptes.
        if (c.features.customer_accounts && environment.requireAccountForCheckout) {
          this.customer.restore().subscribe((ok) => {
            if (!ok)
              this.router.navigate(['/connexion'], {
                queryParams: { next: '/commande' },
                replaceUrl: true,
              });
          });
        }
        this.prefillFromAccount();
      });
  }

  protected setPosition(p: GeoPoint | null): void {
    this.position.set(p);
    this.serverErrors.set({});
    this.applyDeliveryValidators();
  }

  /** Champs obligatoires selon le mode : point de retrait, ou zone + chambre / lieu / repère. */
  private applyDeliveryValidators(): void {
    const f = this.form.controls;
    const delivery = f.fulfillment.value === 'delivery';
    const zone = this.selectedZone();
    const campus = delivery && zone?.kind === 'campus';
    const set = (c: AbstractControl, validators: ValidatorFn[]) => {
      c.setValidators(validators);
      c.updateValueAndValidity({ emitEvent: false });
    };
    set(f.pickup_point_id, delivery ? [] : [Validators.required]);
    set(f.zone_id, delivery ? [Validators.required] : []);
    set(f.affiliation, campus ? [Validators.required] : []);
    set(
      f.room_code,
      campus && f.spot.value === 'room' ? [Validators.required, Validators.pattern(ROOM)] : [],
    );
    set(f.campus_place_id, campus && f.spot.value === 'place' ? [Validators.required] : []);
    set(f.city, delivery && zone && !campus ? [Validators.required] : []);
    // Position partagée : le repère devient facultatif.
    set(f.landmark, delivery && zone && !campus && !this.position() ? [Validators.required] : []);
    // Paiement à la livraison choisi avant la zone : à remplacer par un moyen Mobile Money.
    if (this.isNational() && paymentMethod(f.payment_method.value)?.kind === 'on_pickup')
      f.payment_method.setValue(null);
  }

  /** Remplit la livraison avec une adresse enregistrée (le client peut tout modifier ensuite). */
  protected useAddress(a: CustomerAddress): void {
    const f = this.form.controls;
    const wanted = a.kind === 'campus' ? 'campus' : 'national';
    const candidates = this.zones().filter(
      (z) => (z.kind ?? 'national') === wanted && this.zoneAllowed(z),
    );
    const zone =
      candidates.find((z) => z.id === a.zone) ??
      (a.campus_place
        ? candidates.find((z) => z.places?.some((p) => p.id === a.campus_place))
        : undefined) ??
      (candidates.length === 1 ? candidates[0] : undefined);
    f.zone_id.setValue(zone?.id ?? null);
    if (a.kind === 'campus') {
      const place = a.campus_place && zone?.places?.some((p) => p.id === a.campus_place);
      f.spot.setValue(a.room_code || !place ? 'room' : 'place');
      f.room_code.setValue(a.room_code);
      f.campus_place_id.setValue(place ? a.campus_place : null);
    } else {
      f.city.setValue(a.city);
      f.district.setValue(a.district);
      f.address_line.setValue(a.address_line);
      f.landmark.setValue(a.landmark);
      this.position.set(null); // la position partagée pouvait être celle d'un autre lieu
    }
    if (a.instructions) f.instructions.setValue(a.instructions);
    this.usedAddress.set(a.id);
    if (!zone)
      this.toast.show('Adresse reprise : choisissez la zone de livraison correspondante.', 'info');
  }

  /** Ne remplace jamais une saisie déjà faite. */
  private prefillFromAccount(): void {
    const c = this.customer.customer();
    if (!c) return;
    const f = this.form.controls;
    if (!f.first_name.value) f.first_name.setValue(c.first_name);
    if (!f.last_name.value) f.last_name.setValue(c.last_name);
    if (!f.phone.value) f.phone.setValue(c.phone.replace(/^\+225/, ''));
    if (!f.email.value) f.email.setValue(c.email);
    if (!f.affiliation.value && c.affiliation) f.affiliation.setValue(c.affiliation);
    if (!f.room_code.value && c.default_room_code) f.room_code.setValue(c.default_room_code);
    const points = this.config()?.pickup_points ?? [];
    if (
      !f.pickup_point_id.value &&
      c.default_pickup_point &&
      points.some((p) => p.id === c.default_pickup_point)
    ) {
      f.pickup_point_id.setValue(c.default_pickup_point);
    }
  }

  protected invalid(name: keyof typeof this.form.controls): boolean {
    const c = this.form.controls[name];
    return !!this.serverErrors()[name] || (c.invalid && (c.touched || this.submitted()));
  }

  protected err(name: string): string | undefined {
    return this.serverErrors()[name];
  }

  /** Une clé par contenu de panier : un nouvel essai réutilise la même clé, un panier modifié en obtient une nouvelle. */
  private idempotencyKey(): string {
    const signature = this.cart
      .lines()
      .map((l) => `${l.key}x${l.quantity}`)
      .join(',');
    const stored = readString(IDEMPOTENCY_KEY, 'session');
    if (stored?.startsWith(signature + '#')) return stored.slice(signature.length + 1);
    const key = uuidv4();
    writeString(IDEMPOTENCY_KEY, `${signature}#${key}`, 'session');
    return key;
  }

  protected submit(): void {
    this.submitted.set(true);
    this.submitError.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      queueMicrotask(() =>
        (document.querySelector('[aria-invalid="true"]') as HTMLElement | null)?.focus(),
      );
      return;
    }
    if (!this.canSubmit()) return;
    const v = this.form.getRawValue();
    const payload: OrderCreatePayload = {
      customer: {
        first_name: v.first_name.trim(),
        last_name: v.last_name.trim(),
        phone: v.phone.trim(),
        ...(v.email.trim() ? { email: v.email.trim() } : {}),
        ...(v.affiliation ? { affiliation: v.affiliation } : {}),
      },
      fulfillment_method: v.fulfillment,
      ...(v.fulfillment === 'delivery'
        ? { delivery: this.deliveryPayload() }
        : { pickup_point_id: v.pickup_point_id! }),
      // Aucun prix n'est envoyé : le serveur calcule le total depuis la base (R01).
      items: this.cart.lines().map((l) => ({
        variant_id: l.variant_id,
        quantity: l.quantity,
        ...(l.source_qr_code ? { source_qr_code: l.source_qr_code } : {}),
      })),
      customer_note: v.customer_note.trim(),
      payment_method: v.payment_method!,
      // Seul un code accepté par la dernière validation est transmis ; le serveur le revérifie.
      ...(this.cart.appliedPromoCode() ? { promo_code: this.cart.appliedPromoCode()! } : {}),
      ...(this.requiresTerms() ? { accept_terms: v.accept_terms } : {}),
    };

    this.submitting.set(true);
    this.orders.create(payload, this.idempotencyKey()).subscribe({
      next: (order) => this.onCreated(order),
      error: (e: ApiError) => {
        this.submitting.set(false);
        this.submitError.set(e);
        const fields: Record<string, string> = {};
        for (const [k, msgs] of Object.entries(e.fieldErrors())) {
          const target = FIELD_MAP[k];
          if (target) fields[target] = msgs[0];
        }
        this.serverErrors.set(fields);
        if (this.stockProblem() || this.promoProblem()) this.cart.revalidate();
        if (e.code === 'pickup_point_unavailable')
          this.form.controls.pickup_point_id.setValue(null);
        queueMicrotask(() => document.getElementById('submit-error')?.focus());
      },
    });
  }

  private deliveryPayload(): NonNullable<OrderCreatePayload['delivery']> {
    const v = this.form.getRawValue();
    const zone = this.selectedZone()!;
    const instructions = v.instructions.trim();
    const point = this.position();
    if (zone.kind === 'campus') {
      return {
        zone_id: zone.id,
        ...(v.spot === 'room'
          ? { room_code: v.room_code.replace(/\s+/g, '').toUpperCase() }
          : { campus_place_id: v.campus_place_id! }),
        ...(instructions ? { instructions } : {}),
      };
    }
    return {
      zone_id: zone.id,
      city: v.city.trim(),
      district: v.district.trim(),
      landmark: v.landmark.trim(),
      address_line: v.address_line.trim(),
      ...(point ? { latitude: point.latitude, longitude: point.longitude } : {}),
      ...(instructions ? { instructions } : {}),
    };
  }

  private onCreated(order: OrderConfirmation): void {
    // On conserve la confirmation le temps de l'onglet, sans téléphone ni e-mail.
    const {
      public_reference,
      status,
      status_label,
      payment_status,
      payment_status_label,
      payment_message,
      payment_method,
      payment_method_label,
      pickup_point,
      pickup_code,
      pickup_qr_payload,
      items,
      subtotal_xof,
      discount_xof,
      shipping_fee_xof,
      total_xof,
      currency,
      created_at,
      fulfillment_method,
      warnings,
    } = order;
    writeJson(
      LAST_ORDER_KEY,
      {
        public_reference,
        status,
        status_label,
        payment_status,
        payment_status_label,
        payment_message,
        payment_method,
        payment_method_label,
        pickup_point,
        pickup_code,
        pickup_qr_payload,
        items,
        subtotal_xof,
        discount_xof,
        shipping_fee_xof,
        total_xof,
        currency,
        created_at,
        fulfillment_method,
        warnings,
      },
      'session',
    );
    writeString(IDEMPOTENCY_KEY, '', 'session');
    this.cart.clear();
    if (paymentMethod(payment_method)?.kind === 'mobile_money') {
      // Étape de paiement ; le numéro ne passe que par l'état de navigation (ni URL ni stockage).
      this.router.navigate(['/commande/paiement', public_reference], {
        replaceUrl: true,
        state: { paymentPhone: formatNational(this.form.controls.payment_phone.value) },
      });
      return;
    }
    this.router.navigate(['/commande/confirmation', public_reference], { replaceUrl: true });
  }
}
