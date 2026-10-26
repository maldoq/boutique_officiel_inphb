import { Pipe, PipeTransform } from '@angular/core';

const XOF = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

/** Montants XOF entiers : 12000 → « 12 000 F CFA ». */
export function formatXof(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${XOF.format(value)}\u00a0F\u00a0CFA`;
}

@Pipe({ name: 'xof' })
export class XofPipe implements PipeTransform {
  transform(value: number | null | undefined): string {
    return formatXof(value);
  }
}

const DATE_TIME = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Africa/Abidjan',
});
const DATE = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'Africa/Abidjan' });

/** Dates serveur ISO 8601 affichées à l'heure de Côte d'Ivoire. */
@Pipe({ name: 'frDate' })
export class FrDatePipe implements PipeTransform {
  transform(value: string | null | undefined, withTime = true): string {
    if (!value) return '—';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '—';
    return (withTime ? DATE_TIME : DATE).format(d);
  }
}

/** Taux décimal (0.1667) → « 16,7 % » ; null → « — » (dénominateur nul). */
@Pipe({ name: 'rate' })
export class RatePipe implements PipeTransform {
  transform(value: number | null | undefined): string {
    if (value === null || value === undefined) return '—';
    return new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 1 }).format(
      value,
    );
  }
}
