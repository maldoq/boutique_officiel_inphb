import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormControl,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
} from '@angular/forms';
import { startWith } from 'rxjs';

/**
 * Règles reprises des validateurs Django par défaut (longueur minimale, pas uniquement des
 * chiffres, pas trop proche de l'e-mail). Elles guident la saisie ; le serveur reste juge
 * et peut refuser un mot de passe trop courant.
 */
export function passwordRules(
  value: string,
  email = '',
): { id: string; label: string; ok: boolean }[] {
  const local = email.split('@')[0]?.toLowerCase() ?? '';
  return [
    { id: 'len', label: 'Au moins 8 caractères', ok: value.length >= 8 },
    {
      id: 'digits',
      label: 'Pas uniquement des chiffres',
      ok: value.length > 0 && !/^\d+$/.test(value),
    },
    {
      id: 'email',
      label: 'Différent de votre adresse e-mail',
      ok: value.length > 0 && (local.length < 3 || !value.toLowerCase().includes(local)),
    },
  ];
}

export function strongPasswordValidator(email: () => string = () => ''): ValidatorFn {
  return (c: AbstractControl): ValidationErrors | null => {
    const v = String(c.value ?? '');
    if (!v) return null; // « required » s'en charge
    return passwordRules(v, email()).every((r) => r.ok) ? null : { weakPassword: true };
  };
}

/** Validateur de groupe : le champ de confirmation doit être identique. */
export function sameValueValidator(a: string, b: string): ValidatorFn {
  return (g: AbstractControl): ValidationErrors | null => {
    const x = g.get(a)?.value;
    const y = g.get(b)?.value;
    return x && y && x !== y ? { mismatch: true } : null;
  };
}

@Component({
  selector: 'app-password-input',
  imports: [ReactiveFormsModule],
  template: `
    <div class="field">
      <label [for]="inputId()">{{ label() }}</label>
      <div class="wrap">
        <input
          class="input"
          [id]="inputId()"
          [type]="visible() ? 'text' : 'password'"
          [formControl]="control()"
          [attr.autocomplete]="autocomplete()"
          [attr.aria-invalid]="invalid() || null"
          [attr.aria-describedby]="describedBy()"
          spellcheck="false"
          autocapitalize="off"
        />
        <button
          type="button"
          class="toggle"
          (click)="visible.set(!visible())"
          [attr.aria-pressed]="visible()"
          [attr.aria-controls]="inputId()"
        >
          {{ visible() ? 'Masquer' : 'Afficher' }}
        </button>
      </div>
      @if (showRules()) {
        <ul class="rules" [id]="inputId() + '-rules'" aria-label="Règles du mot de passe">
          @for (r of rules(); track r.id) {
            <li [class.ok]="r.ok">
              <span class="mark" aria-hidden="true">{{ r.ok ? '✓' : '•' }}</span>
              {{ r.label
              }}<span class="sr-only">{{ r.ok ? ' : respecté' : ' : non respecté' }}</span>
            </li>
          }
        </ul>
      }
      @if (invalid() && (errorText() || serverError())) {
        <p class="error" [id]="inputId() + '-error'">{{ serverError() || errorText() }}</p>
      }
    </div>
  `,
  styles: `
    .wrap {
      position: relative;
    }
    .wrap .input {
      padding-right: 5.5rem;
    }
    .toggle {
      position: absolute;
      right: 4px;
      top: 50%;
      transform: translateY(-50%);
      min-height: 36px;
      padding: 0 0.75rem;
      border: 0;
      border-radius: var(--r-sm);
      background: none;
      color: var(--green);
      font: inherit;
      font-size: var(--fs-sm);
      font-weight: 700;
      cursor: pointer;
    }
    .toggle:hover {
      background: var(--green-soft);
    }
    .rules {
      list-style: none;
      margin: 0.25rem 0 0;
      padding: 0;
      display: grid;
      gap: 0.125rem;
      font-size: var(--fs-xs);
      color: var(--muted);
    }
    .rules li.ok {
      color: var(--green-strong);
    }
    .mark {
      display: inline-block;
      width: 1rem;
      font-weight: 800;
    }
  `,
})
export class PasswordInput {
  readonly control = input.required<FormControl<string>>();
  readonly inputId = input.required<string>();
  readonly label = input('Mot de passe');
  readonly autocomplete = input<'current-password' | 'new-password'>('current-password');
  readonly showRules = input(false);
  readonly email = input('');
  /** Le formulaire parent indique quand afficher l'erreur (champ touché ou envoi tenté). */
  readonly invalid = input(false);
  readonly errorText = input('');
  readonly serverError = input<string | undefined>(undefined);

  private destroyRef = inject(DestroyRef);
  protected visible = signal(false);
  private value = signal('');

  protected rules = computed(() => passwordRules(this.value(), this.email()));
  protected describedBy = computed(
    () =>
      [
        this.showRules() ? `${this.inputId()}-rules` : '',
        this.invalid() ? `${this.inputId()}-error` : '',
      ]
        .filter(Boolean)
        .join(' ') || null,
  );

  ngOnInit(): void {
    // Suivi de la saisie pour mettre à jour les règles en direct.
    const c = this.control();
    c.valueChanges
      .pipe(startWith(c.value), takeUntilDestroyed(this.destroyRef))
      .subscribe((v) => this.value.set(v ?? ''));
  }
}
