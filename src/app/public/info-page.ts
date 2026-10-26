import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppConfigService } from '../core/services/public-api.service';

const TITLES: Record<string, string> = {
  'mentions-legales': 'Mentions légales',
  confidentialite: 'Politique de confidentialité',
  cgv: 'Conditions générales de vente',
  cgu: 'Conditions générales d’utilisation',
  cookies: 'Politique de cookies',
};

/**
 * Pages légales : leur texte est fourni par l'INP-HB via l'API (Phase 2, /pages/).
 * Aucun texte juridique n'est rédigé côté frontend (décision D12).
 */
@Component({
  selector: 'app-info-page',
  imports: [RouterLink],
  template: `
    <div class="container page narrow">
      <h1>{{ title() }}</h1>
      @if (published()?.url) {
        <p><a [href]="published()!.url" rel="noopener">Consulter le document publié</a></p>
      } @else {
        <div class="notice">
          <strong>Contenu en cours de validation</strong>
          <p>Ce texte sera publié par l’INP-HB. Pour toute question, contactez la Boutique.</p>
        </div>
      }
      <p><a routerLink="/">Retour à l’accueil</a></p>
    </div>
  `,
  styles: `
    .narrow {
      max-width: 760px;
    }
    h1 {
      font-size: var(--fs-2xl);
    }
  `,
})
export class InfoPage {
  readonly slug = input.required<string>();
  private config = inject(AppConfigService).current;
  protected title = computed(() => TITLES[this.slug()] ?? 'Information');
  protected published = computed(() =>
    this.config()?.legal_pages.find((p) => p.slug === this.slug()),
  );
}

@Component({
  selector: 'app-not-found',
  imports: [RouterLink],
  template: `
    <div class="container page center">
      <h1>Page introuvable</h1>
      <p class="muted">L’adresse demandée n’existe pas ou a été déplacée.</p>
      <div class="row">
        <a routerLink="/" class="btn btn-primary">Accueil</a
        ><a routerLink="/boutique" class="btn btn-secondary">Boutique</a>
      </div>
    </div>
  `,
  styles: `
    .center {
      text-align: center;
      display: grid;
      justify-items: center;
    }
    h1 {
      font-size: var(--fs-2xl);
    }
  `,
})
export class NotFoundPage {}
