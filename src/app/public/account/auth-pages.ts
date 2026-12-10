import { Component, ElementRef, computed, inject, input, signal, viewChild } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';
import { ApiError } from '../../core/api/api-error';
import {
  AFFILIATIONS,
  AddressInput,
  CIVILITIES,
  Civility,
  CustomerAffiliation,
  CustomerAuthService,
} from '../../core/customer/customer-auth';
import { AppConfigService } from '../../core/services/public-api.service';
import { DEMO_CUSTOMER } from '../../demo/demo-data';
import { AddressForm, addressSummary } from '../../shared/ui/address-form';
import {
  PasswordInput,
  sameValueValidator,
  strongPasswordValidator,
} from '../../shared/ui/password-input';
import { PhoneInput, intlPhoneValidator } from '../../shared/ui/phone-input';
import { ToastService } from '../../shared/ui/toast';

/** Destination après connexion : uniquement une page publique interne (jamais l'admin ni un autre site). */
export function safeNext(next: string | undefined, fallback = '/compte'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return fallback;
  if (next.startsWith('/admin') || next.startsWith('/connexion') || next.startsWith('/inscription'))
    return fallback;
  return next;
}

const PERKS: Record<'login' | 'register', { icon: string; title: string; text: string }[]> = {
  login: [
    {
      icon: '📦',
      title: 'Vos commandes',
      text: 'Suivi, code de retrait et articles en un coup d’œil.',
    },
    { icon: '⚡', title: 'Commande express', text: 'Coordonnées et adresses préremplies.' },
    { icon: '⭐', title: 'Vos avis', text: 'Notez les produits reçus et aidez la communauté.' },
  ],
  register: [
    {
      icon: '🎓',
      title: 'Pensé pour l’INP-HB',
      text: 'Livraison en chambre pour étudiants et personnel.',
    },
    {
      icon: '📍',
      title: 'Plusieurs adresses',
      text: 'Campus, maison, travail : choisissez à chaque commande.',
    },
    {
      icon: '🔒',
      title: 'Données protégées',
      text: 'Export et suppression du compte à tout moment.',
    },
  ],
};

/** Gabarit commun des pages de connexion / inscription : panneau de marque + carte formulaire. */
@Component({
  selector: 'app-auth-shell',
  template: `
    <div class="shell">
      <aside class="brand" aria-hidden="true">
        <div class="brand-in">
          <span class="logo"><span class="mark">INP-HB</span> Boutique officielle</span>
          <p class="tag">{{ tagline() }}</p>
          <ul class="perks">
            @for (p of perks(); track p.title) {
              <li>
                <span class="pi">{{ p.icon }}</span>
                <span
                  ><strong>{{ p.title }}</strong
                  ><small>{{ p.text }}</small></span
                >
              </li>
            }
          </ul>
          <p class="foot">Institut National Polytechnique Félix Houphouët-Boigny · Yamoussoukro</p>
        </div>
      </aside>
      <section class="main">
        <div class="card" [class.wide]="wide()">
          <ng-content />
        </div>
      </section>
    </div>
  `,
  styles: `
    :host {
      display: block;
      background:
        radial-gradient(1200px 400px at 100% 0%, var(--orange-soft), transparent 60%),
        var(--surface);
    }
    .shell {
      max-width: var(--page);
      margin: 0 auto;
      padding: clamp(1rem, 3vw, 2.5rem) clamp(0.75rem, 3vw, 1.5rem);
      display: grid;
      grid-template-columns: minmax(280px, 0.9fr) minmax(0, 1.1fr);
      gap: clamp(1rem, 3vw, 2.5rem);
      align-items: stretch;
      min-height: calc(100vh - var(--header-h) - 2rem);
    }
    .brand {
      position: relative;
      border-radius: var(--r-lg);
      overflow: hidden;
      color: var(--white);
      background:
        linear-gradient(
          160deg,
          rgba(6, 116, 58, 0.94),
          rgba(5, 92, 46, 0.88) 55%,
          rgba(21, 34, 27, 0.92)
        ),
        url('/media/boutique-interieur.webp') center / cover no-repeat;
      display: flex;
    }
    .brand::after {
      content: '';
      position: absolute;
      right: -80px;
      bottom: -80px;
      width: 260px;
      height: 260px;
      border-radius: 50%;
      border: 36px solid rgba(244, 122, 0, 0.85);
      opacity: 0.9;
    }
    .brand-in {
      position: relative;
      z-index: 1;
      padding: clamp(1.5rem, 3vw, 2.5rem);
      display: flex;
      flex-direction: column;
      gap: 1.5rem;
    }
    .logo {
      font-weight: 700;
      letter-spacing: 0.01em;
      font-size: var(--fs-sm);
      text-transform: uppercase;
    }
    .mark {
      display: inline-block;
      background: var(--white);
      color: var(--green);
      font-weight: 800;
      padding: 0.125rem 0.5rem;
      border-radius: var(--r-sm);
      margin-right: 0.375rem;
    }
    .tag {
      font-size: clamp(1.5rem, 2.6vw, 2.125rem);
      font-weight: 800;
      line-height: 1.15;
      letter-spacing: -0.02em;
      margin: 0;
      max-width: 18ch;
    }
    .perks {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 0.875rem;
    }
    .perks li {
      display: flex;
      gap: 0.75rem;
      align-items: flex-start;
    }
    .pi {
      flex: none;
      width: 2.25rem;
      height: 2.25rem;
      display: grid;
      place-items: center;
      border-radius: 10px;
      background: rgba(255, 255, 255, 0.14);
      font-size: 1.125rem;
    }
    .perks strong {
      display: block;
    }
    .perks small {
      opacity: 0.85;
      font-size: var(--fs-sm);
    }
    .foot {
      margin: auto 0 0;
      font-size: var(--fs-xs);
      opacity: 0.75;
      max-width: 30ch;
    }
    .main {
      display: grid;
      align-items: center;
    }
    .card {
      width: min(460px, 100%);
      justify-self: center;
      background: var(--white);
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      box-shadow: 0 18px 50px -24px rgba(21, 34, 27, 0.35);
      padding: clamp(1.25rem, 3vw, 2.25rem);
    }
    .card.wide {
      width: min(600px, 100%);
    }
    @media (max-width: 860px) {
      .shell {
        grid-template-columns: minmax(0, 1fr);
        min-height: 0;
      }
      .brand-in {
        gap: 0.75rem;
        padding: 1.25rem;
      }
      .perks,
      .foot {
        display: none;
      }
      .tag {
        font-size: 1.375rem;
        max-width: none;
      }
      .brand::after {
        width: 150px;
        height: 150px;
        border-width: 22px;
        right: -50px;
        bottom: -60px;
      }
    }
  `,
})
export class AuthShell {
  readonly variant = input<'login' | 'register'>('login');
  readonly wide = input(false);
  protected perks = computed(() => PERKS[this.variant()]);
  protected tagline = computed(() =>
    this.variant() === 'register'
      ? 'Rejoignez la boutique de la communauté INP-HB.'
      : 'Heureux de vous revoir sur la boutique INP-HB.',
  );
}

const FORM_STYLES = `
  :host { display: block; }
  .form { display: grid; gap: 1.125rem; }
  .eyebrow { font-size: var(--fs-xs); font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: var(--orange-ink); margin: 0; }
  h1 { font-size: var(--fs-2xl); margin: 0; letter-spacing: -0.02em; }
  h2 { font-size: var(--fs-xl); margin: 0; letter-spacing: -0.01em; }
  h2:focus { outline: none; }
  .sub { margin: -0.5rem 0 0; color: var(--muted); }
  .error { color: var(--danger); font-size: var(--fs-sm); font-weight: 600; margin: 0; }
  .alt { text-align: center; margin: 0; font-size: var(--fs-sm); }
  .sep { display: flex; align-items: center; gap: 0.75rem; color: var(--muted); font-size: var(--fs-sm); }
  .sep::before, .sep::after { content: ''; flex: 1; height: 1px; background: var(--line); }
  .row-between { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
  .btn-lg { min-height: 48px; font-size: var(--fs-md); }
  p { margin: 0; }
`;

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink, PasswordInput, AuthShell],
  template: `
    <app-auth-shell variant="login">
      <form class="form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <p class="eyebrow">Espace client</p>
        <h1>Se connecter</h1>
        <p class="sub">Retrouvez vos commandes, vos adresses et vos avis.</p>

        @if (demo) {
          <div class="notice notice-warn">
            <strong>Mode démonstration</strong>
            <p>
              Compte client fictif : <span class="num">{{ demoEmail }}</span> /
              <span class="num">{{ demoPassword }}</span>
              <button type="button" class="link-btn small" (click)="fillDemo()">Utiliser</button>
            </p>
          </div>
        }

        <div class="field">
          <label for="email">Adresse e-mail</label>
          <input
            id="email"
            class="input"
            type="email"
            formControlName="email"
            autocomplete="email"
            inputmode="email"
            placeholder="vous@exemple.ci"
            [attr.aria-invalid]="bad('email') || null"
          />
          @if (bad('email')) {
            <p class="error">Saisissez une adresse e-mail valide.</p>
          }
        </div>
        <div>
          <app-password-input
            inputId="password"
            [control]="form.controls.password"
            [invalid]="bad('password')"
            errorText="Saisissez votre mot de passe."
          />
          <p class="small forgot"><a routerLink="/mot-de-passe-oublie">Mot de passe oublié ?</a></p>
        </div>

        @if (error(); as e) {
          <p class="notice notice-error" role="alert">
            {{
              e.code === 'invalid_credentials' || e.status === 401
                ? 'E-mail ou mot de passe incorrect.'
                : e.message
            }}
          </p>
        }

        <button type="submit" class="btn btn-primary btn-block btn-lg" [disabled]="loading()">
          @if (loading()) {
            <span class="spinner" aria-hidden="true"></span> Connexion…
          } @else {
            Se connecter
          }
        </button>

        <div class="sep">Nouveau sur la boutique ?</div>
        <a
          routerLink="/inscription"
          [queryParams]="next() ? { next: next() } : {}"
          class="btn btn-secondary btn-block"
          >Créer un compte en 2 minutes</a
        >

        @if (fromCheckout() && !accountRequired) {
          <p class="alt">
            <a routerLink="/commande">Continuer sans compte</a>
          </p>
        }
      </form>
    </app-auth-shell>
  `,
  styles:
    FORM_STYLES +
    `
    .forgot { text-align: right; margin-top: 0.375rem; }
  `,
})
export class LoginPage {
  readonly next = input<string>();
  private auth = inject(CustomerAuthService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private fb = inject(FormBuilder);

  protected demo = environment.demoData;
  protected demoEmail = DEMO_CUSTOMER.email;
  protected demoPassword = DEMO_CUSTOMER.password;
  protected accountRequired = environment.requireAccountForCheckout;
  protected loading = signal(false);
  protected error = signal<ApiError | null>(null);
  private tried = signal(false);
  protected fromCheckout = computed(() => this.next()?.startsWith('/commande') ?? false);

  protected form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  protected bad(n: 'email' | 'password'): boolean {
    const c = this.form.controls[n];
    return c.invalid && (c.touched || this.tried());
  }

  protected fillDemo(): void {
    this.form.setValue({ email: this.demoEmail, password: this.demoPassword });
  }

  protected submit(): void {
    this.tried.set(true);
    if (this.form.invalid) return;
    this.loading.set(true);
    this.error.set(null);
    const { email, password } = this.form.getRawValue();
    this.auth.login(email.trim().toLowerCase(), password).subscribe({
      next: (c) => {
        this.toast.show(`Bonjour ${c.first_name} !`);
        this.router.navigateByUrl(safeNext(this.next()));
      },
      error: (e: ApiError) => {
        this.loading.set(false);
        this.error.set(e);
        this.form.controls.password.reset();
      },
    });
  }
}

type StepId = 'you' | 'contact' | 'inphb' | 'addresses' | 'security';
const STEP_LABELS: Record<StepId, string> = {
  you: 'Vous',
  contact: 'Contact',
  inphb: 'INP-HB',
  addresses: 'Adresses',
  security: 'Sécurité',
};
const STEP_FIELDS: Record<StepId, string[]> = {
  you: ['civility', 'first_name', 'last_name', 'affiliation'],
  contact: ['email', 'phone'],
  inphb: ['student_number', 'default_room_code'],
  addresses: ['addresses'],
  security: ['password', 'confirm'],
};

/**
 * Inscription en plusieurs étapes. Le nombre d'étapes dépend du profil : l'étape « INP-HB »
 * (matricule, chambre) n'existe que pour les étudiants et le personnel. Adresses facultatives,
 * ajoutables ensuite dans l'espace client.
 */
@Component({
  selector: 'app-register',
  imports: [ReactiveFormsModule, RouterLink, PasswordInput, PhoneInput, AddressForm, AuthShell],
  template: `
    <app-auth-shell variant="register" [wide]="true">
      <form class="form" [formGroup]="form" (ngSubmit)="primary()" novalidate>
        <div class="row-between">
          <p class="eyebrow">Créer un compte</p>
          <p class="small muted" aria-live="polite">
            Étape {{ index() + 1 }} sur {{ steps().length }}
          </p>
        </div>

        <ol class="stepper" aria-label="Étapes de l’inscription">
          @for (s of steps(); track s; let i = $index) {
            <li
              [class.done]="i < index()"
              [class.on]="i === index()"
              [attr.aria-current]="i === index() ? 'step' : null"
            >
              <button
                type="button"
                class="dot"
                [disabled]="i >= index()"
                (click)="goTo(i)"
                [attr.aria-label]="'Étape ' + (i + 1) + ' : ' + labels[s]"
              >
                @if (i < index()) {
                  <svg viewBox="0 0 20 20" aria-hidden="true">
                    <path d="M5 10.5l3 3 7-7" />
                  </svg>
                } @else {
                  {{ i + 1 }}
                }
              </button>
              <span class="lbl">{{ labels[s] }}</span>
            </li>
          }
        </ol>

        @switch (step()) {
          @case ('you') {
            <h2 #heading tabindex="-1">Faisons connaissance</h2>
            <fieldset class="field">
              <legend class="field-label">Civilité</legend>
              <div class="seg" role="radiogroup">
                @for (c of civilities; track c.id) {
                  <label class="seg-opt" [class.on]="form.controls.civility.value === c.id">
                    <input type="radio" formControlName="civility" [value]="c.id" />
                    {{ c.label }}
                  </label>
                }
              </div>
              @if (bad('civility')) {
                <p class="error">Choisissez votre civilité.</p>
              }
            </fieldset>
            <div class="form-grid">
              <div class="field">
                <label for="fn">Prénom</label>
                <input
                  id="fn"
                  class="input"
                  formControlName="first_name"
                  autocomplete="given-name"
                  [attr.aria-invalid]="bad('first_name') || null"
                />
                @if (bad('first_name')) {
                  <p class="error">{{ server()['first_name'] || 'Indiquez votre prénom.' }}</p>
                }
              </div>
              <div class="field">
                <label for="ln">Nom</label>
                <input
                  id="ln"
                  class="input"
                  formControlName="last_name"
                  autocomplete="family-name"
                  [attr.aria-invalid]="bad('last_name') || null"
                />
                @if (bad('last_name')) {
                  <p class="error">{{ server()['last_name'] || 'Indiquez votre nom.' }}</p>
                }
              </div>
            </div>
            <fieldset class="field">
              <legend class="field-label">Vous êtes</legend>
              <div class="aff">
                @for (a of affiliations; track a.id) {
                  <label class="aff-opt" [class.on]="form.controls.affiliation.value === a.id">
                    <input type="radio" formControlName="affiliation" [value]="a.id" />
                    <span class="aff-ico" aria-hidden="true">{{ affIcon[a.id] }}</span>
                    <strong>{{ a.label }}</strong>
                    <small>{{ a.hint }}</small>
                  </label>
                }
              </div>
            </fieldset>
          }
          @case ('contact') {
            <h2 #heading tabindex="-1">Comment vous joindre ?</h2>
            <div class="field">
              <label for="em">Adresse e-mail</label>
              <input
                id="em"
                class="input"
                type="email"
                formControlName="email"
                autocomplete="email"
                inputmode="email"
                placeholder="vous@exemple.ci"
                [attr.aria-invalid]="bad('email') || null"
              />
              <span class="hint">Pour vous connecter et recevoir le suivi de vos commandes.</span>
              @if (bad('email')) {
                <p class="error">
                  {{ server()['email'] || 'Saisissez une adresse e-mail valide.' }}
                </p>
              }
            </div>
            <app-phone-input
              inputId="ph"
              [control]="form.controls.phone"
              [showErrors]="tried()"
              [serverError]="server()['phone']"
              hint="Tous les pays sont acceptés. La Boutique vous appelle seulement au sujet d’une commande."
            />
          }
          @case ('inphb') {
            <h2 #heading tabindex="-1">
              {{ isStudent() ? 'Votre vie étudiante' : 'Votre poste à l’INP-HB' }}
            </h2>
            <p class="sub">
              Facultatif : ces informations aident le livreur à vous trouver sur le campus.
            </p>
            <div class="form-grid">
              <div class="field">
                <label for="sn">{{ isStudent() ? 'Matricule' : 'N° agent' }}</label>
                <input
                  id="sn"
                  class="input"
                  formControlName="student_number"
                  autocomplete="off"
                  maxlength="30"
                />
                @if (server()['student_number']) {
                  <p class="error">{{ server()['student_number'] }}</p>
                }
              </div>
              <div class="field">
                <label for="room"
                  >{{ isStudent() ? 'Chambre' : 'Bureau / résidence' }}
                  <span class="muted">(ex. G72)</span></label
                >
                <input
                  id="room"
                  class="input"
                  formControlName="default_room_code"
                  autocomplete="off"
                  maxlength="12"
                  [attr.aria-invalid]="bad('default_room_code') || null"
                />
                @if (bad('default_room_code')) {
                  <p class="error">
                    {{ server()['default_room_code'] || 'Numéro attendu, ex. G72, B-104 ou H12A.' }}
                  </p>
                }
              </div>
            </div>
          }
          @case ('addresses') {
            <h2 #heading tabindex="-1">Où vous livrer ?</h2>
            <p class="sub">
              Facultatif. Enregistrez une ou plusieurs adresses précises ; vous pourrez en ajouter
              ou les modifier plus tard dans votre compte.
            </p>
            @if (addresses().length) {
              <ul class="addr-list">
                @for (a of addresses(); track $index; let i = $index) {
                  <li class="addr-card">
                    <span class="addr-ico" aria-hidden="true">{{
                      a.kind === 'campus' ? '🎓' : '🏠'
                    }}</span>
                    <div class="addr-txt">
                      <strong
                        >{{ a.label }}
                        @if (a.is_default) {
                          <span class="badge badge-plain badge-green">Principale</span>
                        }
                      </strong>
                      <span class="small muted">{{ summary(a) }}</span>
                    </div>
                    <div class="addr-act">
                      <button type="button" class="link-btn small" (click)="editAddress(i)">
                        Modifier
                      </button>
                      <button
                        type="button"
                        class="link-btn small danger"
                        (click)="removeAddress(i)"
                      >
                        Retirer
                      </button>
                    </div>
                  </li>
                }
              </ul>
            }
            @if (editingAddress() !== null) {
              <div class="addr-box">
                <app-address-form
                  [allowCampus]="inphb()"
                  [initial]="editingAddress()! >= 0 ? addresses()[editingAddress()!] : null"
                  [submitLabel]="editingAddress()! >= 0 ? 'Mettre à jour' : 'Ajouter cette adresse'"
                  (saved)="saveAddress($event)"
                  (cancelled)="editingAddress.set(null)"
                />
              </div>
            } @else if (addresses().length < 5) {
              <button type="button" class="add-addr" (click)="editingAddress.set(-1)">
                <span aria-hidden="true">＋</span>
                {{ addresses().length ? 'Ajouter une autre adresse' : 'Ajouter une adresse' }}
              </button>
            }
            @if (server()['addresses']) {
              <p class="notice notice-error small" role="alert">{{ server()['addresses'] }}</p>
            }
          }
          @case ('security') {
            <h2 #heading tabindex="-1">Sécurisez votre compte</h2>
            <app-password-input
              inputId="pw"
              label="Mot de passe"
              [control]="form.controls.password"
              autocomplete="new-password"
              [showRules]="true"
              [email]="form.controls.email.value"
              [invalid]="bad('password')"
              errorText="Le mot de passe ne respecte pas les règles."
              [serverError]="server()['password']"
            />
            <app-password-input
              inputId="pw2"
              label="Confirmer le mot de passe"
              [control]="form.controls.confirm"
              autocomplete="new-password"
              [invalid]="bad('confirm') || (tried() && form.hasError('mismatch'))"
              [errorText]="
                form.hasError('mismatch')
                  ? 'Les deux mots de passe ne correspondent pas.'
                  : 'Confirmez le mot de passe.'
              "
            />

            <div class="recap">
              <strong>Récapitulatif</strong>
              <span
                >{{ civilityLabel() }} {{ form.controls.first_name.value }}
                {{ form.controls.last_name.value }} · {{ affiliationLabel() }}</span
              >
              <span class="num"
                >{{ form.controls.email.value }} · {{ form.controls.phone.value }}</span
              >
              <span
                >{{ addresses().length }} adresse{{
                  addresses().length > 1 ? 's' : ''
                }}
                enregistrée{{ addresses().length > 1 ? 's' : '' }}</span
              >
            </div>

            <label class="check">
              <input type="checkbox" formControlName="marketing_consent" />
              <span
                >J’accepte de recevoir des informations sur les nouveautés de la Boutique INP-HB.
                <span class="muted">(facultatif, modifiable à tout moment)</span></span
              >
            </label>
            <p class="small muted">
              En créant un compte, vos données sont traitées comme décrit sur la page
              <a routerLink="/donnees-personnelles">Vos données sur ce site</a>.
            </p>
          }
        }

        @if (error(); as e) {
          @if (!hasServerFields()) {
            <p class="notice notice-error" role="alert">{{ e.message }}</p>
          }
        }

        <div class="nav">
          @if (index() > 0) {
            <button type="button" class="btn btn-ghost" (click)="back()">← Retour</button>
          }
          @if (step() === 'addresses' && !addresses().length && editingAddress() === null) {
            <button type="button" class="btn btn-ghost skip" (click)="primary()">
              Passer cette étape
            </button>
          }
          <button
            type="submit"
            class="btn btn-primary btn-lg grow"
            [disabled]="loading() || (step() === 'addresses' && editingAddress() !== null)"
          >
            @if (loading()) {
              <span class="spinner" aria-hidden="true"></span> Création du compte…
            } @else if (isLast()) {
              Créer mon compte
            } @else {
              Continuer →
            }
          </button>
        </div>
        <p class="alt">
          Déjà un compte ?
          <a routerLink="/connexion" [queryParams]="next() ? { next: next() } : {}">Se connecter</a>
        </p>
      </form>
    </app-auth-shell>
  `,
  styles:
    FORM_STYLES +
    `
    .stepper { list-style: none; margin: 0; padding: 0; display: flex; gap: 0; counter-reset: s; }
    .stepper li { flex: 1; display: grid; justify-items: center; gap: 0.375rem; position: relative; text-align: center; }
    .stepper li:not(:first-child)::before { content: ''; position: absolute; top: 15px; right: 50%; width: 100%; height: 3px; background: var(--line); z-index: 0; }
    .stepper li.done::before, .stepper li.on::before { background: var(--green); }
    .dot { position: relative; z-index: 1; width: 32px; height: 32px; border-radius: 50%; border: 2px solid var(--line-strong); background: var(--white); color: var(--muted); font: inherit; font-weight: 800; font-size: var(--fs-sm); display: grid; place-items: center; cursor: default; padding: 0; }
    .done .dot { background: var(--green); border-color: var(--green); color: var(--white); cursor: pointer; }
    .on .dot { border-color: var(--green); color: var(--green); box-shadow: 0 0 0 4px var(--green-soft); }
    .dot svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; }
    .lbl { font-size: var(--fs-xs); font-weight: 700; color: var(--muted); }
    .on .lbl { color: var(--green); }
    fieldset.field { border: 0; margin: 0; padding: 0; }
    .seg { display: inline-flex; gap: 0.25rem; padding: 0.25rem; background: var(--surface); border: 1px solid var(--line); border-radius: 999px; width: max-content; }
    .seg-opt { position: relative; padding: 0.5rem 1.125rem; border-radius: 999px; font-weight: 700; cursor: pointer; color: var(--muted); }
    .seg-opt input, .aff-opt input { position: absolute; opacity: 0; inset: 0; margin: 0; cursor: pointer; }
    .seg-opt.on { background: var(--green); color: var(--white); }
    .seg-opt:has(input:focus-visible), .aff-opt:has(input:focus-visible) { outline: 3px solid var(--orange); outline-offset: 2px; }
    .aff { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.5rem; }
    .aff-opt { position: relative; display: grid; gap: 0.125rem; padding: 0.75rem; border: 1.5px solid var(--line-strong); border-radius: var(--r-md); cursor: pointer; transition: border-color 0.15s, background 0.15s; }
    .aff-opt.on { border-color: var(--green); background: var(--green-soft); }
    .aff-opt strong { font-size: var(--fs-sm); }
    .aff-opt small { font-size: var(--fs-xs); color: var(--muted); }
    .aff-ico { font-size: 1.375rem; }
    .addr-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.5rem; }
    .addr-card { display: flex; gap: 0.75rem; align-items: center; padding: 0.75rem; border: 1px solid var(--line); border-radius: var(--r-md); background: var(--surface); }
    .addr-ico { font-size: 1.25rem; }
    .addr-txt { flex: 1; display: grid; gap: 0.125rem; min-width: 0; }
    .addr-txt strong { display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap; }
    .addr-act { display: flex; gap: 0.75rem; }
    .danger { color: var(--danger); }
    .addr-box { border: 1.5px solid var(--green); border-radius: var(--r-md); padding: 1rem; }
    .add-addr { display: flex; align-items: center; justify-content: center; gap: 0.5rem; width: 100%; padding: 1rem; border: 2px dashed var(--line-strong); border-radius: var(--r-md); background: transparent; font: inherit; font-weight: 700; color: var(--green); cursor: pointer; }
    .add-addr:hover { border-color: var(--green); background: var(--green-soft); }
    .recap { display: grid; gap: 0.125rem; padding: 0.875rem 1rem; border-radius: var(--r-md); background: var(--surface); border: 1px solid var(--line); font-size: var(--fs-sm); }
    .nav { display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap; }
    .grow { flex: 1; min-width: 12rem; }
    @media (max-width: 560px) {
      .aff { grid-template-columns: minmax(0, 1fr); }
      .lbl { display: none; }
      .on .lbl { display: block; }
      .nav { flex-wrap: wrap; gap: 0.5rem; }
      .nav .btn-ghost { padding-inline: 0.5rem; }
      .nav .grow { min-width: 9rem; }
      .nav .skip { margin-left: auto; }
      .nav .skip + .grow { flex-basis: 100%; }
    }
  `,
})
export class RegisterPage {
  readonly next = input<string>();
  private auth = inject(CustomerAuthService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private fb = inject(FormBuilder);
  private config = inject(AppConfigService);
  private heading = viewChild<ElementRef<HTMLElement>>('heading');

  protected loading = signal(false);
  protected error = signal<ApiError | null>(null);
  protected server = signal<Record<string, string>>({});
  protected hasServerFields = computed(() => Object.keys(this.server()).length > 0);
  protected tried = signal(false);
  /** E-mail saisi, pour la règle « différent de l'adresse e-mail ». */
  private emailValue = signal('');
  private affiliation = signal<CustomerAffiliation>('external');

  protected readonly labels = STEP_LABELS;
  protected readonly civilities = CIVILITIES;
  protected readonly affiliations = AFFILIATIONS;
  protected readonly affIcon: Record<CustomerAffiliation, string> = {
    student: '🎓',
    staff: '💼',
    external: '🌍',
  };

  protected form = this.fb.nonNullable.group(
    {
      civility: ['' as Civility | '', Validators.required],
      first_name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
      last_name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
      affiliation: ['external' as CustomerAffiliation],
      email: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
      phone: ['', [Validators.required, intlPhoneValidator()]],
      student_number: [''],
      default_room_code: [
        '',
        Validators.pattern(/^\s*([A-Za-z]{1,3}-?\s*[0-9]{1,4}[A-Za-z]?)?\s*$/),
      ],
      password: ['', [Validators.required, strongPasswordValidator(() => this.emailValue())]],
      confirm: ['', Validators.required],
      marketing_consent: [false],
    },
    { validators: sameValueValidator('password', 'confirm') },
  );

  protected addresses = signal<AddressInput[]>([]);
  /** null : pas de formulaire ; -1 : nouvelle adresse ; n : modification de l'adresse n. */
  protected editingAddress = signal<number | null>(null);

  protected inphb = computed(() => this.affiliation() !== 'external');
  protected isStudent = computed(() => this.affiliation() === 'student');
  protected steps = computed<StepId[]>(() => [
    'you',
    'contact',
    ...(this.inphb() ? (['inphb'] as StepId[]) : []),
    'addresses',
    'security',
  ]);
  protected index = signal(0);
  protected step = computed(() => this.steps()[Math.min(this.index(), this.steps().length - 1)]);
  protected isLast = computed(() => this.index() === this.steps().length - 1);

  constructor() {
    this.form.valueChanges.subscribe(() => {
      if (this.hasServerFields()) this.server.set({});
    });
    this.form.controls.email.valueChanges.subscribe((v) => {
      this.emailValue.set(v);
      this.form.controls.password.updateValueAndValidity({ emitEvent: false });
    });
    this.form.controls.affiliation.valueChanges.subscribe((v) => this.affiliation.set(v));
  }

  protected bad(n: keyof typeof this.form.controls): boolean {
    const c = this.form.controls[n];
    return !!this.server()[n] || (c.invalid && (c.touched || this.tried()));
  }

  protected civilityLabel(): string {
    return CIVILITIES.find((c) => c.id === this.form.controls.civility.value)?.label ?? '';
  }

  protected affiliationLabel(): string {
    return AFFILIATIONS.find((a) => a.id === this.form.controls.affiliation.value)?.label ?? '';
  }

  protected summary(a: AddressInput): string {
    const place = (this.config.current()?.delivery_zones ?? [])
      .flatMap((z) => z.places ?? [])
      .find((p) => p.id === a.campus_place)?.name;
    return addressSummary(a, place);
  }

  private stepValid(step: StepId): boolean {
    const fields = STEP_FIELDS[step].filter(
      (f) => f in this.form.controls,
    ) as (keyof typeof this.form.controls)[];
    fields.forEach((f) => this.form.controls[f].markAsTouched());
    const ok = fields.every((f) => this.form.controls[f].valid);
    return step === 'security' ? ok && !this.form.hasError('mismatch') : ok;
  }

  protected primary(): void {
    this.error.set(null);
    if (!this.stepValid(this.step())) {
      this.tried.set(true);
      queueMicrotask(() =>
        (document.querySelector('[aria-invalid="true"]') as HTMLElement | null)?.focus(),
      );
      return;
    }
    if (this.isLast()) {
      this.submit();
      return;
    }
    this.tried.set(false);
    this.goTo(this.index() + 1);
  }

  protected back(): void {
    this.tried.set(false);
    this.goTo(this.index() - 1);
  }

  protected goTo(i: number): void {
    this.index.set(Math.max(0, Math.min(i, this.steps().length - 1)));
    this.editingAddress.set(null);
    queueMicrotask(() => this.heading()?.nativeElement.focus());
  }

  protected editAddress(i: number): void {
    this.editingAddress.set(i);
  }

  protected removeAddress(i: number): void {
    this.addresses.update((list) => {
      const next = list.filter((_, j) => j !== i);
      if (next.length && !next.some((a) => a.is_default))
        next[0] = { ...next[0], is_default: true };
      return next;
    });
  }

  protected saveAddress(a: AddressInput): void {
    const at = this.editingAddress();
    this.addresses.update((list) => {
      let next = at !== null && at >= 0 ? list.map((x, j) => (j === at ? a : x)) : [...list, a];
      const target = at !== null && at >= 0 ? at : next.length - 1;
      if (a.is_default || next.length === 1)
        next = next.map((x, j) => ({ ...x, is_default: j === target }));
      return next;
    });
    this.editingAddress.set(null);
  }

  private submit(): void {
    const v = this.form.getRawValue();
    const inphb = v.affiliation !== 'external';
    this.loading.set(true);
    this.auth
      .register({
        email: v.email.trim().toLowerCase(),
        password: v.password,
        civility: v.civility as Civility,
        first_name: v.first_name.trim(),
        last_name: v.last_name.trim(),
        phone: v.phone.trim(),
        marketing_consent: v.marketing_consent,
        affiliation: v.affiliation,
        ...(inphb && v.student_number.trim() ? { student_number: v.student_number.trim() } : {}),
        ...(inphb && v.default_room_code.trim()
          ? { default_room_code: v.default_room_code.replace(/\s+/g, '').toUpperCase() }
          : {}),
        addresses: this.addresses().filter((a) => inphb || a.kind === 'city'),
      })
      .subscribe({
        next: (c) => {
          this.toast.show(`Bienvenue ${c.first_name}, votre compte est créé.`, 'success');
          this.router.navigateByUrl(safeNext(this.next()));
        },
        error: (e: ApiError) => {
          this.loading.set(false);
          this.error.set(e);
          const fields: Record<string, string> = {};
          for (const [k, m] of Object.entries(e.fieldErrors())) {
            if (k.startsWith('addresses'))
              fields['addresses'] =
                `Une adresse est incomplète : ${m.join(' ')} Modifiez-la ou retirez-la.`;
            else fields[k] = m.join(' ');
          }
          this.server.set(fields);
          // Retour à la première étape qui contient une erreur du serveur.
          const first = this.steps().findIndex((s) => STEP_FIELDS[s].some((f) => f in fields));
          if (first >= 0 && first !== this.index()) this.goTo(first);
        },
      });
  }
}

@Component({
  selector: 'app-forgot-password',
  imports: [ReactiveFormsModule, RouterLink, AuthShell],
  template: `
    <app-auth-shell variant="login">
      <form class="form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <p class="eyebrow">Espace client</p>
        <h1>Mot de passe oublié</h1>
        <p class="sub">
          Indiquez l’adresse e-mail de votre compte : nous vous enverrons un lien pour choisir un
          nouveau mot de passe.
        </p>
        @if (sent(); as detail) {
          <div class="notice notice-success" role="status">
            <p>{{ detail }}</p>
          </div>
          @if (demoPath()) {
            <div class="notice notice-warn">
              <strong>Mode démonstration</strong>
              <p>
                Aucun e-mail n’est envoyé.
                <a [href]="demoPath()">Ouvrir le lien de réinitialisation</a>
              </p>
            </div>
          }
          <p class="alt"><a routerLink="/connexion">Retour à la connexion</a></p>
        } @else {
          <div class="field">
            <label for="em">Adresse e-mail</label>
            <input
              id="em"
              class="input"
              type="email"
              formControlName="email"
              autocomplete="email"
              inputmode="email"
              [attr.aria-invalid]="bad() || null"
            />
            @if (bad()) {
              <p class="error">Saisissez une adresse e-mail valide.</p>
            }
          </div>
          @if (error(); as e) {
            <p class="notice notice-error" role="alert">{{ e.message }}</p>
          }
          <button type="submit" class="btn btn-primary btn-block" [disabled]="loading()">
            @if (loading()) {
              <span class="spinner" aria-hidden="true"></span> Envoi…
            } @else {
              Recevoir le lien
            }
          </button>
          <p class="alt"><a routerLink="/connexion">Retour à la connexion</a></p>
        }
      </form>
    </app-auth-shell>
  `,
  styles: FORM_STYLES,
})
export class ForgotPasswordPage {
  private auth = inject(CustomerAuthService);
  private fb = inject(FormBuilder);
  protected loading = signal(false);
  protected error = signal<ApiError | null>(null);
  protected sent = signal<string | null>(null);
  protected demoPath = signal<string | null>(null);
  private tried = signal(false);
  protected form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
  });

  protected bad(): boolean {
    const c = this.form.controls.email;
    return c.invalid && (c.touched || this.tried());
  }

  protected submit(): void {
    this.tried.set(true);
    if (this.form.invalid) return;
    this.loading.set(true);
    this.error.set(null);
    this.auth.requestPasswordReset(this.form.getRawValue().email.trim().toLowerCase()).subscribe({
      next: (r) => {
        this.loading.set(false);
        this.sent.set(
          r.detail || 'Si un compte correspond à cette adresse, un e-mail vous a été envoyé.',
        );
        // Lien affiché seulement en démonstration, faute d'e-mail ; ignoré avec le vrai serveur.
        this.demoPath.set(
          environment.demoData && r.demo_reset_path?.startsWith('/') ? r.demo_reset_path : null,
        );
      },
      error: (e: ApiError) => {
        this.loading.set(false);
        this.error.set(e);
      },
    });
  }
}

@Component({
  selector: 'app-reset-password',
  imports: [ReactiveFormsModule, RouterLink, PasswordInput, AuthShell],
  template: `
    <app-auth-shell variant="login">
      <form class="form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <p class="eyebrow">Espace client</p>
        <h1>Nouveau mot de passe</h1>
        @if (!uid() || !token()) {
          <p class="notice notice-error">
            Ce lien est incomplet. Demandez un nouveau lien de réinitialisation.
          </p>
          <a routerLink="/mot-de-passe-oublie" class="btn btn-secondary"
            >Demander un nouveau lien</a
          >
        } @else if (done()) {
          <div class="notice notice-success" role="status">
            <p>{{ done() }}</p>
          </div>
          <a routerLink="/connexion" class="btn btn-primary btn-block">Se connecter</a>
        } @else {
          <app-password-input
            inputId="np"
            label="Nouveau mot de passe"
            [control]="form.controls.password"
            autocomplete="new-password"
            [showRules]="true"
            [invalid]="bad('password')"
            errorText="Le mot de passe ne respecte pas les règles."
            [serverError]="serverError()"
          />
          <app-password-input
            inputId="np2"
            label="Confirmer le mot de passe"
            [control]="form.controls.confirm"
            autocomplete="new-password"
            [invalid]="bad('confirm') || (tried() && form.hasError('mismatch'))"
            [errorText]="
              form.hasError('mismatch')
                ? 'Les deux mots de passe ne correspondent pas.'
                : 'Confirmez le mot de passe.'
            "
          />
          @if (error(); as e) {
            @if (!serverError()) {
              <p class="notice notice-error" role="alert">{{ e.message }}</p>
              @if (e.code === 'invalid_token') {
                <a routerLink="/mot-de-passe-oublie">Demander un nouveau lien</a>
              }
            }
          }
          <button type="submit" class="btn btn-primary btn-block" [disabled]="loading()">
            @if (loading()) {
              <span class="spinner" aria-hidden="true"></span> Enregistrement…
            } @else {
              Enregistrer le mot de passe
            }
          </button>
        }
      </form>
    </app-auth-shell>
  `,
  styles: FORM_STYLES,
})
export class ResetPasswordPage {
  readonly uid = input<string>();
  readonly token = input<string>();
  private auth = inject(CustomerAuthService);
  private fb = inject(FormBuilder);
  protected loading = signal(false);
  protected error = signal<ApiError | null>(null);
  protected serverError = signal<string | undefined>(undefined);
  protected done = signal<string | null>(null);
  protected tried = signal(false);

  protected form = this.fb.nonNullable.group(
    {
      password: ['', [Validators.required, strongPasswordValidator()]],
      confirm: ['', Validators.required],
    },
    { validators: sameValueValidator('password', 'confirm') },
  );

  constructor() {
    this.form.valueChanges.subscribe(() => this.serverError.set(undefined));
  }

  protected bad(n: 'password' | 'confirm'): boolean {
    const c = this.form.controls[n];
    return (n === 'password' && !!this.serverError()) || (c.invalid && (c.touched || this.tried()));
  }

  protected submit(): void {
    this.tried.set(true);
    this.error.set(null);
    if (this.form.invalid) return;
    this.loading.set(true);
    this.auth
      .confirmPasswordReset(this.uid()!, this.token()!, this.form.getRawValue().password)
      .subscribe({
        next: (r) => {
          this.loading.set(false);
          // Les sessions ouvertes sur ce compte sont fermées par le serveur : on repart d'une session propre.
          this.auth.clear();
          this.done.set(r.detail || 'Votre mot de passe a été modifié.');
        },
        error: (e: ApiError) => {
          this.loading.set(false);
          this.error.set(e);
          const f = e.fieldErrors();
          this.serverError.set((f['new_password'] ?? f['password'])?.join(' '));
        },
      });
  }
}
