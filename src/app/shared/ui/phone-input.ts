import { Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/** Pays proposés : Côte d'Ivoire d'abord, puis la sous-région, puis le reste du monde. */
export interface PhoneCountry {
  iso: string;
  name: string;
  dial: string;
  flag: string;
  /** Exemple de numéro national, affiché en indication. */
  sample: string;
  /** Le 0 initial fait partie du numéro international (Côte d'Ivoire, Italie). */
  keepZero?: boolean;
}

export const PHONE_COUNTRIES: PhoneCountry[] = [
  {
    iso: 'CI',
    name: 'Côte d’Ivoire',
    dial: '225',
    flag: '🇨🇮',
    sample: '07 00 00 00 00',
    keepZero: true,
  },
  { iso: 'BF', name: 'Burkina Faso', dial: '226', flag: '🇧🇫', sample: '70 12 34 56' },
  { iso: 'ML', name: 'Mali', dial: '223', flag: '🇲🇱', sample: '65 01 23 45' },
  { iso: 'SN', name: 'Sénégal', dial: '221', flag: '🇸🇳', sample: '77 123 45 67' },
  { iso: 'GN', name: 'Guinée', dial: '224', flag: '🇬🇳', sample: '601 12 34 56' },
  { iso: 'GH', name: 'Ghana', dial: '233', flag: '🇬🇭', sample: '24 123 4567' },
  { iso: 'LR', name: 'Liberia', dial: '231', flag: '🇱🇷', sample: '77 012 3456' },
  { iso: 'TG', name: 'Togo', dial: '228', flag: '🇹🇬', sample: '90 11 22 33' },
  { iso: 'BJ', name: 'Bénin', dial: '229', flag: '🇧🇯', sample: '01 90 01 12 34', keepZero: true },
  { iso: 'NE', name: 'Niger', dial: '227', flag: '🇳🇪', sample: '93 12 34 56' },
  { iso: 'NG', name: 'Nigeria', dial: '234', flag: '🇳🇬', sample: '802 123 4567' },
  { iso: 'CM', name: 'Cameroun', dial: '237', flag: '🇨🇲', sample: '6 71 23 45 67' },
  { iso: 'GA', name: 'Gabon', dial: '241', flag: '🇬🇦', sample: '06 03 12 34', keepZero: true },
  { iso: 'CG', name: 'Congo', dial: '242', flag: '🇨🇬', sample: '06 123 4567', keepZero: true },
  { iso: 'CD', name: 'RD Congo', dial: '243', flag: '🇨🇩', sample: '991 234 567' },
  { iso: 'MA', name: 'Maroc', dial: '212', flag: '🇲🇦', sample: '6 50 12 34 56' },
  { iso: 'TN', name: 'Tunisie', dial: '216', flag: '🇹🇳', sample: '20 123 456' },
  { iso: 'FR', name: 'France', dial: '33', flag: '🇫🇷', sample: '6 12 34 56 78' },
  { iso: 'BE', name: 'Belgique', dial: '32', flag: '🇧🇪', sample: '470 12 34 56' },
  { iso: 'CH', name: 'Suisse', dial: '41', flag: '🇨🇭', sample: '78 123 45 67' },
  { iso: 'DE', name: 'Allemagne', dial: '49', flag: '🇩🇪', sample: '1512 3456789' },
  { iso: 'IT', name: 'Italie', dial: '39', flag: '🇮🇹', sample: '312 345 6789' },
  { iso: 'ES', name: 'Espagne', dial: '34', flag: '🇪🇸', sample: '612 34 56 78' },
  { iso: 'GB', name: 'Royaume-Uni', dial: '44', flag: '🇬🇧', sample: '7400 123456' },
  { iso: 'CA', name: 'Canada', dial: '1', flag: '🇨🇦', sample: '514 555 0199' },
  { iso: 'US', name: 'États-Unis', dial: '1', flag: '🇺🇸', sample: '201 555 0123' },
  { iso: 'CN', name: 'Chine', dial: '86', flag: '🇨🇳', sample: '131 2345 6789' },
  { iso: 'LB', name: 'Liban', dial: '961', flag: '🇱🇧', sample: '71 123 456' },
];

const SEPARATORS = /[\s.\-()/]/g;

/** Numéro international complet (+indicatif…) à partir du pays et du numéro saisi. */
export function composePhone(country: PhoneCountry, national: string): string {
  let digits = national.replace(SEPARATORS, '');
  if (!digits) return '';
  if (digits.startsWith('+')) return digits; // indicatif saisi à la main : prioritaire
  if (digits.startsWith('00')) return '+' + digits.slice(2);
  if (digits.startsWith(country.dial) && digits.length > country.dial.length + 6)
    return '+' + digits; // « 33612… » saisi avec l'indicatif sans « + »
  if (!country.keepZero) digits = digits.replace(/^0/, '');
  return `+${country.dial}${digits}`;
}

/** Retrouve le pays et le numéro national d'un numéro enregistré (E.164). */
export function splitPhone(value: string): { country: PhoneCountry; national: string } {
  const clean = (value || '').replace(SEPARATORS, '');
  if (clean.startsWith('+')) {
    const match = [...PHONE_COUNTRIES]
      .sort((a, b) => b.dial.length - a.dial.length)
      .find((c) => clean.slice(1).startsWith(c.dial));
    if (match) return { country: match, national: clean.slice(1 + match.dial.length) };
  }
  return { country: PHONE_COUNTRIES[0], national: value || '' };
}

/** E.164 : 8 à 15 chiffres après « + » ; Côte d'Ivoire : exactement 10 chiffres après +225. */
export function intlPhoneValidator(): ValidatorFn {
  return (c: AbstractControl): ValidationErrors | null => {
    const v = String(c.value ?? '').replace(SEPARATORS, '');
    if (!v) return null;
    if (!/^\+[1-9]\d{7,14}$/.test(v)) return { phone: true };
    if (v.startsWith('+225') && v.length !== 14) return { phone: true };
    return null;
  };
}

/**
 * Téléphone international : choix du pays (indicatif) + numéro national.
 * Le contrôle reçoit le numéro complet (+225 0700000000, +33 612345678…), normalisé par le serveur.
 */
@Component({
  selector: 'app-phone-input',
  template: `
    <div class="field">
      <label [for]="inputId()">{{ label() }}</label>
      <div class="phone" [class.invalid]="invalid()">
        <label class="sr-only" [for]="inputId() + '-c'">Pays (indicatif)</label>
        <span class="cc">
          <span class="flag" aria-hidden="true">{{ country().flag }}</span>
          <span class="dial num" aria-hidden="true">+{{ country().dial }}</span>
          <select [id]="inputId() + '-c'" [value]="country().iso" (change)="pick($event)">
            @for (c of countries; track c.iso) {
              <option [value]="c.iso">{{ c.name }} (+{{ c.dial }})</option>
            }
          </select>
        </span>
        <input
          [id]="inputId()"
          type="tel"
          inputmode="tel"
          autocomplete="tel-national"
          [value]="national()"
          [placeholder]="country().sample"
          [attr.aria-invalid]="invalid() || null"
          [attr.aria-describedby]="inputId() + '-h'"
          (input)="type($event)"
          (blur)="control().markAsTouched()"
        />
      </div>
      <span class="hint" [id]="inputId() + '-h'">{{ hint() }}</span>
      @if (invalid()) {
        <p class="error" role="alert">
          {{
            serverError() ||
              (control().hasError('required')
                ? 'Indiquez votre numéro de téléphone.'
                : 'Numéro invalide pour ' + country().name + ' (ex. ' + country().sample + ').')
          }}
        </p>
      }
    </div>
  `,
  styles: `
    .phone {
      display: flex;
      align-items: stretch;
      min-height: 44px;
      border: 1.5px solid var(--line-strong);
      border-radius: var(--r-sm);
      background: var(--white);
      transition:
        border-color 0.15s,
        box-shadow 0.15s;
    }
    .phone:focus-within {
      border-color: var(--green);
      box-shadow: 0 0 0 3px rgba(6, 116, 58, 0.18);
    }
    .phone.invalid {
      border-color: var(--danger);
    }
    .cc {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
      padding: 0 0.625rem 0 0.75rem;
      border-right: 1.5px solid var(--line);
      background: var(--surface);
      border-radius: var(--r-sm) 0 0 var(--r-sm);
      font-weight: 700;
      white-space: nowrap;
    }
    .cc::after {
      content: '';
      width: 0.4rem;
      height: 0.4rem;
      border-right: 2px solid var(--muted);
      border-bottom: 2px solid var(--muted);
      transform: rotate(45deg) translateY(-2px);
      margin-left: 0.125rem;
    }
    .cc:has(select:focus-visible) {
      outline: 3px solid var(--orange);
      outline-offset: -3px;
    }
    .flag {
      font-size: 1.125rem;
      line-height: 1;
    }
    select {
      position: absolute;
      inset: 0;
      opacity: 0;
      cursor: pointer;
      width: 100%;
    }
    input {
      flex: 1;
      min-width: 0;
      border: 0;
      background: transparent;
      padding: 0.625rem 0.75rem;
      font: inherit;
      color: var(--ink);
      border-radius: 0 var(--r-sm) var(--r-sm) 0;
    }
    input:focus {
      outline: none;
    }
    .error {
      color: var(--danger);
      font-size: var(--fs-sm);
      font-weight: 600;
      margin: 0;
    }
  `,
})
export class PhoneInput implements OnInit {
  readonly control = input.required<FormControl<string>>();
  readonly inputId = input('phone');
  readonly label = input('Téléphone');
  readonly hint = input(
    'Tous les pays sont acceptés : choisissez l’indicatif puis saisissez le numéro.',
  );
  readonly showErrors = input(false);
  readonly serverError = input<string | undefined>(undefined);

  protected readonly countries = PHONE_COUNTRIES;
  protected country = signal(PHONE_COUNTRIES[0]);
  protected national = signal('');
  private touched = signal(false);
  private destroyRef = inject(DestroyRef);

  protected invalid = computed(
    () => !!this.serverError() || ((this.showErrors() || this.touched()) && this.control().invalid),
  );

  ngOnInit(): void {
    this.read(this.control().value);
    const ctl = this.control();
    ctl.events
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.touched.set(ctl.touched));
    // Valeur remplacée de l'extérieur (profil rechargé, réinitialisation) : on la relit.
    ctl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((v) => {
      if (v !== composePhone(this.country(), this.national())) this.read(v);
    });
  }

  private read(value: string): void {
    const { country, national } = splitPhone(value);
    this.country.set(country);
    this.national.set(national);
  }

  protected pick(e: Event): void {
    const iso = (e.target as HTMLSelectElement).value;
    this.country.set(PHONE_COUNTRIES.find((c) => c.iso === iso) ?? PHONE_COUNTRIES[0]);
    this.write();
  }

  protected type(e: Event): void {
    this.national.set((e.target as HTMLInputElement).value);
    this.write();
  }

  private write(): void {
    this.control().setValue(composePhone(this.country(), this.national()));
    this.control().markAsDirty();
  }
}
