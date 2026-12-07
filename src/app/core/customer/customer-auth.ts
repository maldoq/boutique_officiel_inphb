import {
  HttpClient,
  HttpErrorResponse,
  HttpInterceptorFn,
  HttpRequest,
} from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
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
import { OrderConfirmation, OrderStatus, Paginated, PaymentStatus } from '../models/api.models';
import { AppConfigService } from '../services/public-api.service';
import { readString, removeKey, writeString } from '../util/storage';

/*
 * Comptes clients — Phase 2 de la spécification backend (G.2, étape 20.1).
 * Les routes sont celles de la spécification ; la forme exacte des réponses n'y est pas
 * détaillée : les types ci-dessous sont DÉDUITS du modèle CustomerProfile et restent
 * À CONFIRMER avec l'équipe API. Tout l'espace client est masqué tant que
 * /app/config/ renvoie features.customer_accounts = false.
 */

/** Lien avec l'INP-HB : étudiant(e) et personnel ont accès à la livraison sur le campus (chambre). */
export type CustomerAffiliation = 'student' | 'staff' | 'external';
export const AFFILIATIONS: { id: CustomerAffiliation; label: string; hint: string }[] = [
  { id: 'student', label: 'Étudiant(e) INP-HB', hint: 'Livraison possible en chambre' },
  { id: 'staff', label: 'Personnel INP-HB', hint: 'Livraison possible au bureau ou en résidence' },
  {
    id: 'external',
    label: 'Externe à l’INP-HB',
    hint: 'Retrait en boutique ou livraison hors campus',
  },
];

export type Civility = 'mme' | 'm';
export const CIVILITIES: { id: Civility; label: string }[] = [
  { id: 'mme', label: 'Madame' },
  { id: 'm', label: 'Monsieur' },
];

export interface Customer {
  id: number;
  email: string;
  civility?: Civility | '';
  civility_label?: string;
  first_name: string;
  last_name: string;
  phone: string;
  default_pickup_point: number | null;
  marketing_consent: boolean;
  marketing_consent_at: string | null;
  notification_preferences: { email: boolean; sms: boolean; whatsapp: boolean };
  affiliation?: CustomerAffiliation;
  affiliation_label?: string;
  student_number?: string;
  default_room_code?: string;
  date_joined?: string;
}

export interface CustomerAuthResponse {
  access: string;
  refresh: string;
  access_expires_in: number;
  customer: Customer;
}

export type AddressKind = 'campus' | 'city';

/** Adresse enregistrée (GET /me/addresses/), réutilisable à la commande. */
export interface CustomerAddress {
  id: number;
  label: string;
  kind: AddressKind;
  kind_label: string;
  zone: number | null;
  zone_name: string;
  recipient_name: string;
  recipient_phone: string;
  room_code: string;
  campus_place: number | null;
  campus_place_name: string;
  city: string;
  district: string;
  address_line: string;
  landmark: string;
  instructions: string;
  is_default: boolean;
  summary: string;
}

export interface AddressInput {
  label: string;
  kind: AddressKind;
  zone?: number | null;
  recipient_name?: string;
  recipient_phone?: string;
  room_code?: string;
  campus_place?: number | null;
  city?: string;
  district?: string;
  address_line?: string;
  landmark?: string;
  instructions?: string;
  is_default?: boolean;
}

export interface RegisterPayload {
  email: string;
  password: string;
  civility: Civility;
  first_name: string;
  last_name: string;
  phone: string;
  marketing_consent: boolean;
  affiliation?: CustomerAffiliation;
  student_number?: string;
  default_room_code?: string;
  addresses?: AddressInput[];
}

export type CustomerUpdate = Partial<
  Pick<
    Customer,
    | 'civility'
    | 'first_name'
    | 'last_name'
    | 'phone'
    | 'default_pickup_point'
    | 'marketing_consent'
    | 'notification_preferences'
    | 'affiliation'
    | 'student_number'
    | 'default_room_code'
  >
>;

export interface CustomerOrderSummary {
  public_reference: string;
  status: OrderStatus;
  status_label: string;
  payment_status: PaymentStatus;
  payment_status_label: string;
  total_xof: number;
  items_count: number;
  /** Articles commandés, avec leur photo. */
  items?: CustomerOrderItem[];
  fulfillment_method?: 'click_and_collect' | 'delivery';
  pickup_point: { id: number; name: string } | null;
  created_at: string;
}

export interface CustomerOrderItem {
  product_name: string;
  product_slug: string | null;
  variant_id: number;
  variant_label: string;
  quantity: number;
  image_url: string | null;
}

/** Historique de consommation (GET /me/purchase-history/) — format proposé, à confirmer. */
export interface PurchaseHistory {
  orders_count: number;
  collected_orders_count: number;
  cancelled_orders_count: number;
  total_ordered_xof: number;
  total_collected_xof: number;
  savings_xof: number;
  average_order_xof: number | null;
  first_order_at: string | null;
  last_order_at: string | null;
  monthly: { month: string; orders: number; total_xof: number }[];
  categories: { name: string; quantity: number; total_xof: number }[];
  products: {
    product_id: number;
    product_slug: string | null;
    product_name: string;
    variant_id: number;
    variant_label: string;
    image_url: string | null;
    quantity: number;
    total_xof: number;
    orders_count: number;
    last_purchased_at: string;
    still_available: boolean;
  }[];
  loyalty: {
    collected_orders: number;
    next_reward: { label: string; code: string; required: number; remaining: number } | null;
  };
  promo_codes_used: string[];
}

/** Avantage proposé au client connecté (GET /me/promo-codes/) — format proposé, à confirmer. */
export interface CustomerOffer {
  code: string;
  label: string;
  discount_type: 'percent' | 'fixed';
  value: number;
  min_subtotal_xof: number | null;
  max_discount_xof: number | null;
  valid_until: string | null;
  audience: 'all' | 'customers' | 'new_customers' | 'loyal_customers';
  exclusive: boolean;
  state: 'available' | 'used' | 'locked' | 'not_eligible';
  message: string | null;
  progress: { done: number; required: number } | null;
}

/** Jeton de renouvellement : localStorage pour rester connecté d'une visite à l'autre. */
const REFRESH_KEY = 'inphb.customer.refresh';

@Injectable({ providedIn: 'root' })
export class CustomerAuthService {
  private http = inject(HttpClient);
  private base = inject(API_BASE_URL);
  private access: string | null = null;
  private refreshing$: Observable<string> | null = null;
  private restoring$: Observable<boolean> | null = null;

  readonly customer = signal<Customer | null>(null);
  readonly isAuthenticated = computed(() => this.customer() !== null);
  readonly displayName = computed(() => this.customer()?.first_name ?? '');

  get accessToken(): string | null {
    return this.access;
  }

  hasRefreshToken(): boolean {
    return !!readString(REFRESH_KEY);
  }

  private startSession(r: CustomerAuthResponse): Customer {
    this.access = r.access;
    writeString(REFRESH_KEY, r.refresh);
    this.customer.set(r.customer);
    return r.customer;
  }

  login(email: string, password: string): Observable<Customer> {
    return this.http
      .post<CustomerAuthResponse>(`${this.base}/auth/login/`, { email, password })
      .pipe(
        catchError((e) => throwError(() => toApiError(e))),
        map((r) => this.startSession(r)),
      );
  }

  register(payload: RegisterPayload): Observable<Customer> {
    return this.http.post<CustomerAuthResponse>(`${this.base}/auth/register/`, payload).pipe(
      catchError((e) => throwError(() => toApiError(e))),
      map((r) => this.startSession(r)),
    );
  }

  /** Renouvelle le jeton d'accès ; les appels simultanés partagent la même requête. */
  refresh(): Observable<string> {
    const refresh = readString(REFRESH_KEY);
    if (!refresh) return throwError(() => toApiError(new HttpErrorResponse({ status: 401 })));
    this.refreshing$ ??= this.http
      .post<{ access: string; refresh?: string }>(`${this.base}/auth/refresh/`, { refresh })
      .pipe(
        tap((r) => {
          this.access = r.access;
          if (r.refresh) writeString(REFRESH_KEY, r.refresh);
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

  /** Recharge le profil au démarrage si une session existe ; ne lève jamais d'erreur. */
  restore(): Observable<boolean> {
    if (this.customer()) return of(true);
    if (!this.hasRefreshToken()) return of(false);
    this.restoring$ ??= this.refresh().pipe(
      switchMap(() => this.http.get<Customer>(`${this.base}/me/`)),
      tap((c) => this.customer.set(c)),
      map(() => true),
      catchError(() => {
        this.clear();
        return of(false);
      }),
      finalize(() => (this.restoring$ = null)),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    return this.restoring$;
  }

  logout(): Observable<void> {
    const refresh = readString(REFRESH_KEY);
    const call = refresh
      ? this.http
          .post<void>(`${this.base}/auth/logout/`, { refresh })
          .pipe(catchError(() => of(undefined)))
      : of(undefined);
    return call.pipe(
      finalize(() => this.clear()),
      map(() => undefined),
    );
  }

  /** Réponse volontairement identique que le compte existe ou non. */
  requestPasswordReset(email: string): Observable<{ detail: string; demo_reset_path?: string }> {
    return this.http
      .post<{ detail: string; demo_reset_path?: string }>(`${this.base}/auth/password-reset/`, {
        email,
      })
      .pipe(catchError((e) => throwError(() => toApiError(e))));
  }

  confirmPasswordReset(
    uid: string,
    token: string,
    new_password: string,
  ): Observable<{ detail: string }> {
    return this.http
      .post<{ detail: string }>(`${this.base}/auth/password-reset/confirm/`, {
        uid,
        token,
        new_password,
      })
      .pipe(catchError((e) => throwError(() => toApiError(e))));
  }

  update(patch: CustomerUpdate): Observable<Customer> {
    return this.http.patch<Customer>(`${this.base}/me/`, patch).pipe(
      catchError((e) => throwError(() => toApiError(e))),
      tap((c) => this.customer.set(c)),
    );
  }

  orders(page = 1): Observable<Paginated<CustomerOrderSummary>> {
    return this.http
      .get<Paginated<CustomerOrderSummary>>(`${this.base}/me/orders/`, {
        params: { page, page_size: 10 },
      })
      .pipe(catchError((e) => throwError(() => toApiError(e))));
  }

  order(reference: string): Observable<OrderConfirmation> {
    return this.http
      .get<OrderConfirmation>(`${this.base}/me/orders/${encodeURIComponent(reference)}/`)
      .pipe(catchError((e) => throwError(() => toApiError(e))));
  }

  addresses(): Observable<CustomerAddress[]> {
    return this.http
      .get<CustomerAddress[]>(`${this.base}/me/addresses/`)
      .pipe(catchError((e) => throwError(() => toApiError(e))));
  }

  addAddress(body: AddressInput): Observable<CustomerAddress> {
    return this.http
      .post<CustomerAddress>(`${this.base}/me/addresses/`, body)
      .pipe(catchError((e) => throwError(() => toApiError(e))));
  }

  updateAddress(id: number, body: Partial<AddressInput>): Observable<CustomerAddress> {
    return this.http
      .patch<CustomerAddress>(`${this.base}/me/addresses/${id}/`, body)
      .pipe(catchError((e) => throwError(() => toApiError(e))));
  }

  deleteAddress(id: number): Observable<void> {
    return this.http
      .delete<void>(`${this.base}/me/addresses/${id}/`)
      .pipe(catchError((e) => throwError(() => toApiError(e))));
  }

  history(): Observable<PurchaseHistory> {
    return this.http
      .get<PurchaseHistory>(`${this.base}/me/purchase-history/`)
      .pipe(catchError((e) => throwError(() => toApiError(e))));
  }

  offers(): Observable<CustomerOffer[]> {
    return this.http
      .get<CustomerOffer[] | Paginated<CustomerOffer>>(`${this.base}/me/promo-codes/`)
      .pipe(
        catchError((e) => throwError(() => toApiError(e))),
        map((r) => (Array.isArray(r) ? r : r.results)),
      );
  }

  /** Droit d'accès : export des données du compte (contenu inline si le serveur le fournit). */
  exportData(): Observable<{ detail?: string; export?: unknown }> {
    return this.http
      .post<{ detail?: string; export?: unknown }>(`${this.base}/me/data-export/`, {})
      .pipe(catchError((e) => throwError(() => toApiError(e))));
  }

  deleteAccount(password: string): Observable<void> {
    return this.http.post<void>(`${this.base}/me/delete-account/`, { password }).pipe(
      catchError((e) => throwError(() => toApiError(e))),
      tap(() => this.clear()),
    );
  }

  clear(): void {
    this.access = null;
    this.customer.set(null);
    removeKey(REFRESH_KEY);
  }
}

/** Routes qui portent le jeton client : espace client, déconnexion et création de commande. */
function wantsCustomerToken(req: HttpRequest<unknown>, base: string): boolean {
  if (!req.url.startsWith(base)) return false;
  const path = req.url.slice(base.length).split('?')[0];
  if (path.startsWith('/admin/')) return false; // un jeton client n'est jamais envoyé à l'administration
  // La validation du panier porte aussi le jeton : un code promo peut être réservé aux comptes.
  return (
    path.startsWith('/me/') ||
    (req.method === 'POST' && (path === '/orders/' || path === '/cart/validate/'))
  );
}

/**
 * Ajoute le jeton client là où il est utile et tente un seul renouvellement sur 401
 * (routes /me/ uniquement : une commande invitée ne doit pas échouer pour un jeton expiré).
 */
export const customerAuthInterceptor: HttpInterceptorFn = (req, next) => {
  const base = inject(API_BASE_URL);
  if (!wantsCustomerToken(req, base)) return next(req);
  const auth = inject(CustomerAuthService);
  const withToken = (token: string | null) =>
    token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
  const isMe = req.url.slice(base.length).startsWith('/me/');

  return next(withToken(auth.accessToken)).pipe(
    catchError((err: unknown) => {
      if (
        !isMe ||
        !(err instanceof HttpErrorResponse) ||
        err.status !== 401 ||
        !auth.hasRefreshToken()
      ) {
        if (isMe && err instanceof HttpErrorResponse && err.status === 401) auth.clear();
        return throwError(() => err);
      }
      return auth.refresh().pipe(switchMap((token) => next(withToken(token))));
    }),
  );
};

/** L'espace client n'existe que si le serveur l'annonce (features.customer_accounts). */
export const customerAccountsEnabledGuard: CanActivateFn = () => {
  const config = inject(AppConfigService);
  const router = inject(Router);
  return config.load().pipe(
    map((c) => (c.features.customer_accounts ? true : router.createUrlTree(['/suivi']))),
    catchError(() => of(router.createUrlTree(['/suivi']))),
  );
};

/** Pages réservées au client connecté ; la vérification réelle reste celle du serveur. */
export const customerAuthGuard: CanActivateFn = (_route, state) => {
  const auth = inject(CustomerAuthService);
  const router = inject(Router);
  return auth
    .restore()
    .pipe(
      map((ok) =>
        ok ? true : router.createUrlTree(['/connexion'], { queryParams: { next: state.url } }),
      ),
    );
};

/** Pages de connexion et d'inscription : inutiles si le client est déjà connecté. */
export const customerGuestOnlyGuard: CanActivateFn = () => {
  const auth = inject(CustomerAuthService);
  const router = inject(Router);
  return auth.restore().pipe(map((ok) => (ok ? router.createUrlTree(['/compte']) : true)));
};
