import { Component, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AdminAuthService } from '../core/admin/admin-auth';
import { ApiError } from '../core/api/api-error';
import { DEMO_ADMIN, DEMO_NEW_ADMIN } from '../demo/demo-data';
import { environment } from '../../environments/environment';

/** Modules présentés sur le panneau de marque (repères pour le personnel). */
const MODULES = [
  { icon: '🧾', label: 'Commandes & retraits' },
  { icon: '📦', label: 'Catalogue & stocks' },
  { icon: '🛵', label: 'Livraisons' },
  { icon: '⭐', label: 'Avis clients' },
  { icon: '🔳', label: 'Boxes & QR codes' },
  { icon: '📊', label: 'Tableau de bord' },
];

@Component({
  selector: 'app-admin-login',
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <main class="login">
      <aside class="brand" aria-hidden="true">
        <div class="brand-in">
          <span class="logo"><span class="mark">INP-HB</span> Back-office de la Boutique</span>
          <div class="pitch">
            <p class="kicker">Espace du personnel</p>
            <p class="tag">Pilotez la boutique officielle, de la vitrine au retrait.</p>
          </div>
          <ul class="modules">
            @for (m of modules; track m.label) {
              <li>
                <span class="mi">{{ m.icon }}</span
                >{{ m.label }}
              </li>
            }
          </ul>
          <p class="secure">
            <span class="lock">🔒</span>
            Accès nominatif : les actions de gestion sont tracées dans le journal d’audit.
          </p>
        </div>
      </aside>

      <section class="main">
        <form class="card" [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <header class="head">
            <span class="badge-admin">Administration</span>
            <h1>Connexion du personnel</h1>
            <p class="muted">Identifiez-vous avec votre adresse professionnelle.</p>
          </header>

          @if (raison() === 'session') {
            <p class="notice notice-warn" role="status">
              Votre session a expiré. Reconnectez-vous pour continuer.
            </p>
          }

          @if (demo) {
            <div class="demo">
              <p class="demo-t"><strong>Mode démonstration</strong> — comptes fictifs</p>
              @for (a of demoAccounts; track a.email) {
                <button type="button" class="demo-acc" (click)="fillDemo(a.email, a.password)">
                  <span class="avatar">{{ a.initials }}</span>
                  <span class="who">
                    <strong>{{ a.role }}</strong>
                    <span class="num small">{{ a.email }} / {{ a.password }}</span>
                    <span class="small muted">{{ a.hint }}</span>
                  </span>
                  <span class="use">Utiliser →</span>
                </button>
              }
            </div>
          }

          <div class="field">
            <label for="email">Adresse e-mail professionnelle</label>
            <div class="ctl" [class.invalid]="bad('email')">
              <svg class="ic" viewBox="0 0 24 24" aria-hidden="true">
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="m3.5 6.5 8.5 6.5 8.5-6.5" />
              </svg>
              <input
                id="email"
                type="email"
                formControlName="email"
                autocomplete="username"
                placeholder="Votre adresse professionnelle"
                [attr.aria-invalid]="bad('email')"
                [attr.aria-describedby]="bad('email') ? 'email-err' : null"
              />
            </div>
            @if (bad('email')) {
              <p id="email-err" class="error">Saisissez une adresse e-mail valide.</p>
            }
          </div>

          <div class="field">
            <label for="pw">Mot de passe</label>
            <div class="ctl" [class.invalid]="bad('password')">
              <svg class="ic" viewBox="0 0 24 24" aria-hidden="true">
                <rect x="4" y="10" width="16" height="11" rx="2" />
                <path d="M8 10V7a4 4 0 0 1 8 0v3" />
              </svg>
              <input
                id="pw"
                [type]="showPw() ? 'text' : 'password'"
                formControlName="password"
                autocomplete="current-password"
                [attr.aria-invalid]="bad('password')"
                [attr.aria-describedby]="bad('password') ? 'pw-err' : capsLock() ? 'pw-caps' : null"
                (keydown)="caps($event)"
                (keyup)="caps($event)"
              />
              <button
                type="button"
                class="toggle"
                (click)="showPw.set(!showPw())"
                [attr.aria-pressed]="showPw()"
                [attr.aria-label]="
                  showPw() ? 'Masquer le mot de passe' : 'Afficher le mot de passe'
                "
              >
                {{ showPw() ? 'Masquer' : 'Afficher' }}
              </button>
            </div>
            @if (bad('password')) {
              <p id="pw-err" class="error">Saisissez votre mot de passe.</p>
            } @else if (capsLock()) {
              <p id="pw-caps" class="caps">⇪ Verrouillage des majuscules activé</p>
            }
          </div>

          @if (error(); as e) {
            <p class="notice notice-error" role="alert">
              {{
                e.code === 'invalid_credentials' || e.status === 401
                  ? 'E-mail ou mot de passe incorrect, ou compte non autorisé.'
                  : e.message
              }}
            </p>
          }

          <button class="btn btn-primary btn-block submit" type="submit" [disabled]="loading()">
            @if (loading()) {
              <span class="spinner" aria-hidden="true"></span> Connexion…
            } @else {
              Se connecter
            }
          </button>

          <p class="help small muted">
            Mot de passe oublié ou compte bloqué ? Contactez l’administrateur général : les comptes
            du personnel sont créés et réinitialisés par lui.
          </p>
          <a routerLink="/" class="back small">← Retour à la boutique</a>
        </form>
      </section>
    </main>
  `,
  styles: `
    .login {
      min-height: 100dvh;
      display: grid;
      grid-template-columns: minmax(320px, 0.95fr) minmax(0, 1.05fr);
      background:
        radial-gradient(900px 380px at 100% 0%, var(--orange-soft), transparent 60%), var(--surface);
    }

    /* Panneau de marque */
    .brand {
      position: relative;
      overflow: hidden;
      color: var(--white);
      background:
        linear-gradient(
          155deg,
          rgba(5, 92, 46, 0.96),
          rgba(6, 116, 58, 0.9) 45%,
          rgba(21, 34, 27, 0.96)
        ),
        url('/media/boutique-interieur.webp') center / cover no-repeat;
      display: flex;
    }
    .brand::before {
      content: '';
      position: absolute;
      inset: 0;
      background-image: radial-gradient(rgba(255, 255, 255, 0.09) 1px, transparent 1px);
      background-size: 18px 18px;
      mask-image: linear-gradient(180deg, transparent, #000 60%);
    }
    .brand::after {
      content: '';
      position: absolute;
      right: -110px;
      bottom: -110px;
      width: 320px;
      height: 320px;
      border-radius: 50%;
      border: 44px solid rgba(244, 122, 0, 0.88);
    }
    .brand-in {
      position: relative;
      z-index: 1;
      padding: clamp(1.75rem, 4vw, 3.25rem);
      display: flex;
      flex-direction: column;
      gap: 2rem;
      width: 100%;
    }
    .logo {
      font-weight: 700;
      font-size: var(--fs-sm);
      text-transform: uppercase;
      letter-spacing: 0.02em;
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
    .pitch {
      margin-top: auto;
    }
    .kicker {
      margin: 0 0 0.5rem;
      color: #ffd2a3;
      font-weight: 700;
      font-size: var(--fs-sm);
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    .tag {
      margin: 0;
      font-size: clamp(1.75rem, 3vw, 2.5rem);
      font-weight: 800;
      line-height: 1.12;
      letter-spacing: -0.02em;
      max-width: 17ch;
    }
    .modules {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, max-content));
      gap: 0.625rem;
    }
    .modules li {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.5rem 0.875rem 0.5rem 0.5rem;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.12);
      border: 1px solid rgba(255, 255, 255, 0.18);
      font-size: var(--fs-sm);
      font-weight: 600;
      backdrop-filter: blur(4px);
    }
    .mi {
      width: 1.75rem;
      height: 1.75rem;
      display: grid;
      place-items: center;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.16);
      font-size: 0.9375rem;
    }
    .secure {
      margin: auto 0 0;
      display: flex;
      gap: 0.5rem;
      align-items: flex-start;
      font-size: var(--fs-sm);
      opacity: 0.85;
      max-width: 34ch;
    }

    /* Formulaire */
    .main {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      place-items: center;
      padding: clamp(1.25rem, 4vw, 3rem);
    }
    .card {
      width: min(440px, 100%);
      display: grid;
      gap: 1.125rem;
      padding: clamp(1.5rem, 3.5vw, 2.5rem);
      background: var(--white);
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      box-shadow: 0 24px 60px -28px rgba(21, 34, 27, 0.4);
    }
    .head {
      display: grid;
      gap: 0.375rem;
    }
    .badge-admin {
      justify-self: start;
      padding: 0.25rem 0.625rem;
      border-radius: 999px;
      background: var(--green-soft);
      color: var(--green-strong);
      font-size: var(--fs-xs);
      font-weight: 800;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }
    h1 {
      margin: 0.25rem 0 0;
      font-size: clamp(1.5rem, 2.4vw, 1.875rem);
      letter-spacing: -0.02em;
    }
    .head p {
      margin: 0;
    }
    .field {
      display: grid;
      gap: 0.375rem;
    }
    label {
      font-weight: 700;
      font-size: var(--fs-sm);
    }
    .ctl {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      min-height: 48px;
      padding: 0 0.375rem 0 0.875rem;
      border: 1.5px solid var(--line-strong);
      border-radius: var(--r-md);
      background: var(--white);
      transition:
        border-color 0.15s,
        box-shadow 0.15s;
    }
    .ctl:focus-within {
      border-color: var(--green);
      box-shadow: 0 0 0 4px rgba(6, 116, 58, 0.14);
    }
    .ctl.invalid {
      border-color: var(--danger);
    }
    .ic {
      flex: none;
      width: 20px;
      height: 20px;
      fill: none;
      stroke: var(--muted);
      stroke-width: 1.8;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .ctl:focus-within .ic {
      stroke: var(--green);
    }
    .ctl input {
      flex: 1;
      min-width: 0;
      border: 0;
      outline: 0;
      background: transparent;
      font: inherit;
      padding: 0.75rem 0;
      color: var(--ink);
    }
    .toggle {
      border: 0;
      background: var(--surface);
      color: var(--green-strong);
      font: inherit;
      font-size: var(--fs-sm);
      font-weight: 700;
      padding: 0.375rem 0.625rem;
      border-radius: var(--r-sm);
      cursor: pointer;
    }
    .toggle:hover {
      background: var(--green-soft);
    }
    .error {
      color: var(--danger);
      font-size: var(--fs-sm);
      font-weight: 600;
      margin: 0;
    }
    .caps {
      margin: 0;
      color: var(--orange-ink, #9a4a00);
      font-size: var(--fs-sm);
      font-weight: 700;
    }
    .submit {
      min-height: 50px;
      font-size: var(--fs-base, 1rem);
      margin-top: 0.25rem;
    }
    .help {
      margin: 0;
      padding-top: 0.875rem;
      border-top: 1px solid var(--line);
    }
    .back {
      justify-self: start;
    }
    .notice {
      margin: 0;
    }

    /* Comptes de démonstration */
    .demo {
      display: grid;
      gap: 0.5rem;
      padding: 0.875rem;
      border-radius: var(--r-md);
      background: #fff8ef;
      border: 1px dashed var(--orange);
    }
    .demo-t {
      margin: 0;
      font-size: var(--fs-sm);
    }
    .demo-acc {
      display: flex;
      gap: 0.75rem;
      align-items: center;
      width: 100%;
      text-align: left;
      font: inherit;
      padding: 0.625rem 0.75rem;
      border-radius: var(--r-md);
      border: 1px solid var(--line);
      background: var(--white);
      cursor: pointer;
    }
    .demo-acc:hover {
      border-color: var(--green);
    }
    .avatar {
      flex: none;
      width: 2.25rem;
      height: 2.25rem;
      display: grid;
      place-items: center;
      border-radius: 50%;
      background: var(--green-soft);
      color: var(--green-strong);
      font-weight: 800;
      font-size: var(--fs-sm);
    }
    .who {
      flex: 1;
      min-width: 0;
      display: grid;
    }
    .who .num {
      overflow-wrap: anywhere;
    }
    .use {
      color: var(--green-strong);
      font-weight: 700;
      font-size: var(--fs-sm);
      white-space: nowrap;
    }

    @media (max-width: 900px) {
      .login {
        grid-template-columns: minmax(0, 1fr);
      }
      .brand-in {
        gap: 0.75rem;
        padding: 1.25rem 1.25rem 1.5rem;
      }
      .modules,
      .secure {
        display: none;
      }
      .pitch {
        margin-top: 0.5rem;
      }
      .tag {
        font-size: 1.375rem;
        max-width: none;
      }
      .brand::after {
        width: 160px;
        height: 160px;
        border-width: 24px;
        right: -60px;
        bottom: -70px;
      }
      .main {
        place-items: start center;
      }
    }
  `,
})
export class AdminLoginPage {
  readonly next = input<string>();
  readonly raison = input<string>();
  private auth = inject(AdminAuthService);
  private router = inject(Router);
  private fb = inject(FormBuilder);
  protected loading = signal(false);
  protected error = signal<ApiError | null>(null);
  protected showPw = signal(false);
  protected capsLock = signal(false);
  private tried = signal(false);
  protected readonly modules = MODULES;

  protected form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  /** Identifiants du compte fictif, affichés uniquement en mode démonstration. */
  protected demo = environment.demoData;
  protected demoAccounts = [
    {
      email: DEMO_ADMIN.email,
      password: DEMO_ADMIN.password,
      role: 'Responsable Boutique',
      initials: 'RB',
      hint: 'Accès complet à la gestion',
    },
    {
      email: DEMO_NEW_ADMIN.email,
      password: DEMO_NEW_ADMIN.password,
      role: 'Nouveau compte',
      initials: 'NC',
      hint: 'Changement de mot de passe obligatoire',
    },
  ];

  protected fillDemo(email: string, password: string): void {
    this.form.setValue({ email, password });
  }

  protected caps(e: KeyboardEvent): void {
    this.capsLock.set(!!e.getModifierState?.('CapsLock'));
  }

  protected bad(n: 'email' | 'password'): boolean {
    const c = this.form.controls[n];
    return c.invalid && (c.touched || this.tried());
  }

  protected submit(): void {
    this.tried.set(true);
    if (this.form.invalid) return;
    this.loading.set(true);
    this.error.set(null);
    const { email, password } = this.form.getRawValue();
    this.auth.login(email.trim().toLowerCase(), password).subscribe({
      next: () => {
        const next = this.next();
        // Seulement une route interne de l'administration.
        const target =
          next && next.startsWith('/admin') && !next.startsWith('/admin/login') ? next : '/admin';
        // Compte créé avec un mot de passe temporaire : changement obligatoire avant tout module.
        if (this.auth.mustChangePassword()) {
          this.router.navigate(['/admin/mot-de-passe'], { queryParams: { next: target } });
        } else {
          this.router.navigateByUrl(target);
        }
      },
      error: (e: ApiError) => {
        this.error.set(e);
        this.loading.set(false);
        this.form.controls.password.reset();
      },
    });
  }
}
