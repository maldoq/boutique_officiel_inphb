import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AddressInput, AddressKind, CustomerAddress } from '../../core/customer/customer-auth';
import { AppConfigService } from '../../core/services/public-api.service';

const LABELS_CAMPUS = ['Ma chambre', 'Mon bureau', 'Bibliothèque'];
const LABELS_CITY = ['Maison', 'Travail', 'Famille'];
const ROOM = /^[A-Z]{1,3}-?[0-9]{1,4}[A-Z]?$/;

/** Résumé d'une adresse saisie (avant enregistrement), sur une ligne. */
export function addressSummary(a: AddressInput, placeName = ''): string {
  if (a.kind === 'campus') {
    return [a.room_code ? `Chambre ${a.room_code}` : '', placeName, 'Campus INP-HB']
      .filter(Boolean)
      .join(', ');
  }
  const text = [a.address_line, a.district, a.city].filter(Boolean).join(', ');
  return a.landmark ? `${text} — ${a.landmark}` : text;
}

/**
 * Adresse précise : sur le campus (chambre ou lieu de remise) ou en ville (ville, quartier, repère).
 * Utilisée à l'inscription et dans « Mes adresses ». Validation alignée sur le serveur.
 */
@Component({
  selector: 'app-address-form',
  imports: [FormsModule],
  template: `
    <form class="addr" (ngSubmit)="submit()" novalidate>
      @if (allowCampus()) {
        <div class="kinds" role="radiogroup" aria-label="Type d’adresse">
          <label class="kind" [class.on]="m.kind === 'campus'">
            <input
              type="radio"
              name="kind"
              value="campus"
              [(ngModel)]="m.kind"
              (change)="kindChanged()"
            />
            <span class="ico" aria-hidden="true">🎓</span>
            <span
              ><strong>Sur le campus</strong><small>Chambre, bureau ou lieu de remise</small></span
            >
          </label>
          <label class="kind" [class.on]="m.kind === 'city'">
            <input
              type="radio"
              name="kind"
              value="city"
              [(ngModel)]="m.kind"
              (change)="kindChanged()"
            />
            <span class="ico" aria-hidden="true">🏙️</span>
            <span><strong>En ville</strong><small>Domicile, travail, famille…</small></span>
          </label>
        </div>
      }

      <div class="field">
        <label [for]="uid + 'label'">Nom de l’adresse</label>
        <input
          [id]="uid + 'label'"
          class="input"
          name="label"
          maxlength="40"
          [(ngModel)]="m.label"
          [attr.aria-invalid]="err('label') ? true : null"
        />
        <div class="sugg">
          @for (s of suggestions(); track s) {
            <button type="button" class="chip" [class.on]="m.label === s" (click)="m.label = s">
              {{ s }}
            </button>
          }
        </div>
        @if (err('label'); as e) {
          <p class="error">{{ e }}</p>
        }
      </div>

      @if (m.kind === 'campus') {
        <div class="form-grid">
          <div class="field">
            <label [for]="uid + 'room'"
              >Chambre / bureau <span class="muted">(ex. G72)</span></label
            >
            <input
              [id]="uid + 'room'"
              class="input"
              name="room"
              maxlength="12"
              autocomplete="off"
              [(ngModel)]="m.room_code"
              [attr.aria-invalid]="err('room_code') ? true : null"
            />
          </div>
          @if (places().length) {
            <div class="field">
              <label [for]="uid + 'place'">Ou lieu de remise</label>
              <select [id]="uid + 'place'" class="select" name="place" [(ngModel)]="m.campus_place">
                <option [ngValue]="null">— Aucun —</option>
                @for (p of places(); track p.id) {
                  <option [ngValue]="p.id">{{ p.name }}</option>
                }
              </select>
            </div>
          }
        </div>
        @if (err('room_code'); as e) {
          <p class="error">{{ e }}</p>
        }
      } @else {
        <div class="form-grid">
          <div class="field">
            <label [for]="uid + 'city'">Ville</label>
            <input
              [id]="uid + 'city'"
              class="input"
              name="city"
              maxlength="80"
              autocomplete="address-level2"
              list="ci-cities"
              [(ngModel)]="m.city"
              [attr.aria-invalid]="err('city') ? true : null"
            />
            <datalist id="ci-cities">
              @for (c of cities; track c) {
                <option [value]="c"></option>
              }
            </datalist>
            @if (err('city'); as e) {
              <p class="error">{{ e }}</p>
            }
          </div>
          <div class="field">
            <label [for]="uid + 'district'">Commune / quartier</label>
            <input
              [id]="uid + 'district'"
              class="input"
              name="district"
              maxlength="120"
              placeholder="Ex. Cocody Angré, Habitat…"
              [(ngModel)]="m.district"
            />
          </div>
        </div>
        <div class="field">
          <label [for]="uid + 'line'"
            >Rue, immeuble, porte <span class="muted">(facultatif)</span></label
          >
          <input
            [id]="uid + 'line'"
            class="input"
            name="line"
            maxlength="255"
            autocomplete="address-line1"
            [(ngModel)]="m.address_line"
          />
        </div>
        <div class="field">
          <label [for]="uid + 'landmark'">Point de repère</label>
          <input
            [id]="uid + 'landmark'"
            class="input"
            name="landmark"
            maxlength="255"
            placeholder="Ex. derrière la pharmacie du Lac, portail bleu"
            [(ngModel)]="m.landmark"
            [attr.aria-invalid]="err('landmark') ? true : null"
          />
          <span class="hint">Le repère guide le livreur mieux que le nom de la rue.</span>
          @if (err('landmark'); as e) {
            <p class="error">{{ e }}</p>
          }
        </div>
      }

      <details class="more" [open]="!!m.instructions || !!m.recipient_name">
        <summary>Destinataire et instructions <span class="muted">(facultatif)</span></summary>
        <div class="form-grid">
          <div class="field">
            <label [for]="uid + 'rname'">Destinataire</label>
            <input
              [id]="uid + 'rname'"
              class="input"
              name="rname"
              maxlength="160"
              placeholder="Vous, par défaut"
              [(ngModel)]="m.recipient_name"
            />
          </div>
          <div class="field">
            <label [for]="uid + 'rphone'">Son téléphone</label>
            <input
              [id]="uid + 'rphone'"
              class="input"
              type="tel"
              name="rphone"
              maxlength="30"
              placeholder="+225 07 00 00 00 00"
              [(ngModel)]="m.recipient_phone"
              [attr.aria-invalid]="err('recipient_phone') ? true : null"
            />
            @if (err('recipient_phone'); as e) {
              <p class="error">{{ e }}</p>
            }
          </div>
        </div>
        <div class="field">
          <label [for]="uid + 'instr'">Instructions au livreur</label>
          <textarea
            [id]="uid + 'instr'"
            class="textarea"
            name="instr"
            rows="2"
            maxlength="300"
            placeholder="Ex. appeler en arrivant, sonner deux fois…"
            [(ngModel)]="m.instructions"
          ></textarea>
        </div>
      </details>

      <label class="check">
        <input type="checkbox" name="def" [(ngModel)]="m.is_default" />
        <span>Adresse principale (proposée en premier à la commande)</span>
      </label>

      <div class="actions">
        <button type="submit" class="btn btn-primary btn-sm" [disabled]="busy()">
          {{ submitLabel() }}
        </button>
        <button type="button" class="btn btn-ghost btn-sm" (click)="cancelled.emit()">
          Annuler
        </button>
      </div>
    </form>
  `,
  styles: `
    .addr {
      display: grid;
      gap: 0.875rem;
    }
    .kinds {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 0.5rem;
    }
    .kind {
      position: relative;
      display: flex;
      gap: 0.625rem;
      align-items: center;
      padding: 0.75rem;
      border: 1.5px solid var(--line-strong);
      border-radius: var(--r-md);
      cursor: pointer;
      transition:
        border-color 0.15s,
        background 0.15s;
    }
    .kind input {
      position: absolute;
      opacity: 0;
    }
    .kind:has(input:focus-visible) {
      outline: 3px solid var(--orange);
      outline-offset: 2px;
    }
    .kind.on {
      border-color: var(--green);
      background: var(--green-soft);
    }
    .kind small {
      display: block;
      color: var(--muted);
      font-size: var(--fs-xs);
    }
    .ico {
      font-size: 1.375rem;
    }
    .sugg {
      display: flex;
      gap: 0.375rem;
      flex-wrap: wrap;
    }
    .chip {
      border: 1.5px solid var(--line);
      background: var(--white);
      border-radius: 999px;
      padding: 0.25rem 0.75rem;
      font: inherit;
      font-size: var(--fs-xs);
      font-weight: 700;
      cursor: pointer;
      color: var(--ink);
    }
    .chip.on {
      border-color: var(--green);
      color: var(--green);
      background: var(--green-soft);
    }
    .more summary {
      cursor: pointer;
      font-weight: 700;
      font-size: var(--fs-sm);
      color: var(--green);
      margin-bottom: 0.5rem;
    }
    .more[open] summary {
      margin-bottom: 0.75rem;
    }
    .error {
      color: var(--danger);
      font-size: var(--fs-sm);
      font-weight: 600;
      margin: 0;
    }
    .actions {
      display: flex;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
    @media (max-width: 480px) {
      .kinds {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class AddressForm implements OnInit {
  /** Campus proposé seulement aux étudiants et au personnel. */
  readonly allowCampus = input(false);
  readonly initial = input<CustomerAddress | AddressInput | null>(null);
  readonly busy = input(false);
  readonly submitLabel = input('Enregistrer l’adresse');
  /** Erreurs renvoyées par le serveur, par champ. */
  readonly serverErrors = input<Record<string, string>>({});
  readonly saved = output<AddressInput>();
  readonly cancelled = output<void>();

  private config = inject(AppConfigService);
  protected readonly uid = `a${Math.random().toString(36).slice(2, 7)}-`;
  protected readonly cities = [
    'Yamoussoukro',
    'Abidjan',
    'Bouaké',
    'Daloa',
    'San-Pédro',
    'Korhogo',
    'Man',
    'Gagnoa',
  ];
  protected m: Required<Omit<AddressInput, 'zone'>> & { zone: number | null } = {
    label: '',
    kind: 'city',
    zone: null,
    recipient_name: '',
    recipient_phone: '',
    room_code: '',
    campus_place: null,
    city: 'Yamoussoukro',
    district: '',
    address_line: '',
    landmark: '',
    instructions: '',
    is_default: false,
  };
  private local = signal<Record<string, string>>({});
  private kind = signal<AddressKind>('city');

  protected places = computed(() => {
    const zones = this.config.current()?.delivery_zones ?? [];
    return zones.filter((z) => z.kind === 'campus').flatMap((z) => z.places ?? []);
  });
  protected suggestions = computed(() => (this.kind() === 'campus' ? LABELS_CAMPUS : LABELS_CITY));

  ngOnInit(): void {
    const i = this.initial();
    if (i) {
      this.m = {
        ...this.m,
        ...Object.fromEntries(Object.entries(i).filter(([, v]) => v !== undefined)),
      } as typeof this.m;
    } else if (this.allowCampus()) {
      this.m.kind = 'campus';
      this.m.city = '';
    }
    if (!this.allowCampus() && this.m.kind === 'campus' && !i) this.m.kind = 'city';
    this.kind.set(this.m.kind);
  }

  protected kindChanged(): void {
    this.kind.set(this.m.kind);
    this.local.set({});
    if (this.m.kind === 'city' && !this.m.city) this.m.city = 'Yamoussoukro';
  }

  protected err(field: string): string | undefined {
    return this.local()[field] ?? this.serverErrors()[field];
  }

  protected submit(): void {
    const m = this.m;
    const errors: Record<string, string> = {};
    m.label = m.label.trim().replace(/\s+/g, ' ');
    if (!m.label) errors['label'] = 'Donnez un nom à cette adresse (ex. Maison, Ma chambre).';
    if (m.kind === 'campus') {
      m.room_code = m.room_code.replace(/\s+/g, '').toUpperCase();
      if (!m.room_code && m.campus_place === null)
        errors['room_code'] = 'Indiquez votre chambre (ex. G72) ou choisissez un lieu de remise.';
      else if (m.room_code && !ROOM.test(m.room_code))
        errors['room_code'] = 'Numéro de chambre attendu, ex. G72, B-104 ou H12A.';
    } else {
      if (!m.city.trim()) errors['city'] = 'Indiquez la ville.';
      if (![m.district, m.address_line, m.landmark].some((v) => v.trim()))
        errors['landmark'] =
          'Précisez au moins le quartier, la rue ou un point de repère pour guider le livreur.';
    }
    this.local.set(errors);
    if (Object.keys(errors).length) return;
    const campus = m.kind === 'campus';
    this.saved.emit({
      label: m.label,
      kind: m.kind,
      zone: m.zone,
      recipient_name: m.recipient_name.trim(),
      recipient_phone: m.recipient_phone.trim(),
      room_code: campus ? m.room_code : '',
      campus_place: campus ? m.campus_place : null,
      city: campus ? '' : m.city.trim(),
      district: campus ? '' : m.district.trim(),
      address_line: campus ? '' : m.address_line.trim(),
      landmark: campus ? '' : m.landmark.trim(),
      instructions: m.instructions.trim(),
      is_default: m.is_default,
    });
  }
}
