import { Component, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AdminAuthService } from '../core/admin/admin-auth';
import { ApiError } from '../core/api/api-error';
import { DEMO_ADMIN, DEMO_NEW_ADMIN } from '../demo/demo-data';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-admin-login',
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <main class="wrap">
      <form class="card" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <p class="brand"><span>INP-HB</span> Administration de la Boutique</p>
        <h1>Connexion du personnel</h1>
        @if (demo) {
          <div class="notice notice-warn demo">
            <strong>Mode démonstration</strong>
            <p>Comptes fictifs (mots de passe initiaux, modifiables dans la démo) :</p>
            <ul>
              @for (a of demoAccounts; track a.email) {
                <li>
                  <span class="num">{{ a.email }}</span> / <span class="num">{{ a.password }}</span>
                  <span class="small">{{ a.hint }}</span>
                  <button
                    type="button"
                    class="link-btn small"
                    (click)="fillDemo(a.email, a.password)"
                  >
                    Utiliser
                  </button>
                </li>
              }
            </ul>
          </div>
        }
        @if (raison() === 'session') {
          <p class="notice notice-warn">Votre session a expiré. Reconnectez-vous pour continuer.</p>
        }
        <div class="field">
          <label for="email">Adresse e-mail professionnelle</label>
          <input
            id="email"
            class="input"
            type="email"
            formControlName="email"
            autocomplete="username"
            [attr.aria-invalid]="bad('email')"
          />
          @if (bad('email')) {
            <p class="error">Saisissez une adresse e-mail valide.</p>
          }
        </div>
        <div class="field">
          <label for="pw">Mot de passe</label>
          <input
            id="pw"
            class="input"
            type="password"
            formControlName="password"
            autocomplete="current-password"
            [attr.aria-invalid]="bad('password')"
          />
          @if (bad('password')) {
            <p class="error">Saisissez votre mot de passe.</p>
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
        <button class="btn btn-primary btn-block" type="submit" [disabled]="loading()">
          @if (loading()) {
            <span class="spinner" aria-hidden="true"></span> Connexion…
          } @else {
            Se connecter
          }
        </button>
        <p class="small muted">
          Accès réservé au personnel autorisé de l’INP-HB. Les comptes sont créés par
          l’administrateur général.
        </p>
        <a routerLink="/" class="small">Retour à la boutique</a>
      </form>
    </main>
  `,
  styles: `
    .wrap {
      min-height: 100dvh;
      display: grid;
      place-items: center;
      padding: 1.5rem;
      background: var(--surface);
    }
    .card {
      width: min(420px, 100%);
      display: grid;
      gap: 1rem;
      padding: 2rem;
      background: var(--white);
      border: 1px solid var(--line);
      border-top: 4px solid var(--green);
      border-radius: var(--r-md);
    }
    .brand {
      margin: 0;
      font-size: var(--fs-sm);
      color: var(--muted);
      font-weight: 600;
    }
    .brand span {
      color: var(--green);
      font-weight: 800;
    }
    h1 {
      font-size: var(--fs-xl);
      margin: 0;
    }
    .error {
      color: var(--danger);
      font-size: var(--fs-sm);
      font-weight: 600;
      margin: 0;
    }
    p {
      margin: 0;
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
  private tried = signal(false);

  protected form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  /** Identifiants du compte fictif, affichés uniquement en mode démonstration. */
  protected demo = environment.demoData;
  protected demoAccounts = [
    { email: DEMO_ADMIN.email, password: DEMO_ADMIN.password, hint: '— Responsable Boutique' },
    {
      email: DEMO_NEW_ADMIN.email,
      password: DEMO_NEW_ADMIN.password,
      hint: '— nouveau compte, changement de mot de passe obligatoire',
    },
  ];

  protected fillDemo(email: string, password: string): void {
    this.form.setValue({ email, password });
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