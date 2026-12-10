import { Component, ElementRef, computed, inject, input, output, signal } from '@angular/core';

/** AAAA-MM-JJ à l'heure de Côte d'Ivoire (UTC+0, sans heure d'été). */
export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

const DAY_MS = 86400000;
const PRESETS = [
  { id: 'week', label: '1 semaine' },
  { id: 'month', label: '1 mois' },
  { id: 'year', label: '1 année' },
] as const;
type Preset = (typeof PRESETS)[number]['id'];

/** Période glissante jusqu'à aujourd'hui inclus (1 mois le 8 décembre : du 9 novembre au 8 décembre). */
export function presetPeriod(preset: Preset, today = new Date()): Period {
  const [y, m, d] = [today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()];
  const monthsBack = { week: 0, month: 1, year: 12 }[preset];
  // Fin de mois : le 31 mars, « il y a un mois » est le 28 (ou 29) février, pas le 3 mars.
  const lastDay = new Date(Date.UTC(y, m - monthsBack + 1, 0)).getUTCDate();
  const start = monthsBack
    ? Date.UTC(y, m - monthsBack, Math.min(d, lastDay)) + DAY_MS
    : today.getTime() - 6 * DAY_MS;
  return { date_from: isoDate(new Date(start)), date_to: isoDate(today) };
}

/** Un mois : période par défaut du tableau de bord. */
export const defaultPeriod = (): Period => presetPeriod('month');

export interface Period {
  date_from: string;
  date_to: string;
}

/** Sélecteur de période : 1 semaine, 1 mois ou 1 année en un clic, dates libres dans un petit menu. */
@Component({
  selector: 'app-period',
  template: `
    <div class="period">
      <div class="seg" role="group" aria-label="Période">
        @for (p of presets; track p.id) {
          <button
            type="button"
            [class.on]="active() === p.id"
            [attr.aria-pressed]="active() === p.id"
            (click)="last(p.id)"
          >
            {{ p.label }}
          </button>
        }
        <button
          type="button"
          class="custom"
          [class.on]="active() === 'custom'"
          [attr.aria-pressed]="active() === 'custom'"
          [attr.aria-expanded]="open()"
          (click)="open.set(!open())"
        >
          <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
            <path
              d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"
              fill="none"
              stroke="currentColor"
              stroke-width="1.75"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          {{ active() === 'custom' ? range() : 'Dates' }}
        </button>
      </div>

      @if (open()) {
        <form
          class="pop"
          aria-label="Choisir des dates"
          (submit)="$event.preventDefault(); apply(from.value, to.value)"
        >
          <label
            >Du
            <input
              #from
              class="input"
              type="date"
              [value]="value().date_from"
              [max]="value().date_to"
            />
          </label>
          <label
            >Au
            <input
              #to
              class="input"
              type="date"
              [value]="value().date_to"
              [min]="value().date_from"
            />
          </label>
          <div class="pop-actions">
            <button type="button" class="btn btn-ghost btn-sm" (click)="open.set(false)">
              Annuler
            </button>
            <button type="submit" class="btn btn-primary btn-sm">Appliquer</button>
          </div>
        </form>
      }
    </div>
  `,
  styles: `
    .period {
      position: relative;
    }
    .seg {
      display: inline-flex;
      padding: 3px;
      gap: 2px;
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: 10px;
    }
    .seg button {
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
      border: 0;
      background: none;
      border-radius: 7px;
      padding: 0.375rem 0.75rem;
      font: inherit;
      font-size: var(--fs-sm);
      color: var(--muted);
      cursor: pointer;
      white-space: nowrap;
    }
    .seg button:hover {
      color: var(--ink);
    }
    .seg button.on {
      background: var(--white);
      color: var(--ink);
      font-weight: 600;
      box-shadow: 0 1px 2px rgba(21, 34, 27, 0.1);
    }
    .seg button:focus-visible {
      outline: 2px solid var(--green);
      outline-offset: 1px;
    }
    .pop {
      position: absolute;
      right: 0;
      top: calc(100% + 0.5rem);
      z-index: 30;
      width: 17rem;
      display: grid;
      gap: 0.75rem;
      padding: 1rem;
      background: var(--white);
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      box-shadow: 0 12px 32px rgba(21, 34, 27, 0.12);
    }
    .pop label {
      display: grid;
      gap: 0.25rem;
      font-size: var(--fs-sm);
      color: var(--muted);
    }
    .pop .input {
      width: 100%;
    }
    .pop-actions {
      display: flex;
      justify-content: flex-end;
      gap: 0.5rem;
    }
    @media (max-width: 480px) {
      :host {
        display: block;
        width: 100%;
      }
      .seg {
        display: flex;
      }
      .seg button {
        flex: 1 1 auto;
        justify-content: center;
        min-height: 40px;
        padding-inline: 0.375rem;
      }
      .pop {
        left: 0;
        width: auto;
      }
    }
  `,
  host: {
    '(document:keydown.escape)': 'open.set(false)',
    '(document:click)': 'closeOutside($event)',
  },
})
export class PeriodPicker {
  readonly value = input.required<Period>();
  readonly changed = output<Period>();
  protected readonly presets = PRESETS;
  protected open = signal(false);
  private host = inject(ElementRef<HTMLElement>);

  /** Préréglage correspondant à la période affichée, sinon « custom ». */
  protected active = computed<Preset | 'custom'>(() => {
    const { date_from, date_to } = this.value();
    const match = PRESETS.find((p) => {
      const period = presetPeriod(p.id);
      return period.date_from === date_from && period.date_to === date_to;
    });
    return match?.id ?? 'custom';
  });

  protected range = computed(() => {
    const fmt = (iso: string) => iso.slice(8, 10) + '/' + iso.slice(5, 7);
    return `${fmt(this.value().date_from)} – ${fmt(this.value().date_to)}`;
  });

  protected closeOutside(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) {
      this.open.set(false);
    }
  }

  protected apply(from: string, to: string): void {
    if (!from || !to || from > to) return;
    this.open.set(false);
    this.changed.emit({ date_from: from, date_to: to });
  }

  protected last(preset: Preset): void {
    this.open.set(false);
    this.changed.emit(presetPeriod(preset));
  }
}

export interface BarItem {
  label: string;
  value: number;
  display?: string;
}

/** Barres horizontales simples ; uniquement des valeurs renvoyées par l'API. */
@Component({
  selector: 'app-bars',
  template: `
    @if (items().length === 0) {
      <p class="small muted">{{ emptyText() }}</p>
    } @else {
      <ul class="bars">
        @for (i of items(); track i.label) {
          <li>
            <span class="lbl">{{ i.label }}</span>
            <span class="track" aria-hidden="true"
              ><span class="fill" [style.width.%]="max() ? (i.value / max()) * 100 : 0"></span
            ></span>
            <span class="val num">{{ i.display ?? i.value }}</span>
          </li>
        }
      </ul>
    }
  `,
  styles: `
    .bars {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 0.5rem;
    }
    li {
      display: grid;
      grid-template-columns: minmax(130px, 1.6fr) minmax(0, 1.4fr) auto;
      gap: 0.75rem;
      align-items: center;
      font-size: var(--fs-sm);
    }
    .lbl {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .track {
      height: 6px;
      background: #edf1ee;
      border-radius: 3px;
      overflow: hidden;
    }
    .fill {
      display: block;
      height: 100%;
      background: var(--green);
      border-radius: 3px;
    }
    .val {
      font-weight: 600;
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class Bars {
  readonly items = input.required<BarItem[]>();
  readonly emptyText = input('Aucune donnée sur la période.');
  protected max = computed(() => Math.max(0, ...this.items().map((i) => i.value)));
}
