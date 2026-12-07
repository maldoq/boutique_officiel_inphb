import { Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { environment } from '../../environments/environment';
import { ConfirmService } from '../shared/ui/confirm';
import { resetDemoData } from './demo-api.interceptor';

/**
 * Bandeau affiché sur toutes les pages en mode démonstration : les données sont fictives
 * et aucune commande n'est transmise à la Boutique.
 */
@Component({
  selector: 'app-demo-banner',
  imports: [RouterLink],
  template: `
    @if (enabled) {
      <div class="demo" role="note">
        <div class="inner" [class.container]="variant() === 'public'">
          <strong>Mode démonstration</strong>
          <span class="txt">Données fictives, aucune commande n’est transmise à la Boutique.</span>
          @if (variant() === 'public') {
            <span class="try">
              Simuler un scan :
              <a routerLink="/q/CENTREPOLO">Box Hall Centre</a>
              <a routerLink="/q/ESAPOLO22">Box ESA</a>
              <a routerLink="/q/SUDTEE">QR inactif</a>
            </span>
          }
          <button type="button" class="reset" (click)="reset()">Réinitialiser</button>
        </div>
      </div>
    }
  `,
  styles: `
    .demo {
      background: var(--orange-soft);
      color: var(--orange-ink);
      border-bottom: 1px solid #f7d4ad;
      font-size: var(--fs-xs);
    }
    .inner {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem 0.875rem;
      align-items: center;
      padding-block: 0.4rem;
      padding-inline: 1rem;
    }
    .inner.container {
      padding-inline: clamp(1rem, 4vw, 2rem);
    }
    strong {
      font-weight: 800;
    }
    .try {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 0.25rem 0.625rem;
    }
    a {
      color: var(--orange-ink);
      font-weight: 700;
    }
    .reset {
      margin-left: auto;
      background: none;
      border: 0;
      padding: 0;
      font: inherit;
      font-weight: 700;
      color: var(--orange-ink);
      text-decoration: underline;
      text-underline-offset: 3px;
      cursor: pointer;
    }
    @media (max-width: 640px) {
      .txt {
        display: none;
      }
    }
  `,
})
export class DemoBanner {
  readonly variant = input<'public' | 'admin'>('public');
  protected enabled = environment.demoData;
  private confirm = inject(ConfirmService);

  protected async reset(): Promise<void> {
    const ok = await this.confirm.ask(
      'Réinitialiser la démonstration ?',
      'Les commandes, stocks et QR modifiés dans ce navigateur reviendront à leur état initial.',
      'Réinitialiser',
      true,
    );
    if (!ok) return;
    resetDemoData();
    try {
      localStorage.removeItem('inphb.cart.v1');
      sessionStorage.clear();
    } catch {
      /* stockage indisponible */
    }
    location.assign('/');
  }
}
