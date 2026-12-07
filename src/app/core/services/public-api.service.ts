import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, shareReplay, tap, throwError } from 'rxjs';
import { API_BASE_URL } from '../api/api-config';
import { PrivacyService } from './privacy.service';
import { toApiError } from '../api/api-error';
import {
  AppConfig,
  CartValidation,
  CartValidationLineIn,
  Category,
  OrderConfirmation,
  OrderCreatePayload,
  OrderTracking,
  Paginated,
  PickupPoint,
  ProductDetail,
  ProductQuery,
  ProductSummary,
  QrResolution,
  RelatedProduct,
  TrackingEventPayload,
} from '../models/api.models';

/** Transforme un objet de filtres en HttpParams en ignorant les valeurs vides. */
export function toParams(query: object): HttpParams {
  let params = new HttpParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === '') continue;
    params = params.set(k, String(v));
  }
  return params;
}

/** Toutes les erreurs HTTP sont converties en ApiError (format C.5). */
const normalize = <T>(source: Observable<T>) =>
  source.pipe(catchError((e) => throwError(() => toApiError(e))));

@Injectable({ providedIn: 'root' })
export class CatalogService {
  private http = inject(HttpClient);
  private base = inject(API_BASE_URL);
  private categories$?: Observable<Category[]>;

  categories(): Observable<Category[]> {
    // L'arbre des catégories change rarement : mis en cache pour la session de navigation.
    this.categories$ ??= this.http
      .get<Category[]>(`${this.base}/categories/`)
      .pipe(normalize, shareReplay({ bufferSize: 1, refCount: false }));
    return this.categories$;
  }

  products(query: ProductQuery): Observable<Paginated<ProductSummary>> {
    return this.http
      .get<Paginated<ProductSummary>>(`${this.base}/products/`, { params: toParams(query) })
      .pipe(normalize);
  }

  product(slug: string): Observable<ProductDetail> {
    return this.http
      .get<ProductDetail>(`${this.base}/products/${encodeURIComponent(slug)}/`)
      .pipe(normalize);
  }

  related(slug: string): Observable<RelatedProduct[]> {
    return this.http
      .get<RelatedProduct[] | Paginated<RelatedProduct>>(
        `${this.base}/products/${encodeURIComponent(slug)}/related/`,
      )
      .pipe(
        normalize,
        map((r) => (Array.isArray(r) ? r : r.results)),
      );
  }
}

@Injectable({ providedIn: 'root' })
export class AppConfigService {
  private http = inject(HttpClient);
  private base = inject(API_BASE_URL);
  private config$?: Observable<AppConfig>;
  /** Dernière configuration reçue (null tant qu'aucune réponse). */
  readonly current = signal<AppConfig | null>(null);

  load(): Observable<AppConfig> {
    this.config$ ??= this.http.get<AppConfig>(`${this.base}/app/config/`).pipe(
      normalize,
      tap((c) => this.current.set(c)),
      shareReplay({ bufferSize: 1, refCount: false }),
      catchError((e) => {
        this.config$ = undefined; // permettre une nouvelle tentative
        return throwError(() => e);
      }),
    );
    return this.config$;
  }

  pickupPoints(): Observable<PickupPoint[]> {
    return this.http.get<PickupPoint[]>(`${this.base}/pickup-points/`).pipe(normalize);
  }
}

@Injectable({ providedIn: 'root' })
export class QrService {
  private http = inject(HttpClient);
  private base = inject(API_BASE_URL);

  /** Résout un QR ; le serveur enregistre lui-même l'événement qr_scan. */
  resolve(code: string): Observable<QrResolution> {
    return this.http
      .get<QrResolution>(`${this.base}/qr/${encodeURIComponent(code)}/resolve/`)
      .pipe(normalize);
  }
}

@Injectable({ providedIn: 'root' })
export class TrackingService {
  private http = inject(HttpClient);
  private base = inject(API_BASE_URL);
  private privacy = inject(PrivacyService);

  /**
   * Envoie un événement du tunnel. Une erreur de traçabilité ne doit jamais
   * bloquer la consultation : on la journalise (sans données) et on continue.
   * Le résultat indique honnêtement si l'événement a été enregistré.
   */
  send(event: TrackingEventPayload): Observable<boolean> {
    // Mesure désactivée par le visiteur : aucun événement de navigation n'est envoyé.
    if (!this.privacy.measurement()) return of(false);
    const payload: TrackingEventPayload = {
      ...event,
      metadata: { ...event.metadata, client_timestamp: new Date().toISOString() },
    };
    return this.http.post<{ recorded: boolean }>(`${this.base}/tracking/events/`, payload).pipe(
      map((r) => !!r?.recorded),
      catchError((e) => {
        const err = toApiError(e);
        console.warn(`[tracking] ${event.event_type} non enregistré (${err.code})`);
        return of(false);
      }),
    );
  }
}

@Injectable({ providedIn: 'root' })
export class OrderService {
  private http = inject(HttpClient);
  private base = inject(API_BASE_URL);

  /** Le code promo est évalué par le serveur ; le client connecté y joint son jeton (éligibilité). */
  validateCart(
    items: CartValidationLineIn[],
    promoCode?: string | null,
  ): Observable<CartValidation> {
    return this.http
      .post<CartValidation>(
        `${this.base}/cart/validate/`,
        promoCode ? { items, promo_code: promoCode } : { items },
      )
      .pipe(normalize);
  }

  /** Création de commande invitée ; la même clé d'idempotence évite les doublons lors d'un nouvel essai. */
  create(payload: OrderCreatePayload, idempotencyKey: string): Observable<OrderConfirmation> {
    const headers = new HttpHeaders({ 'Idempotency-Key': idempotencyKey });
    return this.http
      .post<OrderConfirmation>(`${this.base}/orders/`, payload, { headers })
      .pipe(normalize);
  }

  /** Suivi minimal public (sans code de retrait ni données personnelles). */
  track(reference: string): Observable<OrderTracking> {
    return this.http
      .get<OrderTracking>(`${this.base}/orders/${encodeURIComponent(reference)}/`)
      .pipe(normalize);
  }

  /** Suivi détaillé avec code de retrait : référence + téléphone, jamais dans l'URL. */
  lookup(publicReference: string, phone: string): Observable<OrderConfirmation> {
    return this.http
      .post<OrderConfirmation>(`${this.base}/orders/lookup/`, {
        public_reference: publicReference,
        phone,
      })
      .pipe(normalize);
  }
}
