import { Component, computed, input, model, signal } from '@angular/core';

export interface GeoPoint {
  latitude: number;
  longitude: number;
  /** Rayon d'incertitude annoncé par l'appareil, en mètres. */
  accuracy: number;
}

/** Au-delà, la position (ordinateur sans GPS, réseau seul) ne suffit pas à trouver une porte. */
const IMPRECISE_M = 150;

export function insideIvoryCoast(p: { latitude: number; longitude: number }): boolean {
  return p.latitude >= 4 && p.latitude <= 10.9 && p.longitude >= -8.8 && p.longitude <= -2.3;
}

/** « Partager ma position exacte » : une seule lecture, à la demande ; rien n'est suivi ensuite. */
@Component({
  selector: 'app-location-picker',
  template: `
    <div class="box" [class.on]="point()">
      @if (point(); as p) {
        <p class="ok" role="status">
          <strong>📍 Position enregistrée</strong>
          <span class="small muted">précise à environ {{ meters(p) }}</span>
        </p>
        @if (imprecise()) {
          <p class="warn small">
            Position approximative : vérifiez-la sur la carte et ajoutez un point de repère.
          </p>
        }
        <div class="row">
          <a class="btn btn-secondary btn-sm" [href]="mapUrl()" target="_blank" rel="noopener"
            >Vérifier sur la carte</a
          >
          <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy()" (click)="locate()">
            Actualiser
          </button>
          <button type="button" class="btn btn-ghost btn-sm" (click)="point.set(null)">
            Retirer
          </button>
        </div>
      } @else {
        <button type="button" class="btn btn-secondary" [disabled]="busy()" (click)="locate()">
          {{ busy() ? 'Recherche de votre position…' : '📍 Partager ma position exacte' }}
        </button>
        <p class="small muted">
          Si vous êtes au lieu de livraison : le livreur aura l’itinéraire jusqu’à vous. Sinon,
          décrivez le lieu ci-dessous.
        </p>
      }
      @if (error() || serverError()) {
        <p class="error" role="alert">{{ error() || serverError() }}</p>
      }
    </div>
  `,
  styles: `
    .box {
      display: grid;
      gap: 0.5rem;
      padding: 0.875rem;
      border: 1px dashed var(--line-strong);
      border-radius: var(--r-md);
    }
    .box.on {
      border: 1px solid var(--green);
      background: var(--green-soft);
    }
    .btn {
      justify-self: start;
    }
    p {
      margin: 0;
    }
    .ok {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem 0.5rem;
      align-items: baseline;
    }
    .row {
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    .warn {
      color: #8a4b00;
      font-weight: 600;
    }
    .error {
      color: var(--danger);
      font-size: var(--fs-sm);
    }
  `,
})
export class LocationPicker {
  readonly point = model<GeoPoint | null>(null);
  readonly serverError = input<string | undefined>();
  protected busy = signal(false);
  protected error = signal('');
  protected imprecise = computed(() => (this.point()?.accuracy ?? 0) > IMPRECISE_M);
  protected mapUrl = computed(() => {
    const p = this.point();
    return p ? `https://www.google.com/maps?q=${p.latitude},${p.longitude}` : '';
  });

  protected meters(p: GeoPoint): string {
    return p.accuracy >= 1000
      ? `${Math.round(p.accuracy / 1000)} km`
      : `${Math.max(1, Math.round(p.accuracy))} m`;
  }

  protected locate(): void {
    this.error.set('');
    if (!('geolocation' in navigator)) {
      this.error.set('Ce navigateur ne donne pas la position : décrivez le lieu ci-dessous.');
      return;
    }
    this.busy.set(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        this.busy.set(false);
        const p = {
          latitude: +coords.latitude.toFixed(6),
          longitude: +coords.longitude.toFixed(6),
          accuracy: coords.accuracy,
        };
        if (insideIvoryCoast(p)) this.point.set(p);
        else this.error.set('Cette position est hors de Côte d’Ivoire : nous n’y livrons pas.');
      },
      (e) => {
        this.busy.set(false);
        this.error.set(
          e.code === e.PERMISSION_DENIED
            ? 'Position refusée : autorisez-la dans le navigateur, ou décrivez le lieu ci-dessous.'
            : 'Position introuvable : activez la localisation et réessayez, ou décrivez le lieu.',
        );
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  }
}
