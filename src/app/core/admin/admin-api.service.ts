import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, from, map, mergeMap, throwError } from 'rxjs';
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
  ActivityEntry,
  ActivityOptions,
  AdminVariant,
  AdminVariantInput,
  BoxPerformance,
  DashboardSummary,
  QrHistoryEntry,
  StockAdjustment,
  StockAlert,
  AdminCampusPlace,
  AdminDeliveryZone,
  CourierInput,
  CourierRow,
  DeliveryBoard,
  DeliveryCard,
  DeliverySettings,
  DeliverySuggestion,
  DispatchResult,
  StaffInput,
  StaffRole,
  StaffRow,
  AdminReview,
  AdminReviewPage,
  AdminReviewUpdate,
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
  /** Ruptures puis stocks bas, en une liste (l'API renvoie { counts, out_of_stock, low_stock }). */
  stockAlerts(): Observable<StockAlert[]> {
    type Raw =
      | StockAlert[]
      | Paginated<StockAlert>
      | { out_of_stock?: StockAlert[]; low_stock?: StockAlert[] };
    const tag = (rows: StockAlert[] | undefined, level: 'out_of_stock' | 'low_stock') =>
      (rows ?? []).map((r) => ({
        ...r,
        product_name: r.product_name ?? r.product?.name,
        availability: r.is_coming_soon ? ('coming_soon' as const) : level,
      }));
    return this.http.get<Raw>(this.url('stock/alerts/')).pipe(
      normalize,
      map((r) =>
        Array.isArray(r) || 'results' in r
          ? asList(r as StockAlert[] | Paginated<StockAlert>)
          : [...tag(r.out_of_stock, 'out_of_stock'), ...tag(r.low_stock, 'low_stock')],
      ),
    );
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
  /** Sans product_id : QR de la box elle-même. */
  createQr(body: { box_id: number; product_id?: number; note?: string }): Observable<AdminQrCode> {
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

  // ---- Avis clients ----------------------------------------------------------
  reviews(query: Record<string, unknown>): Observable<AdminReviewPage> {
    return this.http
      .get<AdminReviewPage>(this.url('reviews/'), { params: toParams(query) })
      .pipe(normalize);
  }
  updateReview(id: number, body: AdminReviewUpdate): Observable<AdminReview> {
    return this.http.patch<AdminReview>(this.url(`reviews/${id}/`), body).pipe(normalize);
  }

  // ---- Traçabilité et statistiques -------------------------------------------
  activity(query: Record<string, unknown>): Observable<Paginated<ActivityEntry>> {
    return this.http
      .get<Paginated<ActivityEntry>>(this.url('audit/'), { params: toParams(query) })
      .pipe(normalize);
  }
  activityOptions(): Observable<ActivityOptions> {
    return this.http.get<ActivityOptions>(this.url('audit/options/')).pipe(normalize);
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

  // ---- Exports Excel / CSV (analytics.export) --------------------------------
  /**
   * Fichier produit par le serveur : classeur Excel (.xlsx, par défaut) ou CSV (« ; », UTF-8).
   * Téléchargé en Blob : la route est protégée par JWT, un simple lien ne transmettrait pas le jeton.
   */
  exportFile(
    name: ExportName,
    format: ExportFormat = 'xlsx',
    query: Record<string, unknown> = {},
  ): Observable<ExportFile> {
    return this.http
      .get(this.url(`exports/${name}.${format}`), {
        params: toParams(query),
        responseType: 'blob',
        observe: 'response',
      })
      .pipe(
        map((r) => ({
          blob: r.body ?? new Blob([]),
          filename: filenameFrom(r.headers.get('Content-Disposition')) ?? `${name}.${format}`,
        })),
        // En cas d'erreur, le corps JSON arrive lui aussi en Blob : on le relit pour garder le message.
        catchError((e) =>
          from(withJsonError(e)).pipe(mergeMap((err) => throwError(() => toApiError(err)))),
        ),
      );
  }
  // ---- Livraisons et livreurs ---------------------------------------------
  deliverySettings(): Observable<DeliverySettings> {
    return this.http.get<DeliverySettings>(this.url('delivery/settings/')).pipe(normalize);
  }
  updateDeliverySettings(body: Partial<DeliverySettings>): Observable<DeliverySettings> {
    return this.http.patch<DeliverySettings>(this.url('delivery/settings/'), body).pipe(normalize);
  }
  deliveryBoard(): Observable<DeliveryBoard> {
    return this.http.get<DeliveryBoard>(this.url('delivery/board/')).pipe(normalize);
  }
  deliveryZones(): Observable<AdminDeliveryZone[]> {
    return this.http.get<AdminDeliveryZone[]>(this.url('delivery/zones/')).pipe(normalize);
  }
  createDeliveryZone(body: Partial<AdminDeliveryZone>): Observable<AdminDeliveryZone> {
    return this.http.post<AdminDeliveryZone>(this.url('delivery/zones/'), body).pipe(normalize);
  }
  updateDeliveryZone(id: number, body: Partial<AdminDeliveryZone>): Observable<AdminDeliveryZone> {
    return this.http
      .patch<AdminDeliveryZone>(this.url(`delivery/zones/${id}/`), body)
      .pipe(normalize);
  }
  createCampusPlace(body: Partial<AdminCampusPlace>): Observable<AdminCampusPlace> {
    return this.http.post<AdminCampusPlace>(this.url('delivery/places/'), body).pipe(normalize);
  }
  updateCampusPlace(id: number, body: Partial<AdminCampusPlace>): Observable<AdminCampusPlace> {
    return this.http
      .patch<AdminCampusPlace>(this.url(`delivery/places/${id}/`), body)
      .pipe(normalize);
  }
  // ---- Personnel & rôles (users.manage) ---------------------------------------
  staff(): Observable<StaffRow[]> {
    return this.http.get<StaffRow[]>(this.url('staff/')).pipe(normalize);
  }
  staffRoles(): Observable<StaffRole[]> {
    return this.http.get<StaffRole[]>(this.url('staff/roles/')).pipe(normalize);
  }
  createStaff(body: StaffInput): Observable<StaffRow> {
    return this.http.post<StaffRow>(this.url('staff/'), body).pipe(normalize);
  }
  updateStaff(id: number, body: Partial<StaffInput>): Observable<StaffRow> {
    return this.http.patch<StaffRow>(this.url(`staff/${id}/`), body).pipe(normalize);
  }
  resetStaffPassword(id: number): Observable<StaffRow> {
    return this.http.post<StaffRow>(this.url(`staff/${id}/reset-password/`), {}).pipe(normalize);
  }

  couriers(): Observable<CourierRow[]> {
    return this.http.get<CourierRow[]>(this.url('delivery/couriers/')).pipe(normalize);
  }
  createCourier(body: CourierInput): Observable<CourierRow> {
    return this.http.post<CourierRow>(this.url('delivery/couriers/'), body).pipe(normalize);
  }
  updateCourier(id: number, body: Partial<CourierInput>): Observable<CourierRow> {
    return this.http.patch<CourierRow>(this.url(`delivery/couriers/${id}/`), body).pipe(normalize);
  }
  resetCourierPassword(id: number): Observable<CourierRow> {
    return this.http
      .post<CourierRow>(this.url(`delivery/couriers/${id}/reset-password/`), {})
      .pipe(normalize);
  }
  courierAssignments(id: number): Observable<DeliveryCard[]> {
    return this.http
      .get<DeliveryCard[]>(this.url(`delivery/couriers/${id}/assignments/`))
      .pipe(normalize);
  }
  deliverySuggestions(orderId: string, all = false): Observable<DeliverySuggestion[]> {
    return this.http
      .get<DeliverySuggestion[]>(this.url(`delivery/shipments/${orderId}/suggestions/`), {
        params: toParams(all ? { all: 1 } : {}),
      })
      .pipe(normalize);
  }
  assignDelivery(
    orderId: string,
    body: { courier_id: number; force?: boolean; reason?: string },
  ): Observable<DeliveryCard> {
    return this.http
      .post<DeliveryCard>(this.url(`delivery/shipments/${orderId}/assign/`), body)
      .pipe(normalize);
  }
  releaseDelivery(orderId: string, reason: string): Observable<DeliveryCard> {
    return this.http
      .post<DeliveryCard>(this.url(`delivery/shipments/${orderId}/release/`), { reason })
      .pipe(normalize);
  }
  dispatchDeliveries(): Observable<DispatchResult> {
    return this.http
      .post<DispatchResult>(this.url('delivery/shipments/dispatch/'), {})
      .pipe(normalize);
  }

  // ---- Espace livreur -----------------------------------------------------
  courierMe(): Observable<CourierRow> {
    return this.http.get<CourierRow>(this.url('courier/me/')).pipe(normalize);
  }
  setCourierAvailability(is_available: boolean): Observable<CourierRow> {
    return this.http.patch<CourierRow>(this.url('courier/me/'), { is_available }).pipe(normalize);
  }
  courierQueue(): Observable<DeliveryCard[]> {
    return this.http.get<DeliveryCard[]>(this.url('courier/queue/')).pipe(normalize);
  }
  courierDeliveries(): Observable<{ active: DeliveryCard[]; done: DeliveryCard[] }> {
    return this.http
      .get<{ active: DeliveryCard[]; done: DeliveryCard[] }>(this.url('courier/deliveries/'))
      .pipe(normalize);
  }
  courierAction(
    orderId: string,
    step: 'claim' | 'pickup' | 'start' | 'deliver' | 'fail' | 'release',
    body: { note?: string; code?: string; received_by?: string; reason?: string } = {},
  ): Observable<DeliveryCard> {
    return this.http
      .post<DeliveryCard>(this.url(`courier/deliveries/${orderId}/${step}/`), body)
      .pipe(normalize);
  }
}

export type ExportName = 'orders' | 'box-performance' | 'products' | 'stock-movements';
/** Excel (.xlsx) par défaut ; le CSV reste proposé pour les autres outils. */
export type ExportFormat = 'xlsx' | 'csv';
export interface ExportFile {
  blob: Blob;
  filename: string;
}

function filenameFrom(disposition: string | null): string | null {
  const match = /filename="?([^";]+)"?/i.exec(disposition ?? '');
  return match ? match[1] : null;
}

async function withJsonError(e: unknown): Promise<unknown> {
  if (!(e instanceof HttpErrorResponse) || !(e.error instanceof Blob)) return e;
  try {
    const error = JSON.parse(await e.error.text());
    return new HttpErrorResponse({
      error,
      status: e.status,
      statusText: e.statusText,
      url: e.url ?? undefined,
    });
  } catch {
    return e;
  }
}

/** Propose le fichier à l'enregistrement dans le navigateur. */
export function saveFile({ blob, filename }: ExportFile): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
