import { Component, computed, input, output } from '@angular/core';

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

@Component({
  selector: 'app-period',
  template: `
    <form class="period" (submit)="$event.preventDefault(); apply(from.value, to.value)">
      <div class="field">
        <label [for]="id + '-from'">Du</label>
        <input
          #from
          [id]="id + '-from'"
          class="input"
          type="date"
          [value]="value().date_from"
          [max]="value().date_to"
        />
      </div>
      <div class="field">
        <label [for]="id + '-to'">Au</label>
        <input
          #to
          [id]="id + '-to'"
          class="input"
          type="date"
          [value]="value().date_to"
          [min]="value().date_from"
        />
      </div>
      <button type="submit" class="btn btn-secondary btn-sm">Appliquer</button>
      <div class="quick" role="group" aria-label="Périodes rapides">
        <button type="button" class="link-btn small" (click)="last(7)">7 jours</button>
        <button type="button" class="link-btn small" (click)="last(30)">30 jours</button>
        <button type="button" class="link-btn small" (click)="last(90)">90 jours</button>
      </div>
    </form>
  `,
  styles: `
    .period {
      display: flex;
      gap: 0.75rem;
      align-items: flex-end;
      flex-wrap: wrap;
    }
    .input {
      min-height: 38px;
      width: auto;
    }
    .quick {
      display: flex;
      gap: 0.75rem;
      padding-bottom: 0.5rem;
    }
  `,
})
export class PeriodPicker {
  readonly value = input.required<Period>();
  readonly changed = output<Period>();
  protected id = `p${Math.random().toString(36).slice(2, 7)}`;

  protected apply(from: string, to: string): void {
    if (!from || !to || from > to) return;
    this.changed.emit({ date_from: from, date_to: to });
  }

  protected last(days: number): void {
    const to = new Date();
    this.changed.emit({
      date_from: isoDate(new Date(to.getTime() - (days - 1) * 86400000)),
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
      height: 8px;
      background: var(--surface);
      border-radius: 4px;
      overflow: hidden;
    }
    .fill {
      display: block;
      height: 100%;
      background: var(--green);
      border-radius: 4px;
    }
    .val {
      font-weight: 700;
      text-align: right;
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
