import { HttpInterceptorFn, provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, LOCALE_ID, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { environment } from '../environments/environment';
import { adminAuthInterceptor } from './core/admin/admin-auth';
import { clientHeadersInterceptor } from './core/api/client-headers.interceptor';
import { customerAuthInterceptor } from './core/customer/customer-auth';
import { demoApiInterceptor } from './demo/demo-api.interceptor';
import { routes } from './app.routes';

/**
 * Ordre des intercepteurs : en-têtes visiteur → jeton admin → jeton client → (mode démo) réponse simulée.
 * En mode démonstration, aucune requête ne quitte le navigateur.
 */
const interceptors: HttpInterceptorFn[] = [
  clientHeadersInterceptor,
  adminAuthInterceptor,
  customerAuthInterceptor,
];
if (environment.demoData) interceptors.push(demoApiInterceptor);

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' }),
    ),
    provideHttpClient(withInterceptors(interceptors)),
    { provide: LOCALE_ID, useValue: 'fr' },
  ],
};
