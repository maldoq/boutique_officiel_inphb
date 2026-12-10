import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PrivacyService } from '../../core/services/privacy.service';

/**
 * Information affichée à la première visite, sans bloquer la navigation.
 * Le visiteur peut fermer le bandeau ou régler la mesure d'audience.
 */
@Component({
  selector: 'app-privacy-notice',
  imports: [RouterLink],
  template: `
    @if (!privacy.acknowledged()) {
      <section class="notice-bar" role="region" aria-labelledby="privacy-title">
        <div class="inner">
          <div class="text">
            <h2 id="privacy-title">Vos données sur ce site</h2>
            <p>
              Pour savoir quelles vitrines du campus intéressent les visiteurs, ce site attribue à
              votre navigateur un <strong>identifiant de visite anonyme</strong> et compte les scans
              de leurs QR codes. Il ne sert ni à la publicité ni à vous identifier. Aucun traceur
              tiers, aucun cookie publicitaire.
            </p>
          </div>
          <div class="actions">
            <button type="button" class="btn btn-primary btn-sm" (click)="privacy.acknowledge()">
              J’ai compris
            </button>
            <button type="button" class="btn btn-sm" (click)="privacy.setMeasurement(false)">
              Refuser la mesure
            </button>
            <a routerLink="/donnees-personnelles" class="link small" (click)="privacy.acknowledge()"
              >En savoir plus</a
            >
          </div>
        </div>
      </section>
    }
  `,
  styles: `
    .notice-bar {
      position: fixed;
      z-index: 150;
      left: 0;
      right: 0;
      bottom: 0;
      padding: 0 1rem max(1rem, env(safe-area-inset-bottom));
      pointer-events: none;
    }
    .inner {
      pointer-events: auto;
      max-width: 960px;
      margin: 0 auto;
      display: flex;
      gap: 1.25rem;
      align-items: center;
      padding: 1rem 1.25rem;
      background: var(--white);
      border: 1px solid var(--line);
      border-top: 4px solid var(--green);
      border-radius: var(--r-md);
      box-shadow: 0 18px 40px -12px rgba(21, 34, 27, 0.35);
      animation: rise 0.3s var(--ease);
    }
    h2 {
      font-size: var(--fs-md);
      margin: 0 0 0.25rem;
    }
    p {
      margin: 0;
      font-size: var(--fs-sm);
      color: var(--muted);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      align-items: center;
      flex: none;
    }
    .link {
      font-weight: 700;
    }
    @keyframes rise {
      from {
        opacity: 0;
        transform: translateY(12px);
      }
    }
    @media (max-width: 760px) {
      .inner {
        flex-direction: column;
        align-items: stretch;
      }
      .actions .btn {
        flex: 1;
      }
    }
    @media (max-width: 760px) {
      .notice-bar {
        padding-inline: 0.625rem;
        padding-bottom: max(0.625rem, env(safe-area-inset-bottom));
      }
      .inner {
        gap: 0.75rem;
        padding: 0.75rem 0.875rem;
      }
      p {
        font-size: var(--fs-xs);
        line-height: 1.45;
      }
      .actions {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr);
      }
      .actions .btn {
        min-height: 42px;
        padding-inline: 0.5rem;
      }
      .actions .link {
        grid-column: 1 / -1;
        justify-self: center;
        padding: 0.25rem;
      }
    }
  `,
})
export class PrivacyNotice {
  protected privacy = inject(PrivacyService);
}
