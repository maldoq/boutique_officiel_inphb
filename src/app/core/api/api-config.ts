import { InjectionToken } from '@angular/core';
import { environment } from '../../../environments/environment';

/** Base de l'API (préfixe /api/v1 inclus), injectable pour les tests. */
export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: () => environment.apiBaseUrl.replace(/\/+$/, ''),
});
