import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiError } from '../../core/api/api-error';
import { CustomerAuthService, CustomerOffer } from '../../core/customer/customer-auth';
import { CartStore } from '../../core/services/cart.store';
import { AppConfigService } from '../../core/services/public-api.service';
import { FrDatePipe, XofPipe, formatXof } from '../../shared/ui/format';
import { StateView } from '../../shared/ui/state-view';
import { ToastService } from '../../shared/ui/toast';

/** Navigation commune de l'espace client. */
@Component({
  selector: 'app-account-nav',
  imports: [RouterLink],
  template: `
    <nav class="acc-nav" aria-label="Espace client">
      <a routerLink="/compte" [class.on]="active() === 'compte'">Mon compte</a>
      <a routerLink="/commandes" [class.on]="active() === 'commandes'">Mes commandes</a>
      <a routerLink="/compte/avantages" [class.on]="active() === 'avantages'">Mes avantages</a>
      @if (reviewsOn()) {
        <a routerLink="/compte/avis" [class.on]="active() === 'avis'">Mes avis</a>
      }
    </nav>
  `,
  styles: `
    .acc-nav {
      display: flex;
      gap: 0.5rem;
      flex-wrap: wrap;
      margin-bottom: 1.5rem;
    }
    a {
      padding: 0.5rem 0.875rem;
      border: 1.5px solid var(--line);
      border-radius: 999px;
      color: var(--ink);
      text-decoration: none;
      font-weight: 700;
      font-size: var(--fs-sm);
    }
    a:hover {
      border-color: var(--green);
    }
    a.on {
      background: var(--green);
      border-color: var(--green);
      color: var(--white);
    }
  `,
})
export class AccountNav {
  readonly active = input<'compte' | 'commandes' | 'avantages' | 'avis'>('compte');
  private config = inject(AppConfigService);
  protected reviewsOn = computed(() => this.config.current()?.features.reviews === true);
}

@Component({
  selector: 'app-offers',
  imports: [XofPipe, FrDatePipe, StateView, AccountNav],
  template: `
    <div class="container page">
      <h1>Mes avantages</h1>
      <app-account-nav active="avantages" />
      <p class="muted intro">
        Les codes marqués « Membres » sont réservés aux clients connectés : ils ne fonctionnent pas
        lors d’une commande sans compte.
      </p>
      <app-state
        [loading]="loading()"
        [error]="error()"
        [empty]="offers().length === 0"
        emptyText="Aucun avantage n’est proposé pour le moment."
        (retry)="load()"
      >
        <ul class="offers">
          @for (o of offers(); track o.code) {
            <li class="offer" [class]="'offer ' + o.state">
              <div class="value" aria-hidden="true">
                {{ o.discount_type === 'percent' ? '−' + o.value + ' %' : '−' + money(o.value) }}
              </div>
              <div class="body">
                <div class="row">
                  <strong>{{ o.label }}</strong>
                  @if (o.exclusive) {
                    <span class="badge badge-plain badge-green">Membres</span>
                  }
                </div>
                <p class="small muted">
                  @if (o.min_subtotal_xof) {
                    Dès {{ o.min_subtotal_xof | xof }} d’achats.
                  }
                  @if (o.max_discount_xof && o.discount_type === 'percent') {
                    Remise plafonnée à {{ o.max_discount_xof | xof }}.
                  }
                  @if (o.valid_until) {
                    Valable jusqu’au {{ o.valid_until | frDate: false }}.
                  }
                </p>
                @if (o.progress; as pr) {
                  <div
                    class="bar"
                    role="progressbar"
                    [attr.aria-valuenow]="pr.done"
                    aria-valuemin="0"
                    [attr.aria-valuemax]="pr.required"
                    [attr.aria-label]="'Progression : ' + pr.done + ' sur ' + pr.required"
                  >
                    <span [style.width.%]="(pr.done / pr.required) * 100"></span>
                  </div>
                }
                @if (o.message) {
                  <p class="small state-msg">{{ o.message }}</p>
                }
              </div>
              <div class="action">
                @switch (o.state) {
                  @case ('available') {
                    <span class="code num">{{ o.code }}</span>
                    <button type="button" class="btn btn-primary btn-sm" (click)="use(o)">
                      {{ cart.promoCode() === o.code ? 'Code dans le panier' : 'Utiliser' }}
                    </button>
                  }
                  @case ('used') {
                    <span class="badge badge-grey">Déjà utilisé</span>
                  }
                  @case ('locked') {
                    <span class="badge badge-orange">À débloquer</span>
                  }
                  @default {
                    <span class="badge badge-grey">Non éligible</span>
                  }
                }
              </div>
            </li>
          }
        </ul>
      </app-state>
    </div>
  `,
  styles: `
    h1 {
      font-size: var(--fs-2xl);
    }
    .intro {
      margin: -0.5rem 0 1.25rem;
      max-width: 70ch;
    }
    .offers {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 0.75rem;
    }
    .offer {
      display: grid;
      grid-template-columns: 110px minmax(0, 1fr) auto;
      gap: 1rem;
      align-items: center;
      padding: 1rem;
      border: 1.5px dashed var(--line-strong);
      border-radius: var(--r-md);
    }
    .offer.available {
      border-color: var(--green);
      border-style: solid;
    }
    .offer.used,
    .offer.not_eligible {
      opacity: 0.7;
    }
    .value {
      font-size: 1.5rem;
      font-weight: 800;
      color: var(--green-strong);
      text-align: center;
    }
    .offer.locked .value {
      color: var(--orange-ink);
    }
    .body p {
      margin: 0.25rem 0 0;
    }
    .action {
      display: grid;
      gap: 0.375rem;
      justify-items: end;
    }
    .code {
      font-weight: 800;
      letter-spacing: 0.08em;
      padding: 0.25rem 0.5rem;
      border: 1.5px dashed var(--green);
      border-radius: var(--r-sm);
    }
    .bar {
      height: 8px;
      border-radius: 999px;
      background: var(--surface);
      overflow: hidden;
      margin-top: 0.5rem;
      max-width: 320px;
    }
    .bar span {
      display: block;
      height: 100%;
      background: var(--orange);
    }
    .state-msg {
      color: var(--orange-ink);
    }
    @media (max-width: 640px) {
      .offer {
        grid-template-columns: minmax(0, 1fr);
      }
      .value {
        text-align: left;
      }
      .action {
        justify-items: start;
      }
    }
  `,
})
export class OffersPage {
  private auth = inject(CustomerAuthService);
  protected cart = inject(CartStore);
  private toast = inject(ToastService);
  protected offers = signal<CustomerOffer[]>([]);
  protected loading = signal(true);
  protected error = signal<ApiError | null>(null);

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    const order = { available: 0, locked: 1, not_eligible: 2, used: 3 };
    this.auth.offers().subscribe({
      next: (o) => {
        this.offers.set([...o].sort((a, b) => order[a.state] - order[b.state]));
        this.loading.set(false);
      },
      error: (e: ApiError) => {
        this.error.set(e);
        this.loading.set(false);
      },
    });
  }

  protected money(v: number): string {
    return formatXof(v);
  }

  /** Le code est préparé dans le panier ; le serveur le vérifie à la prochaine validation. */
  protected use(o: CustomerOffer): void {
    this.cart.applyPromo(o.code);
    this.toast.show(
      this.cart.isEmpty()
        ? `Code ${o.code} enregistré : il s’appliquera à votre prochain panier.`
        : `Code ${o.code} ajouté à votre panier.`,
    );
  }
}
