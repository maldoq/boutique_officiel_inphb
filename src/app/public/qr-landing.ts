import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiError } from '../core/api/api-error';
import { AttributionStore } from '../core/services/cart.store';
import { QrService } from '../core/services/public-api.service';

/**
 * Point d'entrée des QR imprimés : https://<domaine>/q/<code>.
 * Le serveur valide le code, enregistre le scan (horodatage serveur) et renvoie
 * la destination. Aucune attribution n'est fabriquée côté client.
 */
@Component({
  selector: 'app-qr-landing',
  imports: [RouterLink],
  template: `
    <div class="container page wrap">
      @if (error(); as e) {
        <div class="card">
          @switch (e.code) {
            @case ('qr_inactive') {
              <h1>Ce QR code n’est plus actif</h1>
              <p class="muted">
                Le produit de cette vitrine a peut-être changé. Vous pouvez le retrouver dans la
                boutique en ligne.
              </p>
            }
            @case ('qr_not_found') {
              <h1>QR code non reconnu</h1>
              <p class="muted">
                Ce code ne correspond à aucun produit de la Boutique INP-HB. Vérifiez que vous avez
                scanné l’étiquette d’une vitrine officielle.
              </p>
            }
            @default {
              <h1>Impossible d’ouvrir le produit</h1>
              <p class="muted">{{ e.message }}</p>
              <button type="button" class="btn btn-secondary" (click)="resolve()">Réessayer</button>
            }
          }
          <a routerLink="/boutique" class="btn btn-primary">Parcourir la boutique</a>
        </div>
      } @else {
        <div class="card" role="status" aria-live="polite">
          <span class="spinner big" aria-hidden="true"></span>
          <p>Ouverture du produit…</p>
        </div>
      }
    </div>
  `,
  styles: `
    .wrap {
      display: grid;
      place-items: center;
    }
    .card {
      max-width: 480px;
      text-align: center;
      display: grid;
      gap: 1rem;
      justify-items: center;
      padding: 2rem;
    }
    h1 {
      font-size: var(--fs-2xl);
      margin: 0;
    }
    p {
      margin: 0;
    }
    .big {
      width: 2rem;
      height: 2rem;
      color: var(--green);
    }
  `,
})
export class QrLandingPage {
  readonly code = input.required<string>();
  private qr = inject(QrService);
  private attribution = inject(AttributionStore);
  private router = inject(Router);
  protected error = signal<ApiError | null>(null);

  constructor() {
    effect(() => {
      this.code();
      untracked(() => this.resolve());
    });
  }

  resolve(): void {
    this.error.set(null);
    const code = this.code();
    this.qr.resolve(code).subscribe({
      next: (r) => {
        this.attribution.remember(r.attribution, r.box.label);
        // N'accepter qu'un chemin interne (pas de redirection ouverte vers un autre site).
        const path =
          r.redirect_path?.startsWith('/') && !r.redirect_path.startsWith('//')
            ? r.redirect_path
            : `/produits/${encodeURIComponent(r.product.slug)}?src=${encodeURIComponent(r.qr_code)}`;
        this.router.navigateByUrl(path, { replaceUrl: true });
      },
      error: (e: ApiError) => this.error.set(e),
    });
  }
}
