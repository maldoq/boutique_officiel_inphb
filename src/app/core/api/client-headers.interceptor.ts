import { HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { tap } from 'rxjs';
import { API_BASE_URL } from './api-config';
import { PrivacyService } from '../services/privacy.service';
import { VisitorIdService } from '../services/visitor-id.service';

/**
 * Ajoute X-Client-Platform à tous les appels vers notre API (jamais vers un domaine tiers),
 * et X-Visitor-Id seulement si le visiteur n'a pas désactivé la mesure d'audience.
 * Sans cet en-tête, le serveur attribue un identifiant neuf à chaque requête :
 * les visites ne peuvent plus être reliées entre elles.
 */
export const clientHeadersInterceptor: HttpInterceptorFn = (req, next) => {
  const base = inject(API_BASE_URL);
  if (!req.url.startsWith(base)) return next(req);
  const privacy = inject(PrivacyService);
  const visitor = inject(VisitorIdService);
  const measure = privacy.measurement();
  const withHeaders = req.clone({
    setHeaders: measure
      ? { 'X-Visitor-Id': visitor.id, 'X-Client-Platform': 'web' }
      : { 'X-Client-Platform': 'web' },
  });
  return next(withHeaders).pipe(
    tap((event) => {
      if (measure && event instanceof HttpResponse)
        visitor.adopt(event.headers.get('X-Visitor-Id'));
    }),
  );
};
