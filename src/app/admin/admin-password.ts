import { Component, computed, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AdminAuthService } from '../core/admin/admin-auth';
import { ApiError } from '../core/api/api-error';
import {
  PasswordInput,
  sameValueValidator,
  strongPasswordValidator,
} from '../shared/ui/password-input';
import { ToastService } from '../shared/ui/toast';
import { NAV } from './admin-layout';

/**
 * Changement du mot de passe du personnel (POST /admin/auth/change-password/).
 * Obligatoire à la première connexion d'un compte créé par un administrateur
 * (must_change_password), accessible à tout moment depuis la barre supérieure.
 */
@Component({
  selector: 'app-admin-password',
  imports: [ReactiveFormsModule, PasswordInput],
  template: `
    <div class="wrap">
      <form class="panel card" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <h1 class="h1">
          {{ forced() ? 'Choisissez votre mot de passe' : 'Changer mon mot de passe' }}
        </h1>
        @if (forced()) {
          <div class="notice notice-warn">
            <strong>Première connexion</strong>
            <p>
              Votre compte a été créé avec un mot de passe temporaire. Choisissez un mot de passe
              personnel pour accéder à l’administration.
            </p>
          </div>
        }

        <app-password-input
          inputId="old"
          label="Mot de passe actuel"
          [control]="form.controls.current_password"
          autocomplete="current-password"
          [invalid]="bad('current_password')"
          errorText="Saisissez votre mot de passe actuel."
          [serverError]="serverErrors()['current_password']"
        />
        <app-password-input
          inputId="new"
          label="Nouveau mot de passe"
          [control]="form.controls.new_password"
          autocomplete="new-password"
          [showRules]="true"
          [email]="email()"
          [invalid]="bad('new_password')"
          errorText="Le nouveau mot de passe ne respecte pas les règles."
          [serverError]="serverErrors()['new_password']"
        />
        <app-password-input
          inputId="confirm"
          label="Confirmer le nouveau mot de passe"
          [control]="form.controls.confirm"
          autocomplete="new-password"
          [invalid]="bad('confirm') || (submitted() && form.hasError('mismatch'))"
          [errorText]="
            form.hasError('mismatch')
              ? 'Les deux mots de passe ne correspondent pas.'
              : 'Confirmez le nouveau mot de passe.'
          "
        />

        @if (error(); as e) {
          @if (!hasFieldErrors()) {
            <p class="notice notice-error" role="alert">{{ e.message }}</p>
          }
        }

        <div class="row">
          <button type="submit" class="btn btn-primary" [disabled]="saving()">
            @if (saving()) {
              <span class="spinner" aria-hidden="true"></span> Enregistrement…
            } @else {
              Enregistrer le mot de passe
            }
          </button>
          @if (!forced()) {
            <button type="button" class="btn btn-ghost" (click)="back()">Annuler</button>
          } @else {
            <button type="button" class="btn btn-ghost" (click)="logout()">Se déconnecter</button>
          }
        </div>
        <p class="small muted">
          Ne réutilisez pas un mot de passe employé sur un autre site. Il ne vous sera jamais
          demandé par e-mail ou par téléphone.
        </p>
      </form>
    </div>
  `,
  styles: `
    .wrap {
      display: grid;
      justify-items: center;
    }
    .card {
      width: min(520px, 100%);
      display: grid;
      gap: 1.125rem;
    }
    .h1 {
      font-size: var(--fs-xl);
      margin: 0;
    }
    p {
      margin: 0;
    }
  `,
})
export class AdminPasswordPage {
  readonly next = input<string>();
  private auth = inject(AdminAuthService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private fb = inject(FormBuilder);

  protected forced = this.auth.mustChangePassword;
  protected email = computed(() => this.auth.user()?.email ?? '');
  protected saving = signal(false);
  protected submitted = signal(false);
  protected error = signal<ApiError | null>(null);
  protected serverErrors = signal<Record<string, string>>({});
  protected hasFieldErrors = computed(() => Object.keys(this.serverErrors()).length > 0);

  protected form = this.fb.nonNullable.group(
    {
      current_password: ['', Validators.required],
      new_password: ['', [Validators.required, strongPasswordValidator(() => this.email())]],
      confirm: ['', Validators.required],
    },
    { validators: sameValueValidator('new_password', 'confirm') },
  );

  constructor() {
    this.form.valueChanges.subscribe(() => this.serverErrors.set({}));
  }

  protected bad(name: 'current_password' | 'new_password' | 'confirm'): boolean {
    const c = this.form.controls[name];
    return !!this.serverErrors()[name] || (c.invalid && (c.touched || this.submitted()));
  }

  protected submit(): void {
    this.submitted.set(true);
    this.error.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { current_password, new_password } = this.form.getRawValue();
    if (current_password === new_password) {
      this.serverErrors.set({
        new_password: 'Le nouveau mot de passe doit être différent de l’actuel.',
      });
      return;
    }
    this.saving.set(true);
    this.auth.changePassword(current_password, new_password).subscribe({
      next: () => {
        this.saving.set(false);
        this.form.reset();
        this.toast.show('Mot de passe modifié.');
        this.leave();
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        this.error.set(e);
        const fields: Record<string, string> = {};
        for (const [k, v] of Object.entries(e.fieldErrors())) {
          if (k === 'current_password' || k === 'new_password') fields[k] = v.join(' ');
        }
        this.serverErrors.set(fields);
      },
    });
  }

  /** Retour à la page demandée au départ (interne à l'administration), sinon au premier module autorisé. */
  private leave(): void {
    const next = this.next();
    const safe =
      next &&
      next.startsWith('/admin') &&
      !next.startsWith('/admin/mot-de-passe') &&
      !next.startsWith('/admin/login');
    const fallback = NAV.find((n) => this.auth.can(n.cap))?.path ?? '/admin';
    this.router.navigateByUrl(safe ? next! : fallback, { replaceUrl: true });
  }

  protected back(): void {
    this.leave();
  }

  protected logout(): void {
    this.auth.logout().subscribe({ complete: () => this.router.navigate(['/admin/login']) });
  }
}
