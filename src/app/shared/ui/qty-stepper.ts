import { Component, input, output } from '@angular/core';

/** Sélecteur de quantité : jamais nulle, négative ou au-delà du maximum connu. */
@Component({
  selector: 'app-qty-stepper',
  template: `
    <div class="stepper" role="group" [attr.aria-label]="label()">
      <button
        type="button"
        class="step"
        (click)="set(value() - 1)"
        [disabled]="disabled() || value() <= min()"
        aria-label="Diminuer la quantité"
      >
        −
      </button>
      <input
        class="val num"
        type="number"
        inputmode="numeric"
        [min]="min()"
        [max]="max()"
        [value]="value()"
        [disabled]="disabled()"
        [attr.aria-label]="label()"
        (change)="onInput($event)"
      />
      <button
        type="button"
        class="step"
        (click)="set(value() + 1)"
        [disabled]="disabled() || value() >= max()"
        aria-label="Augmenter la quantité"
      >
        +
      </button>
    </div>
  `,
  styles: `
    .stepper {
      display: inline-flex;
      align-items: stretch;
      border: 1.5px solid var(--line-strong);
      border-radius: var(--r-sm);
      background: var(--white);
    }
    .step {
      width: 44px;
      min-height: 44px;
      border: 0;
      background: none;
      font: inherit;
      font-size: 1.25rem;
      font-weight: 700;
      color: var(--green);
      cursor: pointer;
    }
    .step:hover:not(:disabled) {
      background: var(--green-soft);
    }
    .step:disabled {
      color: var(--line-strong);
      cursor: not-allowed;
    }
    .val {
      width: 3rem;
      border: 0;
      border-inline: 1px solid var(--line);
      text-align: center;
      font: inherit;
      font-weight: 700;
      -moz-appearance: textfield;
    }
    .val::-webkit-inner-spin-button,
    .val::-webkit-outer-spin-button {
      -webkit-appearance: none;
      margin: 0;
    }
    .val:focus {
      outline: 2px solid var(--green);
      outline-offset: -2px;
    }
  `,
})
export class QtyStepper {
  readonly value = input.required<number>();
  readonly min = input(1);
  readonly max = input(10);
  readonly disabled = input(false);
  readonly label = input('Quantité');
  readonly valueChange = output<number>();

  protected set(v: number): void {
    const clamped = Math.min(Math.max(Math.floor(v), this.min()), Math.max(this.min(), this.max()));
    if (clamped !== this.value()) this.valueChange.emit(clamped);
  }

  protected onInput(e: Event): void {
    const el = e.target as HTMLInputElement;
    const n = Number(el.value);
    if (!Number.isFinite(n)) {
      el.value = String(this.value());
      return;
    }
    this.set(n);
    el.value = String(
      Math.min(Math.max(Math.floor(n), this.min()), Math.max(this.min(), this.max())),
    );
  }
}
