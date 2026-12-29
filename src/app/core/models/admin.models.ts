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
  | 'analytics.view'
  | 'analytics.export'
  | 'payments.view'
  | 'users.manage'
  | 'audit.view'
  | 'settings.manage'
  | 'promotions.manage'
  | 'delivery.view'
  | 'delivery.manage'
  | 'reviews.manage'
  | 'courier.panel';

export interface AdminUser {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  roles: string[];
  capabilities: Capability[];
  is_superuser?: boolean;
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
  image_url?: string | null;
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
  /** Miniature de la photo principale (null sans photo). */
  thumbnail_url?: string | null;
  variant_count?: number;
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
  product?: { id: number; name: string; reference?: string; thumbnail_url?: string | null };
  stock_quantity: number;
  low_stock_threshold?: number | null;
  threshold?: number;
  is_coming_soon?: boolean;
  availability?: Availability;
}

export interface OrderSource {
  qr_code?: string | null;
  box_code?: string | null;
  box_label?: string | null;
}

export interface AdminOrderItem {
  id?: number;
  product_id?: number | null;
  variant_id?: number | null;
  product_name: string;
  product_reference?: string;
  variant_label: string;
  sku: string;
  unit_price_xof: number;
  quantity: number;
  line_total_xof: number;
  /** Photo du produit (miniature). */
  image_url?: string | null;
  source?: OrderSource | null;
}

/** Aperçu d'un article (listes) : photo, nom, variante, quantité. */
export interface ItemPreview {
  product_name: string;
  variant_label: string;
  quantity: number;
  image_url: string | null;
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
  payment_method?: string;
  payment_method_label?: string;
  fulfillment_method: string;
  channel?: string;
  customer_first_name?: string;
  customer_last_name?: string;
  customer_phone?: string;
  customer_email?: string;
  customer?: {
    first_name: string;
    last_name: string;
    phone: string;
    email?: string;
    affiliation?: string;
    affiliation_label?: string;
  };
  pickup_point?: { id: number; name: string } | null;
  pickup_code?: string;
  total_xof: number;
  subtotal_xof?: number;
  discount_xof?: number;
  promo_code?: string | null;
  items?: AdminOrderItem[];
  items_count?: number;
  items_preview?: ItemPreview[];
  source_box?: { id?: number; code: string; label?: string } | null;
  status_history?: AdminStatusHistory[];
  allowed_transitions?: OrderStatus[];
  fulfillment_method_label?: string;
  /** Livraison : expédition et suivi (null pour un retrait en boutique). */
  shipment?: AdminShipment | null;
  customer_note?: string;
  internal_note?: string;
  cancellation_reason?: string;
  created_at: string;
  ready_at?: string | null;
  pickup_deadline_at?: string | null;
  collected_at?: string | null;
  cancelled_at?: string | null;
}

export interface AdminShipment extends Omit<
  import('./api.models').OrderDelivery,
  'zone' | 'events'
> {
  zone: { id: number; code: string; name: string; kind?: 'campus' | 'national' } | null;
  latitude?: string | null;
  directions_url?: string;
  events: (import('./api.models').DeliveryEvent & {
    id: number;
    note: string;
    source: string;
    created_by: string | null;
  })[];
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
  /** QR d'articles actifs (le QR de la box n'est pas compté). */
  active_qr_count?: number;
  /** Scans de tous les QR de la box, le sien compris. */
  scans_count?: number;
  products?: { id: number; name: string; slug?: string; thumbnail_url?: string | null }[];
}

export interface AdminQrCode {
  id: number;
  code: string;
  is_active: boolean;
  public_url: string;
  image_png_url: string;
  image_svg_url: string;
  box: { id: number; code: string; label: string };
  /** box : QR de la box, qui ouvre la boutique. product : QR d'un article exposé. */
  kind: 'box' | 'product';
  product: { id: number; slug: string; name: string; thumbnail_url?: string | null } | null;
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

export interface BoxPerformanceRow {
  box: { id: number; code: string; label: string };
  /** Regroupement par QR code : null = QR de la box elle-même. */
  product?: { id: number; name: string; slug?: string } | null;
  scans: number;
  box_scans: number;
  product_scans: number;
  unique_visitors: number;
  orders_attributed: number;
  units_attributed: number;
  order_value_attributed_xof: number;
  paid_revenue_xof: number;
  rates: { scan_to_order: number | null };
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
  qr?: {
    scans: number;
    box_scans: number;
    product_scans: number;
    unique_visitors: number;
    orders_attributed: number;
  };
  /** Comptes clients actifs, par profil déclaré à l'inscription. */
  customers?: {
    total: number;
    /** Comptes créés sur la période. */
    new: number;
    internal: number;
    external: number;
    by_affiliation: {
      affiliation: string;
      label: string;
      internal: boolean;
      total: number;
      new: number;
      orders: number;
      value_xof: number;
    }[];
    orders_without_affiliation: number;
  };
  /** Commandes non annulées jour par jour (jours vides à 0). */
  daily?: { date: string; orders: number; value_xof: number }[];
  top_products_sold?: { product_id?: number; name: string; units: number; value_xof?: number }[];
  sales_by_category?: { category: string; value_xof: number; units?: number }[];
  sales_by_pickup_point?: { pickup_point: string; orders: number; value_xof?: number }[];
  sales_by_payment_method?: { method: string; value_xof: number }[];
}

export interface ActivityEntry {
  id: number;
  created_at: string;
  actor_id: number;
  actor_name: string;
  actor_email: string;
  module: string;
  action: string;
  action_label: string;
  object_type: string;
  object_id: string;
  object_repr: string;
  changes: {
    field: string;
    label: string;
    before: string | null;
    after: string | null;
  }[];
  ip_address: string | null;
}

export interface ActivityOptions {
  actors: { id: number; name: string; role: string }[];
  modules: string[];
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
  /** « mme », « m » ou vide si non renseignée. */
  civility?: string;
  civility_label?: string;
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
  /** Même forme que le profil côté client (GET /me/). */
  customer: import('../customer/customer-auth').Customer;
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
    items?: ItemPreview[];
  }[];
  /** Adresses enregistrées par le client. */
  addresses?: import('../customer/customer-auth').CustomerAddress[];
}

// ---- Livraisons et livreurs ------------------------------------------------

export type CourierKind = 'internal' | 'external';
export type CourierProfileType = 'student' | 'agent' | 'independent' | 'company';
export type Vehicle = 'foot' | 'bike' | 'motorbike' | 'car' | 'van';

export interface DeliverySettings {
  delivery_enabled: boolean;
  campus_delivery_enabled: boolean;
  national_delivery_enabled: boolean;
  auto_dispatch_enabled: boolean;
  /** Jours pour récupérer une commande payable au retrait / à la livraison (0 : sans limite). */
  pickup_hold_days?: number;
}

export interface AdminCampusPlace {
  id: number;
  zone: number;
  name: string;
  description: string;
  is_active: boolean;
  position: number;
}

export interface AdminDeliveryZone {
  id: number;
  code: string;
  name: string;
  kind: 'campus' | 'national';
  kind_label: string;
  description: string;
  fee_xof: number;
  min_days: number;
  max_days: number;
  is_active: boolean;
  position: number;
  places: AdminCampusPlace[];
  couriers_count: number;
}

export interface CourierRow {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  full_name: string;
  kind: CourierKind;
  kind_label: string;
  profile_type: CourierProfileType;
  profile_type_label: string;
  company_name: string;
  student_number: string;
  phone: string;
  vehicle: Vehicle;
  vehicle_label: string;
  zones: { id: number; name: string; kind: string }[];
  max_active_deliveries: number;
  is_active: boolean;
  is_available: boolean;
  available_since: string | null;
  active_from: string | null;
  active_until: string | null;
  period_state: 'upcoming' | 'current' | 'expired';
  can_work: boolean;
  account_active: boolean;
  must_change_password: boolean;
  last_login: string | null;
  notes: string;
  open_deliveries: number;
  delivered_today: number;
  delivered_total: number;
  created_at: string;
  /** Références des commandes en cours (tableau de bord). */
  deliveries?: string[];
  /** Renvoyé une seule fois (création, réinitialisation). */
  temporary_password?: string;
}

export interface CourierInput {
  email?: string;
  first_name: string;
  last_name: string;
  phone: string;
  kind?: CourierKind;
  profile_type: CourierProfileType;
  company_name?: string;
  student_number?: string;
  vehicle: Vehicle;
  zones: number[];
  max_active_deliveries: number;
  is_active: boolean;
  active_from: string | null;
  active_until: string | null;
  notes?: string;
}

export interface CourierRef {
  id: number;
  full_name: string;
  phone: string;
  kind: CourierKind;
  vehicle_label: string;
}

export interface DeliverySuggestion {
  courier: CourierRef;
  score: number;
  load: number;
  max_active_deliveries: number;
  reasons: string[];
}

export interface DeliveryCard {
  order_id: string;
  public_reference: string;
  order_status: string;
  order_status_label: string;
  shipment_status: string;
  shipment_status_label: string;
  zone: { id: number; name: string; kind: 'campus' | 'national' } | null;
  city: string;
  district: string;
  room_code: string;
  campus_place: string;
  landmark: string;
  address_line?: string;
  instructions?: string;
  recipient_name: string;
  recipient_phone?: string;
  /** Position GPS partagée par le client : itinéraire jusqu'au point exact. */
  has_location?: boolean;
  /** Itinéraire Google Maps (vide sur le campus sans position). */
  directions_url?: string;
  pickup_deadline_at?: string | null;
  items_count: number;
  /** Articles du colis avec leur photo : le livreur reconnaît ce qu'il remet. */
  items?: ItemPreview[];
  total_xof: number;
  fee_xof: number;
  payment_status: string;
  payment_method_label: string;
  customer_affiliation_label: string;
  ready_at: string | null;
  waiting_minutes: number | null;
  estimated_delivery_date: string | null;
  delivery_attempts: number;
  courier: CourierRef | null;
  assignment: {
    mode: string;
    mode_label: string;
    assigned_at: string;
    picked_up_at: string | null;
    completed_at: string | null;
    score: number | null;
  } | null;
  suggestions?: DeliverySuggestion[];
  released_at?: string | null;
  release_reason?: string;
}

export interface DeliveryBoard {
  generated_at: string;
  settings: DeliverySettings;
  counts: {
    preparing: number;
    queue: number;
    in_progress: number;
    delivered_today: number;
    fees_today_xof: number;
    couriers_available: number;
    couriers_active: number;
  };
  queue: DeliveryCard[];
  in_progress: DeliveryCard[];
  couriers: CourierRow[];
}

export interface DispatchResult {
  assigned: { public_reference: string; courier_id: number; courier: string }[];
  waiting: string[];
}

// ---- Personnel & rôles (users.manage) ---------------------------------------

export interface StaffRole {
  code: string;
  label: string;
  description: string;
  capabilities: { code: Capability; label: string }[];
}

export interface StaffRow {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  phone: string;
  roles: string[];
  role_labels: string[];
  capabilities: Capability[];
  is_active: boolean;
  is_superuser: boolean;
  must_change_password: boolean;
  last_login: string | null;
  created_at: string;
  /** Renvoyé une seule fois (création, réinitialisation). */
  temporary_password?: string;
}

export interface StaffInput {
  email?: string;
  first_name: string;
  last_name: string;
  phone: string;
  roles: string[];
  is_active?: boolean;
}

/** Avis client vu par la modération (GET /admin/reviews/). */
export interface AdminReview {
  id: number;
  product: { id: number; slug: string; name: string };
  customer: { id: number; name: string; email: string };
  rating: number;
  comment: string;
  verified_purchase: boolean;
  status: 'pending' | 'published' | 'hidden';
  status_label: string;
  moderation_reason: string;
  moderated_at: string | null;
  moderated_by: string;
  reply: string;
  replied_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminReviewPage {
  stats: { pending: number; published: number; hidden: number; unanswered_low: number };
  count: number;
  next: string | null;
  previous: string | null;
  results: AdminReview[];
}

export interface AdminReviewUpdate {
  status?: 'published' | 'hidden';
  moderation_reason?: string;
  reply?: string;
}
