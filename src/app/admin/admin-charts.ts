import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

/** Accent unique des graphiques (vert de la marque, ≥ 3:1 sur blanc). */
const ACCENT = '#06743a';
/** Teintes catégorielles validées (ordre fixe, jamais recyclées) : barre de répartition. */
export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17'];
const OTHER = '#b8c2bc';

export interface TrendPoint {
  date: string;
  value: number;
}

function niceMax(max: number): number {
  if (max <= 0) return 4;
  const pow = 10 ** Math.floor(Math.log10(max));
  for (const step of [1, 2, 2.5, 5, 10]) if (step * pow >= max) return step * pow;
  return 10 * pow;
}

function compact(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)} M`;
  if (n >= 10_000) return `${Math.round(n / 1000)} k`;
  return new Intl.NumberFormat('fr-FR').format(n);
}

const DAY_FMT = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const MONTH_FMT = new Intl.DateTimeFormat('fr-FR', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const dateLabel = (iso: string, unit: 'day' | 'month') =>
  (unit === 'day' ? DAY_FMT : MONTH_FMT).format(new Date(`${iso}T00:00:00Z`));

/**
 * Courbe d'une série dans le temps (aire légère + trait 2 px), réticule et info-bulle au survol,
 * flèches du clavier pour parcourir les jours ; tableau équivalent pour les lecteurs d'écran.
 */
@Component({
  selector: 'app-trend-chart',
  template: `
    <div class="wrap" [style.height.px]="height()">
      <svg
        [attr.viewBox]="'0 0 ' + width() + ' ' + height()"
        [attr.width]="width()"
        [attr.height]="height()"
        role="img"
        [attr.aria-label]="label()"
        tabindex="0"
        (pointermove)="hover($event)"
        (pointerleave)="active.set(null)"
        (keydown)="key($event)"
        (blur)="active.set(null)"
      >
        @for (t of ticks(); track t.value) {
          <line
            class="grid"
            [attr.x1]="padL"
            [attr.x2]="width() - padR"
            [attr.y1]="t.y"
            [attr.y2]="t.y"
          />
          <text class="tick" [attr.x]="padL - 8" [attr.y]="t.y + 4" text-anchor="end">
            {{ t.text }}
          </text>
        }
        @for (x of xLabels(); track x.i) {
          <text class="tick" [attr.x]="x.x" [attr.y]="height() - 6" [attr.text-anchor]="x.anchor">
            {{ x.text }}
          </text>
        }
        <path class="area" [attr.d]="areaPath()" [attr.fill]="accent" />
        <path class="line" [attr.d]="linePath()" [attr.stroke]="accent" />
        @if (activePoint(); as p) {
          <line
            class="cross"
            [attr.x1]="p.x"
            [attr.x2]="p.x"
            [attr.y1]="padT"
            [attr.y2]="baseY()"
          />
          <circle [attr.cx]="p.x" [attr.cy]="p.y" r="5" [attr.fill]="accent" class="dot" />
        }
      </svg>
      @if (activePoint(); as p) {
        <div class="tip" [style.left.px]="tipLeft(p.x)" role="status">
          <strong>{{ format()(p.value) }}</strong>
          <span>{{ p.day }}</span>
        </div>
      }
    </div>
    <div class="sr-only">
      <table>
        <caption>
          {{
            label()
          }}
        </caption>
        <tr>
          <th scope="col">{{ unit() === 'day' ? 'Jour' : 'Mois' }}</th>
          <th scope="col">Valeur</th>
        </tr>
        @for (p of points(); track p.date) {
          <tr>
            <td>{{ p.date }}</td>
            <td>{{ p.value }}</td>
          </tr>
        }
      </table>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .wrap {
      position: relative;
      width: 100%;
    }
    svg {
      display: block;
      overflow: visible;
      touch-action: pan-y;
    }
    svg:focus-visible {
      outline: 2px solid var(--green);
      outline-offset: 4px;
      border-radius: 4px;
    }
    .grid {
      stroke: #edf1ee;
      stroke-width: 1;
    }
    .tick {
      fill: var(--muted);
      font-size: 11px;
      font-variant-numeric: tabular-nums;
    }
    .area {
      opacity: 0.1;
    }
    .line {
      fill: none;
      stroke-width: 2;
      stroke-linejoin: round;
      stroke-linecap: round;
    }
    .cross {
      stroke: var(--line-strong);
      stroke-width: 1;
    }
    .dot {
      stroke: var(--white);
      stroke-width: 2;
    }
    .tip {
      position: absolute;
      top: 0;
      transform: translateX(-50%);
      background: var(--white);
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      box-shadow: 0 6px 16px rgba(21, 34, 27, 0.1);
      padding: 0.375rem 0.625rem;
      font-size: var(--fs-xs);
      display: grid;
      white-space: nowrap;
      pointer-events: none;
    }
    .tip strong {
      font-size: var(--fs-sm);
    }
    .tip span {
      color: var(--muted);
    }
  `,
})
export class TrendChart {
  readonly points = input.required<TrendPoint[]>();
  readonly label = input('Évolution');
  readonly format = input<(v: number) => string>((v) => new Intl.NumberFormat('fr-FR').format(v));
  readonly height = input(220);
  /** month : chaque point est un mois (date = premier jour du mois). */
  readonly unit = input<'day' | 'month'>('day');

  protected accent = ACCENT;
  protected padL = 44;
  protected padR = 12;
  protected padT = 12;
  private padB = 26;
  protected width = signal(600);
  protected active = signal<number | null>(null);

  constructor() {
    const host = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
    const observer = new ResizeObserver(([entry]) =>
      this.width.set(Math.max(240, Math.floor(entry.contentRect.width))),
    );
    afterNextRender(() => observer.observe(host));
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }

  protected baseY = computed(() => this.height() - this.padB);
  private max = computed(() => niceMax(Math.max(0, ...this.points().map((p) => p.value))));
  private x = (i: number) => {
    const n = this.points().length;
    const span = this.width() - this.padL - this.padR;
    return this.padL + (n <= 1 ? span / 2 : (i / (n - 1)) * span);
  };
  private y = (v: number) => this.baseY() - (v / this.max()) * (this.baseY() - this.padT);

  protected coords = computed(() =>
    this.points().map((p, i) => ({
      ...p,
      x: this.x(i),
      y: this.y(p.value),
      day: dateLabel(p.date, this.unit()),
    })),
  );
  protected linePath = computed(() =>
    this.coords()
      .map((c, i) => `${i ? 'L' : 'M'}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(''),
  );
  protected areaPath = computed(() => {
    const c = this.coords();
    if (!c.length) return '';
    return `${this.linePath()}L${c[c.length - 1].x.toFixed(1)},${this.baseY()}L${c[0].x.toFixed(1)},${this.baseY()}Z`;
  });
  protected ticks = computed(() =>
    [0, 0.5, 1].map((f) => {
      const value = this.max() * f;
      return { value, y: this.y(value), text: compact(value) };
    }),
  );
  protected xLabels = computed(() => {
    const c = this.coords();
    if (!c.length) return [];
    const picks =
      c.length > 2 ? [0, Math.floor((c.length - 1) / 2), c.length - 1] : [0, c.length - 1];
    return [...new Set(picks)].map((i, k, all) => ({
      i,
      x: c[i].x,
      text: c[i].day,
      anchor: k === 0 ? 'start' : k === all.length - 1 ? 'end' : 'middle',
    }));
  });
  protected activePoint = computed(() => {
    const i = this.active();
    return i === null ? null : (this.coords()[i] ?? null);
  });

  protected hover(event: PointerEvent): void {
    const svg = event.currentTarget as SVGElement;
    const px = event.clientX - svg.getBoundingClientRect().left;
    const c = this.coords();
    if (!c.length) return;
    let best = 0;
    for (let i = 1; i < c.length; i++)
      if (Math.abs(c[i].x - px) < Math.abs(c[best].x - px)) best = i;
    this.active.set(best);
  }

  protected key(event: KeyboardEvent): void {
    const n = this.coords().length;
    if (!n) return;
    const current = this.active() ?? n - 1;
    if (event.key === 'ArrowLeft') this.active.set(Math.max(0, current - 1));
    else if (event.key === 'ArrowRight') this.active.set(Math.min(n - 1, current + 1));
    else if (event.key === 'Home') this.active.set(0);
    else if (event.key === 'End') this.active.set(n - 1);
    else return;
    event.preventDefault();
  }

  protected tipLeft(x: number): number {
    return Math.min(Math.max(x, 60), this.width() - 60);
  }
}

/** Mini-courbe d'une tuile de chiffre clé (tendance, sans axe). */
@Component({
  selector: 'app-sparkline',
  template: `<div class="spark" aria-hidden="true">
    <svg viewBox="0 0 100 28" preserveAspectRatio="none">
      <path
        [attr.d]="path()"
        fill="none"
        stroke="#b8c2bc"
        stroke-width="1.5"
        vector-effect="non-scaling-stroke"
      />
    </svg>
    @if (last(); as l) {
      <span class="end" [style.left.%]="l.x" [style.top.%]="(l.y / 28) * 100"></span>
    }
  </div>`,
  styles: `
    .spark {
      position: relative;
      height: 28px;
    }
    svg {
      display: block;
      width: 100%;
      height: 28px;
      overflow: visible;
    }
    .end {
      position: absolute;
      width: 6px;
      height: 6px;
      margin: -3px 0 0 -3px;
      border-radius: 50%;
      background: #06743a;
      box-shadow: 0 0 0 2px var(--white);
    }
  `,
})
export class Sparkline {
  readonly values = input.required<number[]>();
  private pts = computed(() => {
    const v = this.values();
    const max = Math.max(1, ...v);
    return v.map((n, i) => ({
      x: v.length > 1 ? (i / (v.length - 1)) * 100 : 50,
      y: 26 - (n / max) * 24,
    }));
  });
  protected path = computed(() =>
    this.pts()
      .map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(''),
  );
  protected last = computed(() => this.pts().at(-1) ?? null);
}

export interface Part {
  label: string;
  value: number;
}

/**
 * Barre de répartition : un tout découpé en parts (≤ 6, le reste regroupé en « Autres »),
 * part affichée dans le bloc quand elle tient, légende des noms et chiffres au survol.
 */
@Component({
  selector: 'app-split-bar',
  template: `
    @if (total() === 0) {
      <p class="small muted">{{ emptyText() }}</p>
    } @else {
      <div class="bar" role="img" [attr.aria-label]="aria()">
        @for (p of parts(); track p.label) {
          <span
            class="seg"
            [style.flex-grow]="p.value"
            [style.background]="p.color"
            [style.color]="p.ink"
            [attr.title]="p.label + ' : ' + p.value + ' (' + p.share + ' %)'"
            >{{ p.share >= 12 ? p.share + ' %' : '' }}</span
          >
        }
      </div>
      <ul class="legend">
        @for (p of parts(); track p.label) {
          <li>
            <span class="sw" [style.background]="p.color" aria-hidden="true"></span>
            {{ p.label }} <span class="muted">{{ p.value }}</span>
          </li>
        }
      </ul>
    }
  `,
  styles: `
    .bar {
      display: flex;
      gap: 2px;
      height: 28px;
    }
    .seg {
      min-width: 4px;
      border-radius: 4px;
      font-size: 11px;
      font-weight: 600;
      line-height: 28px;
      padding-left: 6px;
      white-space: nowrap;
      overflow: hidden;
    }
    .legend {
      list-style: none;
      display: flex;
      flex-wrap: wrap;
      gap: 0.375rem 1rem;
      margin: 0.75rem 0 0;
      padding: 0;
      font-size: var(--fs-sm);
    }
    .legend li {
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
    }
    .sw {
      width: 10px;
      height: 10px;
      border-radius: 3px;
    }
  `,
})
export class SplitBar {
  readonly items = input.required<Part[]>();
  readonly emptyText = input('Aucune donnée sur la période.');
  protected total = computed(() => this.items().reduce((s, p) => s + p.value, 0));
  protected parts = computed(() => {
    const nonZero = this.items().filter((p) => p.value > 0);
    const head = nonZero.length > 6 ? nonZero.slice(0, 5) : nonZero;
    const rest = nonZero.length > 6 ? nonZero.slice(5).reduce((s, p) => s + p.value, 0) : 0;
    const total = this.total() || 1;
    const rows = head.map((p, i) => ({ ...p, color: SERIES[i] }));
    if (rest) rows.push({ label: 'Autres', value: rest, color: OTHER });
    // Texte dans le bloc : blanc sur les teintes foncées, encre sur les claires.
    return rows.map((p) => ({
      ...p,
      share: Math.round((p.value / total) * 100),
      ink: ['#257de0', '#008a17'].includes(p.color) ? '#ffffff' : '#15221b',
    }));
  });
  protected aria = computed(() =>
    this.parts()
      .map((p) => `${p.label} ${p.value} (${p.share} %)`)
      .join(', '),
  );
}
