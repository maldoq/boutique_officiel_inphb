import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { environment } from '../../environments/environment';
import { ApiError } from '../core/api/api-error';
import { AttributionStore } from '../core/services/cart.store';
import { QrService } from '../core/services/public-api.service';

const ANDROID_APP = 'ci.inphb.boutique_inphb';
/** Délai laissé à l'application pour s'ouvrir avant de continuer sur le site. */
const APP_DELAY_MS = 1200;

/** Lien d'ouverture de l'application, avec retour au site (?web=1) si elle n'est pas installée. */
export function appLink(code: string, page: string, userAgent: string): string | null {
  // Les navigateurs intégrés aux autres applications (« ; wv ») ne savent pas ouvrir ces liens.
  if (!/Android.*(Chrome|Firefox)\/|Android.*Gecko\//.test(userAgent) || /; wv\)/.test(userAgent))
    return null;
  const fallback = encodeURIComponent(`${page}?web=1`);
  return `intent://q/${encodeURIComponent(code)}#Intent;scheme=inphb;package=${ANDROID_APP};S.browser_fallback_url=${fallback};end`;
}

/**
 * Point d'entrée des QR imprimés : https://<domaine>/q/<code>.
 * Le serveur valide le code, enregistre le scan (horodatage serveur) et renvoie
 * la destination : fiche de l'article, ou boutique pour le QR d'une box. Aucune attribution n'est
 * fabriquée côté client. Sur Android, l'application est essayée d'abord : c'est alors elle qui
 * résout le code, pour que le scan ne soit compté qu'une fois.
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
                Ce code ne correspond à aucune vitrine de la Boutique INP-HB. Vérifiez que vous avez
                scanné l’étiquette d’une vitrine officielle.
              </p>
            }
            @default {
              <h1>Impossible d’ouvrir la boutique</h1>
              <p class="muted">{{ e.message }}</p>
              <button type="button" class="btn btn-secondary" (click)="resolve()">Réessayer</button>
            }
          }
          <a routerLink="/boutique" class="btn btn-primary">Parcourir la boutique</a>
        </div>
      } @else {
        <div class="card" role="status" aria-live="polite">
          <span class="spinner big" aria-hidden="true"></span>
          <p>Ouverture de la boutique…</p>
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
  /** ?web=1 : l'application n'est pas installée, on reste sur le site. */
  readonly web = input<string | undefined>();
  private qr = inject(QrService);
  private attribution = inject(AttributionStore);
  private router = inject(Router);
  protected error = signal<ApiError | null>(null);

  constructor() {
    effect(() => {
      this.code();
      untracked(() => this.open());
    });
  }

  private open(): void {
    const link =
      this.web() || environment.demoData
        ? null
        : appLink(this.code(), location.origin + location.pathname, navigator.userAgent);
    if (!link) return this.resolve();
    location.href = link;
    setTimeout(() => {
      // Page encore visible : l'application ne s'est pas ouverte.
      if (document.visibilityState === 'visible') this.resolve();
    }, APP_DELAY_MS);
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
            : r.product
              ? `/produits/${encodeURIComponent(r.product.slug)}?src=${encodeURIComponent(r.qr_code)}`
              : '/boutique';
        this.router.navigateByUrl(path, { replaceUrl: true });
      },
      error: (e: ApiError) => this.error.set(e),
    });
  }
}
