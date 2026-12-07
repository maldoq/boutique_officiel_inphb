import { Injectable } from '@angular/core';
import { readString, removeKey, writeString } from '../util/storage';
import { UUID_V4, uuidv4 } from '../util/uuid';

const KEY = 'inphb.visitor_id';

/**
 * Identifiant de visite anonyme (en-tête X-Visitor-Id, spécification C.3).
 * Opaque et non nominatif : il ne contient aucune donnée personnelle.
 * Si le serveur en renvoie un autre (identifiant absent ou invalide), on l'adopte.
 */
@Injectable({ providedIn: 'root' })
export class VisitorIdService {
  private current: string;

  constructor() {
    const stored = readString(KEY);
    this.current = stored && UUID_V4.test(stored) ? stored : uuidv4();
  }

  get id(): string {
    // Écrit au premier usage seulement : rien n'est stocké si la mesure est désactivée.
    writeString(KEY, this.current);
    return this.current;
  }

  adopt(fromServer: string | null): void {
    if (fromServer && UUID_V4.test(fromServer) && fromServer !== this.current) {
      this.current = fromServer;
      writeString(KEY, fromServer);
    }
  }

  /** Nouvel identifiant : les visites suivantes ne sont plus reliées aux précédentes. */
  renew(): void {
    this.current = uuidv4();
    writeString(KEY, this.current);
  }

  /** Efface l'identifiant de ce navigateur. */
  forget(): void {
    removeKey(KEY);
    this.current = uuidv4();
  }
}
