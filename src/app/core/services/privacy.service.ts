import { Injectable, computed, inject, signal } from '@angular/core';
import { readJson, writeJson } from '../util/storage';
import { VisitorIdService } from './visitor-id.service';

const KEY = 'inphb.privacy.v1';

/**
 * Valeur par défaut de la mesure d'audience anonyme.
 * À CONFIRMER PAR L'INP-HB (juriste / ARTCI) : passer à false si un accord préalable
 * du visiteur est exigé (la mesure ne démarrera qu'après « Accepter la mesure »).
 */
export const MEASUREMENT_BY_DEFAULT = true;

interface PrivacyPrefs {
  /** Le visiteur a lu le bandeau d'information (affiché une seule fois). */
  acknowledged: boolean;
  /** Mesure d'audience anonyme des vitrines (identifiant de visite + événements de navigation). */
  measurement: boolean;
  updated_at: string | null;
}

/** Choix du visiteur sur les données collectées par ce site, conservés dans ce navigateur. */
@Injectable({ providedIn: 'root' })
export class PrivacyService {
  private visitor = inject(VisitorIdService);
  private prefs = signal<PrivacyPrefs>(
    readJson<PrivacyPrefs>(KEY) ?? {
      acknowledged: false,
      measurement: MEASUREMENT_BY_DEFAULT,
      updated_at: null,
    },
  );

  readonly measurement = computed(() => this.prefs().measurement);
  readonly acknowledged = computed(() => this.prefs().acknowledged);
  readonly updatedAt = computed(() => this.prefs().updated_at);

  acknowledge(): void {
    this.update({ acknowledged: true });
  }

  setMeasurement(on: boolean): void {
    this.update({ measurement: on, acknowledged: true });
    // Refus : l'identifiant déjà enregistré dans ce navigateur est effacé.
    if (!on) this.visitor.forget();
  }

  private update(patch: Partial<PrivacyPrefs>): void {
    this.prefs.update((p) => ({ ...p, ...patch, updated_at: new Date().toISOString() }));
    writeJson(KEY, this.prefs());
  }
}
