/**
 * Types de l'API d'administration (spécification G.3/G.4).
 * Lorsque la spécification ne détaille pas une réponse (listes admin, synthèse du
 * tableau de bord), les champs sont déduits des modèles E.2 et marqués facultatifs :
 * l'interface affiche « non fourni » plutôt que d'inventer une valeur.
 */
import { Availability, OrderStatus, PaymentStatus } from './api.models';

export type Capability =
  | 'catalog.view'
  | 'catalog.manage'
  | 'stock.view'
  | 'stock.manage'
  | 'orders.view'
  | 'orders.manage'
  | 'pickup.manage'
  | 'boxes.view'
  | 'boxes.manage'
  | 'tracking.view'
  | 'analytics.view'
  | 'analytics.export'
  | 'payments.view'
  | 'users.manage'
  | 'audit.view'
  | 'settings.manage'
  | 'promotions.manage';

export interface AdminUser {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  roles: string[];
  capabilities: Capability[];
  must_change_password: boolean;
}

export interface LoginResponse {
  access: string;
  refresh: string;
  access_expires_in: number;
  user: AdminUser;
}

export interface AdminCategory {
  id: number;
  name: string;
  slug: string;
  parent: number | null;
  description?: string;
  position?: number;
  is_active: boolean;
  product_count?: number;
}

export interface AdminImage {
  id: number;
  url: string;
  thumbnail_url?: string;
  alt_text?: string;
  is_main: boolean;
  position?: number;
}

export interface AdminVariant {
  id: number;
  sku: string;
  size: string;
  color: string;
  model: string;
  label: string;
  price_xof: number | null;
  effective_price_xof?: number;
  stock_quantity: number;
  low_stock_threshold: number | null;
  is_active: boolean;
  position?: number;
  availability?: Availability;
  availability_label?: string;
}

export interface AdminProduct {
  id: number;
  reference: string;
  name: string;
  slug: string;
  category: number | { id: number; name: string; slug?: string };
  short_description: string;
  description: string;
  price_xof: number;
  compare_at_price_xof: number | null;
  is_active: boolean;
  is_featured: boolean;
  is_coming_soon: boolean;
  images?: AdminImage[];
  variants?: AdminVariant[];
  availability?: Availability;
  availability_label?: string;
  total_stock?: number;
  created_at?: string;
  updated_at?: string;
}

export interface AdminProductInput {
  reference: string;
  name: string;
  slug?: string;
  category: number;
  short_description: string;
  description: string;
  price_xof: number;
  compare_at_price_xof: number | null;
  is_active: boolean;
  is_featured: boolean;
  is_coming_soon: boolean;
  variants?: AdminVariantInput[];
}

export interface AdminVariantInput {
  sku: string;
  size?: string;
  color?: string;
  model?: string;
  price_xof?: number | null;
  low_stock_threshold?: number | null;
  is_active?: boolean;
  initial_stock?: number;
}

export interface StockAdjustment {
  new_quantity?: number;
  delta?: number;
  reason: 'restock' | 'manual_adjustment' | 'inventory_correction' | 'return';
  note?: string;
}

export interface StockAlert {
  variant_id?: number;
  id?: number;
  sku: string;
  label?: string;
  product_name?: string;
  product?: { id: number; name: string };
  stock_quantity: number;
  low_stock_threshold?: number | null;
  availability?: Availability;
}

export interface OrderSource {
  qr_code?: string | null;
  box_code?: string | null;
  box_label?: string | null;
}

export interface AdminOrderItem {
  id?: number;
  product_name: string;
  product_reference?: string;
  variant_label: string;
  sku: string;
  unit_price_xof: number;
  quantity: number;
  line_total_xof: number;
  source?: OrderSource | null;
}

export interface AdminStatusHistory {
  from_status: OrderStatus | null;
  to_status: OrderStatus;
  from_status_label?: string;
  to_status_label?: string;
  changed_by?: string | null;
  note?: string;
  created_at: string;
}

export interface AdminOrder {
  id: string;
  public_reference: string;
  status: OrderStatus;
  status_label: string;
  payment_status: PaymentStatus;
  payment_status_label: string;
  fulfillment_method: string;
  channel?: string;
  customer_first_name?: string;
  customer_last_name?: string;
  customer_phone?: string;
  customer_email?: string;
  customer?: { first_name: string; last_name: string; phone: string; email?: string };
  pickup_point?: { id: number; name: string } | null;
  pickup_code?: string;
  total_xof: number;
  subtotal_xof?: number;
  discount_xof?: number;
  promo_code?: string | null;
  items?: AdminOrderItem[];
  items_count?: number;
  source_box?: { id?: number; code: string; label?: string } | null;
  status_history?: AdminStatusHistory[];
  customer_note?: string;
  internal_note?: string;
  cancellation_reason?: string;
  created_at: string;
  ready_at?: string | null;
  collected_at?: string | null;
  cancelled_at?: string | null;
}

export interface AdminOrderList {
  count: number;
  next: string | null;
  previous: string | null;
  results: AdminOrder[];
  meta?: { status_counts?: Partial<Record<OrderStatus, number>> };
}

export interface AdminBox {
  id: number;
  code: string;
  label: string;
  site: string;
  location_details: string;
  is_active: boolean;
  notes?: string;
  active_qr_count?: number;
  products?: { id: number; name: string; slug?: string }[];
}

export interface AdminQrCode {
  id: number;
  code: string;
  is_active: boolean;
  public_url: string;
  image_png_url: string;
  image_svg_url: string;
  box: { id: number; code: string; label: string };
  product: { id: number; slug: string; name: string };
  replaced_by: number | { id: number; code: string } | null;
  scans_count: number;
  note?: string;
  created_at: string;
}

export interface QrHistoryEntry {
  action: string;
  actor_email?: string;
  changes?: Record<string, [unknown, unknown]>;
  created_at: string;
}

export interface Rates {
  scan_to_view: number | null;
  view_to_cart: number | null;
  scan_to_order: number | null;
}

export interface BoxPerformanceRow {
  box: { id: number; code: string; label: string };
  product?: { id: number; name: string; slug?: string };
  scans: number;
  unique_visitors: number;
  product_views: number;
  add_to_cart: number;
  orders_attributed: number;
  units_attributed: number;
  order_value_attributed_xof: number;
  paid_revenue_xof: number;
  rates: Rates;
}

export interface BoxPerformance {
  period: { date_from: string; date_to: string };
  group_by: 'box' | 'box_product';
  definitions: Record<string, string>;
  results: BoxPerformanceRow[];
  totals: Partial<Omit<BoxPerformanceRow, 'box' | 'product'>>;
}

/** Synthèse du tableau de bord : forme exacte non publiée dans la spécification — tout est facultatif. */
export interface DashboardSummary {
  period?: { date_from: string; date_to: string };
  definitions?: Record<string, string>;
  orders_count?: number;
  order_value_xof?: number;
  paid_revenue_xof?: number;
  /** Remises accordées par codes promo sur la période (commandes non annulées). */
  discounts_xof?: number;
  promo_orders_count?: number;
  average_order_value_xof?: number | null;
  orders_by_status?:
    { status: OrderStatus; label?: string; count: number }[] | Partial<Record<OrderStatus, number>>;
  orders_to_prepare?: number;
  orders_ready?: number;
  orders_collected?: number;
  low_stock_variants?: number;
  out_of_stock_variants?: number;
  scans?: number;
  top_products_sold?: { product_id?: number; name: string; units: number; value_xof?: number }[];
  top_products_viewed?: { product_id?: number; name: string; views: number }[];
  sales_by_category?: { category: string; value_xof: number; units?: number }[];
  sales_by_pickup_point?: { pickup_point: string; orders: number; value_xof?: number }[];
  sales_by_payment_method?: { method: string; value_xof: number }[];
}

export type EventType =
  | 'qr_scan'
  | 'product_view'
  | 'add_to_cart'
  | 'remove_from_cart'
  | 'checkout_started'
  | 'order_created';

export interface AdminTrackingEvent {
  id: number;
  event_type: EventType;
  occurred_at: string;
  visitor_id: string;
  channel: string;
  qr?: { id?: number; code: string } | string | null;
  box?: { id?: number; code: string; label?: string } | string | null;
  product?: { id: number; name: string } | string | null;
  variant?: { id: number; label?: string; sku?: string } | string | null;
  order?: { public_reference: string } | string | null;
  quantity?: number | null;
}

/**
 * Code promo (PromoCode, Phase 2) avec l'extension proposée : audience,
 * per_customer_limit, loyalty_min_orders — à confirmer avec l'équipe API.
 */
export type PromoAudience = 'all' | 'customers' | 'new_customers' | 'loyal_customers';

export interface AdminPromo {
  id: number;
  code: string;
  label: string;
  discount_type: 'percent' | 'fixed';
  value: number;
  min_subtotal_xof: number | null;
  max_discount_xof: number | null;
  valid_from: string | null;
  valid_until: string | null;
  usage_limit: number | null;
  usage_count: number;
  is_active: boolean;
  audience: PromoAudience;
  audience_label?: string;
  per_customer_limit: number | null;
  loyalty_min_orders: number | null;
  created_at?: string;
}

export type AdminPromoInput = Omit<
  AdminPromo,
  'id' | 'usage_count' | 'audience_label' | 'created_at'
>;

export interface PromoUsage {
  promo: AdminPromo;
  totals: {
    orders: number;
    discount_xof: number;
    order_value_xof: number;
    guest_orders: number;
    customer_orders: number;
  };
  results: {
    order_id: string;
    public_reference: string;
    created_at: string;
    status: string;
    status_label: string;
    customer_name: string;
    customer_id: number | null;
    is_guest: boolean;
    subtotal_xof: number;
    discount_xof: number;
    total_xof: number;
  }[];
}

export interface AdminCustomerRow {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  phone: string;
  date_joined: string;
  marketing_consent: boolean;
  orders_count: number;
  collected_orders_count: number;
  total_ordered_xof: number;
  savings_xof: number;
  last_order_at: string | null;
}

export interface AdminCustomerDetail {
  customer: {
    id: number;
    email: string;
    first_name: string;
    last_name: string;
    phone: string;
    date_joined?: string;
    marketing_consent: boolean;
    marketing_consent_at: string | null;
    notification_preferences: { email: boolean; sms: boolean; whatsapp: boolean };
  };
  /** Même forme que l'historique côté client (GET /me/purchase-history/). */
  history: import('../customer/customer-auth').PurchaseHistory;
  orders: {
    id: string;
    public_reference: string;
    created_at: string;
    status: import('./api.models').OrderStatus;
    status_label: string;
    payment_status: import('./api.models').PaymentStatus;
    payment_status_label: string;
    total_xof: number;
    discount_xof: number;
    promo_code: string | null;
  }[];
}