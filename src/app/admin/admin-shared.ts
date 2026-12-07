import { Component, ElementRef, computed, inject, input, output, signal } from '@angular/core';

/** AAAA-MM-JJ à l'heure de Côte d'Ivoire (UTC+0, sans heure d'été). */
export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Période par défaut de l'API : 30 derniers jours, bornes incluses. */
export function defaultPeriod(): { date_from: string; date_to: string } {
  const to = new Date();
  const from = new Date(to.getTime() - 29 * 86400000);
  return { date_from: isoDate(from), date_to: isoDate(to) };
}

export interface Period {
  date_from: string;
  date_to: string;
}

const DAY_MS = 86400000;
const PRESETS = [7, 30, 90] as const;

/** Sélecteur de période : 7 / 30 / 90 jours en un clic, dates libres dans un petit menu. */
@Component({
  selector: 'app-period',
  template: `
    <div class="period">
      <div class="seg" role="group" aria-label="Période">
        @for (d of presets; track d) {
          <button
            type="button"
            [class.on]="active() === d"
            [attr.aria-pressed]="active() === d"
            (click)="last(d)"
          >
            {{ d }} j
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
  protected active = computed<number | 'custom'>(() => {
    const { date_from, date_to } = this.value();
    if (date_to !== isoDate(new Date())) return 'custom';
    const days = Math.round((Date.parse(date_to) - Date.parse(date_from)) / DAY_MS) + 1;
    return (PRESETS as readonly number[]).includes(days) ? days : 'custom';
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

  protected last(days: number): void {
    const to = new Date();
    this.open.set(false);
    this.changed.emit({
      date_from: isoDate(new Date(to.getTime() - (days - 1) * DAY_MS)),
      date_to: isoDate(to),
    });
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
      grid-template-columns: minmax(130px, 1.6fr) 1.4fr auto;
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

/** Libellé lisible pour un objet ou une chaîne renvoyée par l'API (box, produit, QR…). */
export function refLabel(
  v: unknown,
  key: 'code' | 'name' | 'label' | 'public_reference' = 'code',
): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  const o = v as Record<string, unknown>;
  return String(o[key] ?? o['code'] ?? o['name'] ?? o['label'] ?? '—');
}
