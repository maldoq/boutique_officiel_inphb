import { Component, computed, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';
import { ApiError } from '../../core/api/api-error';
import { CustomerAuthService } from '../../core/customer/customer-auth';
import { DEMO_CUSTOMER } from '../../demo/demo-data';
import {
  PasswordInput,
  sameValueValidator,
  strongPasswordValidator,
} from '../../shared/ui/password-input';
import { ToastService } from '../../shared/ui/toast';

/** Destination après connexion : uniquement une page publique interne (jamais l'admin ni un autre site). */
export function safeNext(next: string | undefined, fallback = '/compte'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return fallback;
  if (next.startsWith('/admin') || next.startsWith('/connexion') || next.startsWith('/inscription'))
    return fallback;
  return next;
}

const PHONE = /^(\+?225[\s.-]?)?(\d[\s.-]?){10}$|^\+\d[\d\s.-]{7,16}$/;

const CARD_STYLES = `
  .auth { display: grid; justify-items: center; }
  .card { width: min(480px, 100%); display: grid; gap: 1.125rem; }
  h1 { font-size: var(--fs-2xl); margin: 0; }
  .sub { margin: -0.5rem 0 0; color: var(--muted); }
  .error { color: var(--danger); font-size: var(--fs-sm); font-weight: 600; margin: 0; }
  .alt { text-align: center; margin: 0; font-size: var(--fs-sm); }
  .sep { display: flex; align-items: center; gap: 0.75rem; color: var(--muted); font-size: var(--fs-sm); }
  .sep::before, .sep::after { content: ''; flex: 1; height: 1px; background: var(--line); }
  p { margin: 0; }
`;

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink, PasswordInput],
  template: `
    <div class="container page auth">
      <form class="panel card" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <h1>Se connecter</h1>
        <p class="sub">Retrouvez vos commandes et vos coordonnées enregistrées.</p>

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
            [attr.aria-invalid]="bad('email') || null"
          />
          @if (bad('email')) {
            <p class="error">Saisissez une adresse e-mail valide.</p>
          }
        </div>
        <app-password-input
          inputId="password"
          [control]="form.controls.password"
          [invalid]="bad('password')"
          errorText="Saisissez votre mot de passe."
        />
        <p class="small"><a routerLink="/mot-de-passe-oublie">Mot de passe oublié ?</a></p>

        @if (error(); as e) {
          <p class="notice notice-error" role="alert">
            {{
              e.code === 'invalid_credentials' || e.status === 401
                ? 'E-mail ou mot de passe incorrect.'
                : e.message
            }}
          </p>
        }

        <button type="submit" class="btn btn-primary btn-block" [disabled]="loading()">
          @if (loading()) {
            <span class="spinner" aria-hidden="true"></span> Connexion…
          } @else {
            Se connecter
          }
        </button>
        <p class="alt">
          Pas encore de compte ?
          <a routerLink="/inscription" [queryParams]="next() ? { next: next() } : {}"
            >Créer un compte</a
          >
        </p>

        @if (fromCheckout() && !accountRequired) {
          <div class="sep">ou</div>
          <a routerLink="/commande" class="btn btn-secondary btn-block">Commander sans compte</a>
        }
      </form>
    </div>
  `,
  styles: CARD_STYLES,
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

@Component({
  selector: 'app-register',
  imports: [ReactiveFormsModule, RouterLink, PasswordInput],
  template: `
    <div class="container page auth">
      <form class="panel card" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <h1>Créer un compte</h1>
        <p class="sub">
          Vos coordonnées seront préremplies à chaque commande, et vos commandes regroupées dans
          votre espace.
        </p>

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
        <div class="field">
          <label for="em">Adresse e-mail</label>
          <input
            id="em"
            class="input"
            type="email"
            formControlName="email"
            autocomplete="email"
            inputmode="email"
            [attr.aria-invalid]="bad('email') || null"
          />
          @if (bad('email')) {
            <p class="error">{{ server()['email'] || 'Saisissez une adresse e-mail valide.' }}</p>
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
            [attr.aria-invalid]="bad('phone') || null"
          />
          <span class="hint"
            >Utilisé par la Boutique pour vous joindre au sujet d’une commande.</span
          >
          @if (bad('phone')) {
            <p class="error">
              {{ server()['phone'] || 'Saisissez un numéro valide (10 chiffres).' }}
            </p>
          }
        </div>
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

        @if (error(); as e) {
          @if (!hasServerFields()) {
            <p class="notice notice-error" role="alert">{{ e.message }}</p>
          }
        }

        <button type="submit" class="btn btn-primary btn-block" [disabled]="loading()">
          @if (loading()) {
            <span class="spinner" aria-hidden="true"></span> Création du compte…
          } @else {
            Créer mon compte
          }
        </button>
        <p class="alt">
          Déjà un compte ?
          <a routerLink="/connexion" [queryParams]="next() ? { next: next() } : {}">Se connecter</a>
        </p>
      </form>
    </div>
  `,
  styles: CARD_STYLES,
})
export class RegisterPage {
  readonly next = input<string>();
  private auth = inject(CustomerAuthService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private fb = inject(FormBuilder);

  protected loading = signal(false);
  protected error = signal<ApiError | null>(null);
  protected server = signal<Record<string, string>>({});
  protected hasServerFields = computed(() => Object.keys(this.server()).length > 0);
  protected tried = signal(false);
  /** E-mail saisi, pour la règle « différent de l'adresse e-mail ». */
  private emailValue = signal('');

  protected form = this.fb.nonNullable.group(
    {
      first_name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
      last_name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
      email: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
      phone: ['', [Validators.required, Validators.pattern(PHONE)]],
      password: [
        '',
        [Validators.required, strongPasswordValidator(() => this.emailValue())],
      ],
      confirm: ['', Validators.required],
      marketing_consent: [false],
    },
    { validators: sameValueValidator('password', 'confirm') },
  );

  constructor() {
    this.form.valueChanges.subscribe(() => this.server.set({}));
    // La règle « différent de l'e-mail » dépend de l'e-mail saisi.
    this.form.controls.email.valueChanges.subscribe((v) => {
      this.emailValue.set(v);
      this.form.controls.password.updateValueAndValidity({ emitEvent: false });
    });
  }

  protected bad(
    n: 'first_name' | 'last_name' | 'email' | 'phone' | 'password' | 'confirm',
  ): boolean {
    const c = this.form.controls[n];
    return !!this.server()[n] || (c.invalid && (c.touched || this.tried()));
  }

  protected submit(): void {
    this.tried.set(true);
    this.error.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      queueMicrotask(() =>
        (document.querySelector('[aria-invalid="true"]') as HTMLElement | null)?.focus(),
      );
      return;
    }
    const v = this.form.getRawValue();
    this.loading.set(true);
    this.auth
      .register({
        email: v.email.trim().toLowerCase(),
        password: v.password,
        first_name: v.first_name.trim(),
        last_name: v.last_name.trim(),
        phone: v.phone.trim(),
        marketing_consent: v.marketing_consent,
      })
      .subscribe({
        next: (c) => {
          this.toast.show(`Bienvenue ${c.first_name}, votre compte est créé.`);
          this.router.navigateByUrl(safeNext(this.next()));
        },
        error: (e: ApiError) => {
          this.loading.set(false);
          this.error.set(e);
          this.server.set(
            Object.fromEntries(Object.entries(e.fieldErrors()).map(([k, m]) => [k, m.join(' ')])),
          );
        },
      });
  }
}

@Component({
  selector: 'app-forgot-password',
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <div class="container page auth">
      <form class="panel card" [formGroup]="form" (ngSubmit)="submit()" novalidate>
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
    </div>
  `,
  styles: CARD_STYLES,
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
  imports: [ReactiveFormsModule, RouterLink, PasswordInput],
  template: `
    <div class="container page auth">
      <form class="panel card" [formGroup]="form" (ngSubmit)="submit()" novalidate>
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
    </div>
  `,
  styles: CARD_STYLES,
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