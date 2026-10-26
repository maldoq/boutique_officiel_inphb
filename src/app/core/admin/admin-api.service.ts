import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, throwError } from 'rxjs';
import { API_BASE_URL } from '../api/api-config';
import { toApiError } from '../api/api-error';
import { OrderStatus, Paginated } from '../models/api.models';
import {
  AdminBox,
  AdminCustomerDetail,
  AdminCustomerRow,
  AdminPromo,
  AdminPromoInput,
  PromoUsage,
  AdminCategory,
  AdminImage,
  AdminOrder,
  AdminOrderList,
  AdminProduct,
  AdminProductInput,
  AdminQrCode,
  AdminTrackingEvent,
  AdminVariant,
  AdminVariantInput,
  BoxPerformance,
  DashboardSummary,
  QrHistoryEntry,
  StockAdjustment,
  StockAlert,
} from '../models/admin.models';
import { toParams } from '../services/public-api.service';

const normalize = <T>(source: Observable<T>) =>
  source.pipe(catchError((e) => throwError(() => toApiError(e))));

/** Accepte une liste paginée ou un tableau brut (certaines routes non paginées). */
const asList = <T>(r: T[] | Paginated<T>): T[] => (Array.isArray(r) ? r : r.results);

@Injectable({ providedIn: 'root' })
export class AdminApiService {
  private http = inject(HttpClient);
  private base = inject(API_BASE_URL);
  private url = (path: string) => `${this.base}/admin/${path}`;

  // ---- Catalogue -----------------------------------------------------------
  categories(): Observable<AdminCategory[]> {
    return this.http
      .get<AdminCategory[] | Paginated<AdminCategory>>(this.url('categories/'), {
        params: toParams({ page_size: 100 }),
      })
      .pipe(normalize, map(asList));
  }
  createCategory(body: Partial<AdminCategory>): Observable<AdminCategory> {
    return this.http.post<AdminCategory>(this.url('categories/'), body).pipe(normalize);
  }
  updateCategory(id: number, body: Partial<AdminCategory>): Observable<AdminCategory> {
    return this.http.patch<AdminCategory>(this.url(`categories/${id}/`), body).pipe(normalize);
  }

  products(query: Record<string, unknown>): Observable<Paginated<AdminProduct>> {
    return this.http
      .get<Paginated<AdminProduct>>(this.url('products/'), { params: toParams(query) })
      .pipe(normalize);
  }
  product(id: number): Observable<AdminProduct> {
    return this.http.get<AdminProduct>(this.url(`products/${id}/`)).pipe(normalize);
  }
  createProduct(body: AdminProductInput): Observable<AdminProduct> {
    return this.http.post<AdminProduct>(this.url('products/'), body).pipe(normalize);
  }
  updateProduct(id: number, body: Partial<AdminProductInput>): Observable<AdminProduct> {
    return this.http.patch<AdminProduct>(this.url(`products/${id}/`), body).pipe(normalize);
  }
  uploadImage(
    productId: number,
    file: File,
    altText: string,
    isMain: boolean,
  ): Observable<AdminImage> {
    const form = new FormData();
    form.append('image', file);
    form.append('alt_text', altText);
    form.append('is_main', String(isMain));
    return this.http
      .post<AdminImage>(this.url(`products/${productId}/images/`), form)
      .pipe(normalize);
  }
  updateImage(id: number, body: Partial<AdminImage>): Observable<AdminImage> {
    return this.http.patch<AdminImage>(this.url(`product-images/${id}/`), body).pipe(normalize);
  }
  deleteImage(id: number): Observable<void> {
    return this.http.delete<void>(this.url(`product-images/${id}/`)).pipe(normalize);
  }

  variants(productId: number): Observable<AdminVariant[]> {
    return this.http
      .get<AdminVariant[] | Paginated<AdminVariant>>(this.url(`products/${productId}/variants/`))
      .pipe(normalize, map(asList));
  }
  createVariant(productId: number, body: AdminVariantInput): Observable<AdminVariant> {
    return this.http
      .post<AdminVariant>(this.url(`products/${productId}/variants/`), body)
      .pipe(normalize);
  }
  updateVariant(id: number, body: Partial<AdminVariantInput>): Observable<AdminVariant> {
    return this.http.patch<AdminVariant>(this.url(`variants/${id}/`), body).pipe(normalize);
  }
  adjustStock(variantId: number, body: StockAdjustment): Observable<unknown> {
    return this.http
      .post(this.url(`variants/${variantId}/stock-adjustments/`), body)
      .pipe(normalize);
  }
  stockAlerts(): Observable<StockAlert[]> {
    return this.http
      .get<StockAlert[] | Paginated<StockAlert>>(this.url('stock/alerts/'))
      .pipe(normalize, map(asList));
  }

  // ---- Commandes ------------------------------------------------------------
  orders(query: Record<string, unknown>): Observable<AdminOrderList> {
    return this.http
      .get<AdminOrderList>(this.url('orders/'), { params: toParams(query) })
      .pipe(normalize);
  }
  order(id: string): Observable<AdminOrder> {
    return this.http.get<AdminOrder>(this.url(`orders/${id}/`)).pipe(normalize);
  }
  changeStatus(
    id: string,
    body: { status: OrderStatus; note?: string; reason?: string },
  ): Observable<AdminOrder> {
    return this.http.patch<AdminOrder>(this.url(`orders/${id}/status/`), body).pipe(normalize);
  }
  pickupLookup(code: string): Observable<AdminOrder> {
    const body = code.startsWith('INPHB-PICKUP:') ? { payload: code } : { code };
    return this.http.post<AdminOrder>(this.url('orders/pickup-lookup/'), body).pipe(normalize);
  }
  verifyPickup(id: string, pickup_code: string): Observable<AdminOrder> {
    return this.http
      .post<AdminOrder>(this.url(`orders/${id}/verify-pickup/`), { pickup_code })
      .pipe(normalize);
  }
  updateInternalNote(id: string, internal_note: string): Observable<AdminOrder> {
    return this.http
      .patch<AdminOrder>(this.url(`orders/${id}/`), { internal_note })
      .pipe(normalize);
  }

  // ---- Boxes et QR ------------------------------------------------------------
  boxes(): Observable<AdminBox[]> {
    return this.http
      .get<AdminBox[] | Paginated<AdminBox>>(this.url('boxes/'), {
        params: toParams({ page_size: 100 }),
      })
      .pipe(normalize, map(asList));
  }
  box(id: number): Observable<AdminBox> {
    return this.http.get<AdminBox>(this.url(`boxes/${id}/`)).pipe(normalize);
  }
  createBox(body: Partial<AdminBox>): Observable<AdminBox> {
    return this.http.post<AdminBox>(this.url('boxes/'), body).pipe(normalize);
  }
  updateBox(id: number, body: Partial<AdminBox>): Observable<AdminBox> {
    return this.http.patch<AdminBox>(this.url(`boxes/${id}/`), body).pipe(normalize);
  }
  boxQrCodes(boxId: number): Observable<AdminQrCode[]> {
    return this.http
      .get<AdminQrCode[] | Paginated<AdminQrCode>>(this.url(`boxes/${boxId}/qr-codes/`))
      .pipe(normalize, map(asList));
  }
  qrCodes(query: Record<string, unknown>): Observable<Paginated<AdminQrCode>> {
    return this.http
      .get<Paginated<AdminQrCode>>(this.url('qr-codes/'), { params: toParams(query) })
      .pipe(normalize);
  }
  createQr(body: { box_id: number; product_id: number; note?: string }): Observable<AdminQrCode> {
    return this.http.post<AdminQrCode>(this.url('qr-codes/'), body).pipe(normalize);
  }
  qrAction(id: number, action: 'deactivate' | 'activate' | 'regenerate'): Observable<AdminQrCode> {
    return this.http.post<AdminQrCode>(this.url(`qr-codes/${id}/${action}/`), {}).pipe(normalize);
  }
  reassignQr(id: number, body: { box_id?: number; product_id?: number }): Observable<AdminQrCode> {
    return this.http.post<AdminQrCode>(this.url(`qr-codes/${id}/reassign/`), body).pipe(normalize);
  }
  qrHistory(id: number): Observable<QrHistoryEntry[]> {
    return this.http
      .get<QrHistoryEntry[] | Paginated<QrHistoryEntry> | { entries: QrHistoryEntry[] }>(
        this.url(`qr-codes/${id}/history/`),
      )
      .pipe(
        normalize,
        map((r) => (Array.isArray(r) ? r : 'entries' in r ? r.entries : r.results)),
      );
  }
  /** L'image QR est protégée par JWT : on la télécharge en Blob plutôt qu'en <img src>. */
  qrImage(url: string): Observable<Blob> {
    // L'URL renvoyée est absolue ; on la ramène à la base configurée pour que
    // l'intercepteur ajoute le jeton (et pour éviter d'envoyer le jeton ailleurs).
    const i = url.indexOf('/admin/qr-codes/');
    if (i < 0) return throwError(() => toApiError(new Error('URL d’image QR inattendue')));
    return this.http.get(`${this.base}${url.slice(i)}`, { responseType: 'blob' }).pipe(normalize);
  }

  // ---- Codes promo (promotions.manage) et clients (orders.view) — Phase 2
  promoCodes(query: Record<string, unknown>): Observable<Paginated<AdminPromo>> {
    return this.http
      .get<Paginated<AdminPromo>>(this.url('promo-codes/'), { params: toParams(query) })
      .pipe(normalize);
  }
  createPromo(body: AdminPromoInput): Observable<AdminPromo> {
    return this.http.post<AdminPromo>(this.url('promo-codes/'), body).pipe(normalize);
  }
  updatePromo(id: number, body: Partial<AdminPromoInput>): Observable<AdminPromo> {
    return this.http.patch<AdminPromo>(this.url(`promo-codes/${id}/`), body).pipe(normalize);
  }
  promoUsage(id: number): Observable<PromoUsage> {
    return this.http.get<PromoUsage>(this.url(`promo-codes/${id}/usage/`)).pipe(normalize);
  }
  customers(query: Record<string, unknown>): Observable<Paginated<AdminCustomerRow>> {
    return this.http
      .get<Paginated<AdminCustomerRow>>(this.url('customers/'), { params: toParams(query) })
      .pipe(normalize);
  }
  customer(id: number): Observable<AdminCustomerDetail> {
    return this.http.get<AdminCustomerDetail>(this.url(`customers/${id}/`)).pipe(normalize);
  }

  // ---- Traçabilité et statistiques -------------------------------------------
  trackingEvents(query: Record<string, unknown>): Observable<Paginated<AdminTrackingEvent>> {
    return this.http
      .get<Paginated<AdminTrackingEvent>>(this.url('tracking/events/'), { params: toParams(query) })
      .pipe(normalize);
  }
  dashboardSummary(query: { date_from?: string; date_to?: string }): Observable<DashboardSummary> {
    return this.http
      .get<DashboardSummary>(this.url('dashboard/summary/'), { params: toParams(query) })
      .pipe(normalize);
  }
  boxPerformance(query: Record<string, unknown>): Observable<BoxPerformance> {
    return this.http
      .get<BoxPerformance>(this.url('analytics/box-performance/'), { params: toParams(query) })
      .pipe(normalize);
  }
}