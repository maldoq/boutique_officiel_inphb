import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import { ApiError } from '../core/api/api-error';
import { AppConfig, OrderConfirmation, OrderCreatePayload } from '../core/models/api.models';
import { CartStore } from '../core/services/cart.store';
import { CustomerAuthService } from '../core/customer/customer-auth';
import { environment } from '../../environments/environment';
import {
  AppConfigService,
  OrderService,
  TrackingService,
} from '../core/services/public-api.service';
import { readString, writeJson, writeString } from '../core/util/storage';
import { uuidv4 } from '../core/util/uuid';
import { XofPipe } from '../shared/ui/format';
import { PromoCodeBox } from '../shared/ui/promo-code-box';

const IDEMPOTENCY_KEY = 'inphb.checkout.idempotency';
export const LAST_ORDER_KEY = 'inphb.last_order';

/** Numéros ivoiriens à 10 chiffres (01, 05, 07, 25, 27…) ou format international. Le serveur normalise. */
const PHONE = /^(\+?225[\s.-]?)?(\d[\s.-]?){10}$|^\+\d[\d\s.-]{7,16}$/;

/** Correspondance des erreurs serveur (customer.first_name…) vers les champs du formulaire. */
const FIELD_MAP: Record<string, string> = {
  'customer.first_name': 'first_name',
  'customer.last_name': 'last_name',
  'customer.phone': 'phone',
  'customer.email': 'email',
  pickup_point_id: 'pickup_point_id',
  customer_note: 'customer_note',
  accept_terms: 'accept_terms',
};

@Component({
  selector: 'app-checkout',
  imports: [ReactiveFormsModule, RouterLink, XofPipe, PromoCodeBox],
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
              Connecté en tant que <strong>{{ c.first_name }} {{ c.last_name }}</strong> : cette
              commande sera ajoutée à <a routerLink="/commandes">vos commandes</a>.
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
                  <span id="ph-h" class="hint">Il vous sera demandé pour suivre la commande.</span>
                  @if (invalid('phone')) {
                    <p id="ph-e" class="error">
                      {{ err('phone') || 'Saisissez un numéro valide (10 chiffres).' }}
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
            </section>

            <section class="panel" aria-labelledby="s2">
              <h2 id="s2" class="h">
                <span class="n" aria-hidden="true">2</span> Point de retrait
              </h2>
              @if (configError()) {
                <div class="notice notice-error" role="alert">
                  <p>{{ configError()!.message }}</p>
                  <button type="button" class="btn btn-secondary btn-sm" (click)="loadConfig()">
                    Réessayer
                  </button>
                </div>
              } @else if (!config()) {
                <p class="row muted small">
                  <span class="spinner" aria-hidden="true"></span> Chargement des points de retrait…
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
                      Aucun point de retrait n’est ouvert actuellement. La commande ne peut pas être
                      passée.
                    </p>
                  }
                </fieldset>
                @if (invalid('pickup_point_id')) {
                  <p class="error">
                    {{ err('pickup_point_id') || 'Choisissez un point de retrait.' }}
                  </p>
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
              <div class="notice notice-info">
                <strong>Paiement en ligne non activé</strong>
                <p>
                  {{
                    config()?.payment?.message ||
                      'Le paiement en ligne n’est pas encore activé. Votre commande sera enregistrée et validée par la Boutique.'
                  }}
                </p>
              </div>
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
                <div class="grand">
                  <dt>Total à régler au retrait</dt>
                  <dd class="num">{{ v.total_xof | xof }}</dd>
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
      grid-template-columns: 1fr 360px;
      gap: 2rem;
      align-items: start;
    }
    .steps {
      display: grid;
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
        grid-template-columns: 1fr;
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
  private tracking = inject(TrackingService);
  private router = inject(Router);
  private fb = inject(FormBuilder);
  protected customer = inject(CustomerAuthService);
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
    pickup_point_id: [null as number | null, Validators.required],
    customer_note: ['', Validators.maxLength(500)],
    accept_terms: [false],
  });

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
      this.config()!.pickup_points.length > 0
    );
  });

  constructor() {
    this.cart.revalidate();
    this.loadConfig();
    // Client connecté : coordonnées préremplies (le client peut les modifier pour cette commande).
    this.customer.restore().subscribe(() => this.prefillFromAccount());
    // Événement checkout_started, attribué par produit et par source QR.
    const seen = new Set<string>();
    for (const l of this.cart.lines()) {
      const k = `${l.product_id}|${l.source_qr_code ?? ''}`;
      if (seen.has(k)) continue;
      seen.add(k);
      this.tracking
        .send({
          event_type: 'checkout_started',
          product_id: l.product_id,
          source_qr_code: l.source_qr_code,
          metadata: { screen: 'checkout' },
        })
        .subscribe();
    }
    this.form.valueChanges.subscribe(() => this.serverErrors.set({}));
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

  /** Ne remplace jamais une saisie déjà faite. */
  private prefillFromAccount(): void {
    const c = this.customer.customer();
    if (!c) return;
    const f = this.form.controls;
    if (!f.first_name.value) f.first_name.setValue(c.first_name);
    if (!f.last_name.value) f.last_name.setValue(c.last_name);
    if (!f.phone.value) f.phone.setValue(c.phone.replace(/^\+225/, ''));
    if (!f.email.value) f.email.setValue(c.email);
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
      },
      fulfillment_method: 'click_and_collect',
      pickup_point_id: v.pickup_point_id!,
      // Aucun prix n'est envoyé : le serveur calcule le total depuis la base (R01).
      items: this.cart.lines().map((l) => ({
        variant_id: l.variant_id,
        quantity: l.quantity,
        ...(l.source_qr_code ? { source_qr_code: l.source_qr_code } : {}),
      })),
      customer_note: v.customer_note.trim(),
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

  private onCreated(order: OrderConfirmation): void {
    // On conserve la confirmation le temps de l'onglet, sans téléphone ni e-mail.
    const {
      public_reference,
      status,
      status_label,
      payment_status,
      payment_status_label,
      payment_message,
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
    this.router.navigate(['/commande/confirmation', public_reference], { replaceUrl: true });
  }
}