import {
  HttpClient,
  HttpErrorResponse,
  HttpInterceptorFn,
  HttpRequest,
} from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { CanActivateChildFn, CanActivateFn, Router } from '@angular/router';
import {
  Observable,
  catchError,
  finalize,
  map,
  of,
  shareReplay,
  switchMap,
  tap,
  throwError,
} from 'rxjs';
import { API_BASE_URL } from '../api/api-config';
import { toApiError } from '../api/api-error';
import { AdminUser, Capability, LoginResponse } from '../models/admin.models';
import { readString, removeKey, writeString } from '../util/storage';

const REFRESH_KEY = 'inphb.admin.refresh';

/**
 * Session du personnel (JWT Bearer, spécification C.6).
 * - Jeton d'accès (30 min) gardé en mémoire uniquement.
 * - Jeton de rafraîchissement en sessionStorage : effacé à la fermeture de l'onglet,
 *   révoqué côté serveur à la déconnexion (liste noire).
 * Les capacités servent uniquement à adapter l'interface ; l'API reste seule juge (R11).
 */
@Injectable({ providedIn: 'root' })
export class AdminAuthService {
  private http = inject(HttpClient);
  private base = inject(API_BASE_URL);
  private access: string | null = null;
  private refreshing$: Observable<string> | null = null;

  readonly user = signal<AdminUser | null>(null);
  readonly isAuthenticated = computed(() => this.user() !== null);

  get accessToken(): string | null {
    return this.access;
  }

  hasRefreshToken(): boolean {
    return !!readString(REFRESH_KEY, 'session');
  }

  can(cap: Capability): boolean {
    return this.user()?.capabilities.includes(cap) ?? false;
  }

  login(email: string, password: string): Observable<AdminUser> {
    return this.http
      .post<LoginResponse>(`${this.base}/admin/auth/login/`, { email, password })
      .pipe(
        catchError((e) => throwError(() => toApiError(e))),
        tap((r) => this.start(r)),
        map((r) => r.user),
      );
  }

  private start(r: LoginResponse): void {
    this.access = r.access;
    writeString(REFRESH_KEY, r.refresh, 'session');
    this.user.set(r.user);
  }

  /** Renouvelle le jeton d'accès ; les appels simultanés partagent la même requête. */
  refresh(): Observable<string> {
    const refresh = readString(REFRESH_KEY, 'session');
    if (!refresh) return throwError(() => toApiError(new HttpErrorResponse({ status: 401 })));
    this.refreshing$ ??= this.http
      .post<{ access: string; refresh?: string }>(`${this.base}/admin/auth/refresh/`, { refresh })
      .pipe(
        tap((r) => {
          this.access = r.access;
          if (r.refresh) writeString(REFRESH_KEY, r.refresh, 'session'); // rotation
        }),
        map((r) => r.access),
        catchError((e) => {
          this.clear();
          return throwError(() => toApiError(e));
        }),
        finalize(() => (this.refreshing$ = null)),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    return this.refreshing$;
  }

  /** Recharge le profil après un rechargement de page (jeton d'accès perdu). */
  restore(): Observable<boolean> {
    if (this.user()) return of(true);
    if (!this.hasRefreshToken()) return of(false);
    return this.refresh().pipe(
      switchMap(() => this.http.get<AdminUser>(`${this.base}/admin/auth/me/`)),
      tap((u) => this.user.set(u)),
      map(() => true),
      catchError(() => {
        this.clear();
        return of(false);
      }),
    );
  }

  logout(): Observable<void> {
    const refresh = readString(REFRESH_KEY, 'session');
    const call = refresh
      ? this.http
          .post<void>(`${this.base}/admin/auth/logout/`, { refresh })
          .pipe(catchError(() => of(undefined)))
      : of(undefined);
    return call.pipe(
      finalize(() => this.clear()),
      map(() => undefined),
    );
  }

  /** Le compte doit choisir un nouveau mot de passe avant d'accéder aux modules (création par un administrateur). */
  readonly mustChangePassword = computed(() => this.user()?.must_change_password === true);

  /** Le serveur ferme toutes les sessions et renvoie la nouvelle, à conserver. */
  changePassword(current_password: string, new_password: string): Observable<void> {
    return this.http
      .post<LoginResponse>(`${this.base}/admin/auth/change-password/`, {
        current_password,
        new_password,
      })
      .pipe(
        catchError((e) => throwError(() => toApiError(e))),
        tap((r) => this.start(r)),
        map(() => undefined),
      );
  }

  clear(): void {
    this.access = null;
    this.user.set(null);
    removeKey(REFRESH_KEY, 'session');
  }
}

const isAdminCall = (req: HttpRequest<unknown>, base: string) =>
  req.url.startsWith(`${base}/admin/`);
const isAuthCall = (req: HttpRequest<unknown>, base: string) =>
  /\/admin\/auth\/(login|refresh)\/$/.test(req.url.split('?')[0]) && req.url.startsWith(base);

/**
 * Ajoute le jeton Bearer aux appels /api/v1/admin/ et tente un seul renouvellement
 * en cas de 401. Un 403 n'est jamais « réparé » côté client : il est affiché.
 */
export const adminAuthInterceptor: HttpInterceptorFn = (req, next) => {
  const base = inject(API_BASE_URL);
  if (!isAdminCall(req, base) || isAuthCall(req, base)) return next(req);
  const auth = inject(AdminAuthService);
  const router = inject(Router);
  const withToken = (token: string | null) =>
    token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

  return next(withToken(auth.accessToken)).pipe(
    catchError((err: unknown) => {
      if (!(err instanceof HttpErrorResponse) || err.status !== 401 || !auth.hasRefreshToken()) {
        if (err instanceof HttpErrorResponse && err.status === 401) {
          auth.clear();
          router.navigate(['/admin/login'], {
            queryParams: { next: router.url, raison: 'session' },
          });
        }
        return throwError(() => err);
      }
      return auth.refresh().pipe(
        switchMap((token) => next(withToken(token))),
        catchError((e) => {
          router.navigate(['/admin/login'], {
            queryParams: { next: router.url, raison: 'session' },
          });
          return throwError(() => e);
        }),
      );
    }),
  );
};

/** Bloque les pages /admin sans session ; confort d'interface, la sécurité reste côté API. */
export const adminAuthGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AdminAuthService);
  const router = inject(Router);
  return auth
    .restore()
    .pipe(
      map((ok) =>
        ok ? true : router.createUrlTree(['/admin/login'], { queryParams: { next: state.url } }),
      ),
    );
};

/** Masque une page à un rôle qui n'a pas la capacité (data.capability). */
export const capabilityGuard: CanActivateFn = (route) => {
  const auth = inject(AdminAuthService);
  const router = inject(Router);
  const cap = route.data?.['capability'] as Capability | undefined;
  return !cap || auth.can(cap) ? true : router.createUrlTree(['/admin/acces-refuse']);
};

export const PASSWORD_PAGE = '/admin/mot-de-passe';

/**
 * Tant que must_change_password est vrai, seule la page de changement de mot de passe
 * est accessible. Le serveur reste libre de refuser les autres appels (403).
 */
export const mustChangePasswordGuard: CanActivateChildFn = (_route, state) => {
  const auth = inject(AdminAuthService);
  const router = inject(Router);
  if (!auth.mustChangePassword() || state.url.split('?')[0] === PASSWORD_PAGE) return true;
  return router.createUrlTree([PASSWORD_PAGE], {
    queryParams: { next: state.url, obligatoire: 1 },
  });
};
