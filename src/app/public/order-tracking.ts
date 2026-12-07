import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiError } from '../core/api/api-error';
import { OrderConfirmation, OrderTracking } from '../core/models/api.models';
import { OrderService } from '../core/services/public-api.service';
import { StateView } from '../shared/ui/state-view';
import { OrderView } from './order-view';

const REF = /^CMD-[A-Z0-9]{6,12}$/;

/**
 * Suivi détaillé (référence + téléphone). Le téléphone n'apparaît jamais dans l'URL ;
 * une référence seule ne donne accès qu'au suivi minimal sans données personnelles.
 */
@Component({
  selector: 'app-order-lookup',
  imports: [ReactiveFormsModule, OrderView],
  template: `
    <div class="container page">
      <h1 class="title">Suivre une commande</h1>
      <form class="panel form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <p class="muted small">
          Saisissez la référence reçue à la confirmation et le numéro de téléphone indiqué lors de
          la commande.
        </p>
        <div class="form-grid">
          <div class="field">
            <label for="ref">Référence de commande</label>
            <input
              id="ref"
              class="input num"
              formControlName="reference"
              placeholder="CMD-XXXXXXXX"
              autocapitalize="characters"
              [attr.aria-invalid]="bad('reference')"
            />
            @if (bad('reference')) {
              <p class="error">Format attendu : CMD- suivi de 8 caractères.</p>
            }
          </div>
          <div class="field">
            <label for="tel">Téléphone</label>
            <input
              id="tel"
              class="input"
              type="tel"
              inputmode="tel"
              formControlName="phone"
              autocomplete="tel"
              [attr.aria-invalid]="bad('phone')"
            />
            @if (bad('phone')) {
              <p class="error">Indiquez le numéro utilisé pour la commande.</p>
            }
          </div>
        </div>
        @if (error(); as e) {
          <p class="notice notice-error" role="alert">
            {{
              e.status === 404
                ? 'Aucune commande ne correspond à cette référence et à ce numéro.'
                : e.message
            }}
          </p>
        }
        <button type="submit" class="btn btn-primary" [disabled]="loading()">
          @if (loading()) {
            <span class="spinner" aria-hidden="true"></span> Recherche…
          } @else {
            Afficher la commande
          }
        </button>
      </form>
      @if (order(); as o) {
        <h2 class="found">
          Commande <span class="num">{{ o.public_reference }}</span>
        </h2>
        <app-order-view [order]="o" />
      }
    </div>
  `,
  styles: `
    .title {
      font-size: var(--fs-2xl);
    }
    .form {
      display: grid;
      gap: 1rem;
      max-width: 720px;
      margin-bottom: 2rem;
    }
    .form .btn {
      justify-self: start;
    }
    .error {
      color: var(--danger);
      font-weight: 600;
      font-size: var(--fs-sm);
      margin: 0;
    }
    .found {
      font-size: var(--fs-xl);
    }
  `,
})
export class OrderLookupPage {
  private orders = inject(OrderService);
  private fb = inject(FormBuilder);
  protected loading = signal(false);
  protected error = signal<ApiError | null>(null);
  protected order = signal<OrderConfirmation | null>(null);
  private tried = signal(false);

  protected form = this.fb.nonNullable.group({
    reference: ['', [Validators.required, Validators.pattern(REF)]],
    phone: ['', [Validators.required, Validators.minLength(8)]],
  });

  constructor() {
    this.form.controls.reference.valueChanges.subscribe((v) => {
      const up = v.toUpperCase().trim();
      if (up !== v) this.form.controls.reference.setValue(up, { emitEvent: false });
    });
  }

  protected bad(name: 'reference' | 'phone'): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || this.tried());
  }

  protected submit(): void {
    this.tried.set(true);
    if (this.form.invalid) return;
    const { reference, phone } = this.form.getRawValue();
    this.loading.set(true);
    this.error.set(null);
    this.order.set(null);
    this.orders.lookup(reference, phone.trim()).subscribe({
      next: (o) => {
        this.order.set(o);
        this.loading.set(false);
      },
      error: (e: ApiError) => {
        this.error.set(e);
        this.loading.set(false);
      },
    });
  }
}

@Component({
  selector: 'app-order-track',
  imports: [RouterLink, OrderView, StateView],
  template: `
    <div class="container page">
      <h1 class="title">
        Commande <span class="num">{{ reference() }}</span>
      </h1>
      <app-state
        [loading]="loading()"
        [error]="error()?.status === 404 ? null : error()"
        (retry)="fetch()"
      >
        @if (error()?.status === 404) {
          <p class="notice notice-warn">Aucune commande ne correspond à cette référence.</p>
        } @else if (order(); as o) {
          <app-order-view [order]="o" [showCodeHint]="true" />
        }
        <p class="more">
          <a routerLink="/suivi">{{
            order()?.fulfillment_method === 'delivery'
              ? 'Afficher l’adresse et le contact du livreur avec mon numéro de téléphone'
              : 'Afficher le code de retrait avec mon numéro de téléphone'
          }}</a>
        </p>
      </app-state>
    </div>
  `,
  styles: `
    .title {
      font-size: var(--fs-2xl);
    }
    .more {
      margin-top: 1.5rem;
      font-weight: 600;
    }
  `,
})
export class OrderTrackPage {
  readonly reference = input.required<string>();
  private orders = inject(OrderService);
  protected order = signal<OrderTracking | null>(null);
  protected loading = signal(true);
  protected error = signal<ApiError | null>(null);

  constructor() {
    effect(() => {
      this.reference();
      untracked(() => this.fetch());
    });
  }

  fetch(): void {
    this.loading.set(true);
    this.error.set(null);
    this.orders.track(this.reference()).subscribe({
      next: (o) => {
        this.order.set(o);
        this.loading.set(false);
      },
      error: (e: ApiError) => {
        this.error.set(e);
        this.loading.set(false);
      },
    });
  }
}
