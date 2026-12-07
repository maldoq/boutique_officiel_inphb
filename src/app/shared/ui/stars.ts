import { Component, computed, input, model } from '@angular/core';

const STAR = 'M10 1.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.6 7.7l5.8-.8z';

export function formatRating(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : value.toFixed(1).replace('.', ',');
}

/** Note en étoiles, lecture seule (remplissage partiel : 4,3 → 4 étoiles et un tiers). */
@Component({
  selector: 'app-stars',
  template: `
    <span class="stars" [style.--size.px]="size()" role="img" [attr.aria-label]="label()">
      <span class="row empty" aria-hidden="true">
        @for (i of five; track i) {
          <svg viewBox="0 0 20 20"><path [attr.d]="star" /></svg>
        }
      </span>
      <span class="row full" aria-hidden="true" [style.width.%]="percent()">
        @for (i of five; track i) {
          <svg viewBox="0 0 20 20"><path [attr.d]="star" /></svg>
        }
      </span>
    </span>
  `,
  styles: `
    :host {
      display: inline-flex;
      vertical-align: middle;
    }
    .stars {
      position: relative;
      display: inline-block;
      line-height: 0;
    }
    .row {
      display: inline-flex;
      gap: 1px;
      white-space: nowrap;
    }
    .full {
      position: absolute;
      inset: 0 auto 0 0;
      overflow: hidden;
    }
    svg {
      width: var(--size);
      height: var(--size);
      flex: none;
    }
    .empty path {
      fill: var(--line-strong);
    }
    .full path {
      fill: var(--orange);
    }
  `,
})
export class Stars {
  readonly value = input<number | null>(null);
  readonly size = input(16);
  protected readonly star = STAR;
  protected readonly five = [1, 2, 3, 4, 5];
  protected percent = computed(() => Math.max(0, Math.min(5, this.value() ?? 0)) * 20);
  protected label = computed(() => `Note : ${formatRating(this.value())} sur 5`);
}

const WORDS = ['', 'Très décevant', 'Décevant', 'Correct', 'Bien', 'Excellent'];

/** Choix de la note : 5 boutons radio stylés en étoiles (clavier : flèches, comme un groupe radio). */
@Component({
  selector: 'app-star-input',
  template: `
    <fieldset class="pick">
      <legend class="field-label">{{ legend() }}</legend>
      <div class="opts" (mouseleave)="hover = 0">
        @for (i of five; track i) {
          <label class="opt" (mouseenter)="hover = i" [class.lit]="(hover || value()) >= i">
            <input
              type="radio"
              [name]="name()"
              [value]="i"
              [checked]="value() === i"
              (change)="value.set(i)"
            />
            <svg viewBox="0 0 20 20" aria-hidden="true"><path [attr.d]="star" /></svg>
            <span class="sr-only">{{ i }} sur 5 — {{ words[i] }}</span>
          </label>
        }
        <span class="word small" aria-hidden="true">{{ words[hover || value()] }}</span>
      </div>
    </fieldset>
  `,
  styles: `
    .pick {
      border: 0;
      margin: 0;
      padding: 0;
    }
    .opts {
      display: flex;
      align-items: center;
      gap: 0.125rem;
    }
    .opt {
      position: relative;
      cursor: pointer;
      padding: 0.25rem;
      border-radius: var(--r-sm);
    }
    .opt input {
      position: absolute;
      opacity: 0;
      inset: 0;
      margin: 0;
      cursor: pointer;
    }
    .opt:has(input:focus-visible) {
      outline: 3px solid var(--orange);
      outline-offset: 1px;
    }
    svg {
      width: 30px;
      height: 30px;
      display: block;
    }
    path {
      fill: var(--line-strong);
      transition: fill 0.12s;
    }
    .lit path {
      fill: var(--orange);
    }
    .word {
      margin-left: 0.5rem;
      font-weight: 700;
      color: var(--muted);
    }
  `,
})
export class StarInput {
  readonly value = model(0);
  readonly name = input('rating');
  readonly legend = input('Votre note');
  protected hover = 0;
  protected readonly star = STAR;
  protected readonly five = [1, 2, 3, 4, 5];
  protected readonly words = WORDS;
}
