/**
 * Types du contrat API public — Spécification backend, parties E.3 et G.4.
 * Les noms de champs suivent exactement le JSON (snake_case) pour éviter toute
 * couche de traduction susceptible de diverger du serveur.
 */

export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export type Availability = 'in_stock' | 'low_stock' | 'out_of_stock' | 'coming_soon';
export type ClientChannel = 'web' | 'android' | 'ios';

export interface CategoryRef {
  id: number;
  slug: string;
  name: string;
}

export interface Category extends CategoryRef {
  product_count?: number;
  children?: Category[];
  description?: string;
}

export interface ImageRef {
  id?: number;
  url?: string;
  thumbnail_url?: string;
  alt?: string;
  width?: number;
  height?: number;
  is_main?: boolean;
}

export interface ProductSummary {
  id: number;
  slug: string;
  reference: string;
  name: string;
  short_description: string;
  category: CategoryRef;
  price_xof: number;
  compare_at_price_xof: number | null;
  is_on_sale?: boolean;
  currency: 'XOF';
  main_image: ImageRef | null;
  availability: Availability;
  availability_label: string;
  has_variants: boolean;
}

export interface ProductVariant {
  id: number;
  sku: string;
  label: string;
  size: string;
  color: string;
  model: string;
  price_xof: number;
  availability: Availability;
  availability_label: string;
  max_orderable_quantity: number;
}

export interface RelatedProduct {
  id: number;
  slug: string;
  name: string;
  price_xof: number;
  main_image: ImageRef | null;
}

export interface ProductDetail extends Omit<ProductSummary, 'main_image' | 'has_variants'> {
  description: string;
  images: ImageRef[];
  options: { sizes: string[]; colors: string[]; models: string[] };
  variants: ProductVariant[];
  is_coming_soon: boolean;
  related_products: RelatedProduct[];
  seo?: { title?: string; description?: string; canonical_path?: string };
}

export interface ProductQuery {
  search?: string;
  category?: string;
  min_price?: number;
  max_price?: number;
  availability?: Availability;
  featured?: boolean;
  ordering?: 'price' | '-price' | 'name' | '-created_at';
  page?: number;
  page_size?: number;
}

export interface PickupPoint {
  id: number;
  code?: string;
  name: string;
  address?: string;
  opening_hours?: string;
  instructions?: string;
  phone?: string;
}

export interface LegalPageRef {
  slug: string;
  title: string;
  url?: string;
}

export interface AppConfig {
  shop: { name: string; slogan: string; contact_phone?: string; contact_email?: string };
  currency: 'XOF';
  mobile: { min_supported_version: string; latest_version: string };
  features: {
    guest_checkout: boolean;
    online_payment: boolean;
    customer_accounts: boolean;
    delivery: boolean;
    promo_codes: boolean;
  };
  payment: { enabled: boolean; message: string };
  limits: { max_qty_per_line: number; max_lines_per_order: number };
  pickup_points: PickupPoint[];
  legal_pages: LegalPageRef[];
  maintenance_mode: boolean;
  /** Extension proposée : accroche montrée aux invités pour les avantages d'un compte. */
  promotions?: { account_offer: string | null };
}

/** Attribution renvoyée par GET /qr/{code}/resolve/ — à conserver telle quelle. */
export interface QrAttribution {
  source_qr_code: string;
  source_box_code: string;
  source_product_id: number;
  scanned_at: string;
}

export interface QrResolution {
  qr_code: string;
  box: { code: string; label: string; site: string };
  product: { id: number; slug: string; name: string };
  redirect_path: string;
  attribution: QrAttribution;
  visitor_id: string;
}

export type ClientEventType =
  'product_view' | 'add_to_cart' | 'remove_from_cart' | 'checkout_started';

export interface TrackingEventPayload {
  event_type: ClientEventType;
  product_id?: number;
  product_slug?: string;
  variant_id?: number;
  quantity?: number;
  source_qr_code?: string;
  metadata?: { screen?: string; client_timestamp?: string; app_version?: string };
}

export interface CartValidationLineIn {
  variant_id: number;
  quantity: number;
  source_qr_code?: string;
  expected_unit_price_xof?: number;
}

export interface CartIssue {
  code:
    | 'out_of_stock'
    | 'insufficient_stock'
    | 'product_unavailable'
    | 'quantity_limit_exceeded'
    | 'price_changed'
    | string;
  message: string;
}

export interface CartValidationLine {
  variant_id: number;
  product_name: string;
  variant_label: string;
  unit_price_xof: number;
  quantity: number;
  line_total_xof: number;
  availability: Availability;
  max_orderable_quantity: number;
  issues: CartIssue[];
}

/**
 * Résultat d'un code promo renvoyé par /cart/validate/ (Phase 2).
 * Champ « promo » et codes de refus : extension proposée, à confirmer avec l'équipe API.
 */
export type PromoRejection =
  | 'promo_invalid'
  | 'promo_inactive'
  | 'promo_expired'
  | 'promo_usage_limit'
  | 'promo_login_required'
  | 'promo_not_eligible'
  | 'promo_already_used'
  | 'promo_min_subtotal';

export interface PromoResult {
  code: string;
  status: 'applied' | 'rejected';
  label: string | null;
  discount_xof: number;
  reason: PromoRejection | null;
  message: string;
}

export interface CartValidation {
  items: CartValidationLine[];
  subtotal_xof: number;
  discount_xof: number;
  fees_xof: number;
  total_xof: number;
  currency: 'XOF';
  is_valid: boolean;
  promo?: PromoResult | null;
}

export type OrderStatus = 'pending' | 'preparing' | 'ready_for_pickup' | 'collected' | 'cancelled';
export type PaymentStatus = 'unpaid' | 'pending' | 'paid' | 'failed' | 'refunded';

export interface OrderCreatePayload {
  customer: { first_name: string; last_name: string; phone: string; email?: string };
  fulfillment_method: 'click_and_collect';
  pickup_point_id: number;
  items: { variant_id: number; quantity: number; source_qr_code?: string }[];
  customer_note?: string;
  accept_terms?: boolean;
  promo_code?: string;
}

export interface OrderLine {
  product_name: string;
  variant_label: string;
  sku?: string;
  unit_price_xof: number;
  quantity: number;
  line_total_xof: number;
  source?: { qr_code: string | null; box_code: string | null } | null;
}

/** Réponse de création (201) et de suivi détaillé (POST /orders/lookup/). */
export interface OrderConfirmation {
  public_reference: string;
  status: OrderStatus;
  status_label: string;
  payment_status: PaymentStatus;
  payment_status_label: string;
  payment_message?: string;
  fulfillment_method: 'click_and_collect';
  pickup_point: PickupPoint | null;
  pickup_code?: string;
  pickup_qr_payload?: string;
  items: OrderLine[];
  subtotal_xof: number;
  discount_xof: number;
  shipping_fee_xof: number;
  promo_code?: string | null;
  total_xof: number;
  currency: 'XOF';
  created_at: string;
  ready_at?: string | null;
  collected_at?: string | null;
  cancelled_at?: string | null;
  customer_display_name?: string;
  warnings?: { code: string; source_qr_code?: string }[];
}

/** Suivi public minimal (GET /orders/{ref}/) : pas de code de retrait, nom masqué. */
export type OrderTracking = Omit<OrderConfirmation, 'pickup_code' | 'pickup_qr_payload'>;