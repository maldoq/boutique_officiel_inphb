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
  /** Avis publiés : moyenne (null sans avis) et nombre. */
  rating?: RatingSummary;
}

export interface RatingSummary {
  average: number | null;
  count: number;
}

/** Synthèse renvoyée avec la liste des avis : répartition de « 5 » à « 1 » étoile. */
export interface RatingDistribution extends RatingSummary {
  distribution: Record<'5' | '4' | '3' | '2' | '1', number>;
}

export interface ReviewReply {
  text: string;
  replied_at: string;
}

/** Avis affiché sur la fiche produit (prénom + initiale, jamais l'e-mail). */
export interface PublicReview {
  id: number;
  rating: number;
  comment: string;
  author_name: string;
  author_badge: string;
  verified_purchase: boolean;
  created_at: string;
  edited: boolean;
  reply: ReviewReply | null;
}

export interface ReviewPage extends Paginated<PublicReview> {
  summary: RatingDistribution;
}

export type ReviewOrdering = 'recent' | 'best' | 'worst';

/** Avis vu par son auteur (statut et motif de masquage). */
export interface MyReview {
  id: number;
  product: { id: number; slug: string; name: string };
  rating: number;
  comment: string;
  verified_purchase: boolean;
  status: 'pending' | 'published' | 'hidden';
  status_label: string;
  moderation_reason: string;
  created_at: string;
  updated_at: string;
  reply: ReviewReply | null;
}

export interface MyReviewState {
  review: MyReview | null;
  verified_purchase: boolean;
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
  /** Note moyenne minimale (avis publiés). */
  min_rating?: number;
  ordering?: 'price' | '-price' | 'name' | '-created_at' | '-rating';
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
    /** Avis clients : lecture pour tous, écriture avec un compte client. */
    reviews?: boolean;
    reviews_premoderation?: boolean;
  };
  payment: {
    enabled: boolean;
    message: string;
    /** Moyens proposés à la commande ; online = false : choix enregistré sans demande de paiement. */
    methods?: { id: string; label: string; kind: 'mobile_money' | 'on_pickup'; online: boolean }[];
  };
  limits: { max_qty_per_line: number; max_lines_per_order: number; pickup_hold_days?: number };
  pickup_points: PickupPoint[];
  /** Zones desservies (vide tant que features.delivery est faux). */
  delivery_zones?: DeliveryZone[];
  legal_pages: LegalPageRef[];
  maintenance_mode: boolean;
  /** Extension proposée : accroche montrée aux invités pour les avantages d'un compte. */
  promotions?: { account_offer: string | null };
}

/** Attribution renvoyée par GET /qr/{code}/resolve/ — à conserver telle quelle. */
export interface QrAttribution {
  source_qr_code: string;
  source_box_code: string;
  /** null : QR de la box, valable pour tout article commandé ensuite. */
  source_product_id: number | null;
  scanned_at: string;
}

export interface QrResolution {
  qr_code: string;
  box: { code: string; label: string; site: string };
  /** null : QR de la box, qui ouvre la boutique. */
  product: { id: number; slug: string; name: string } | null;
  redirect_path: string;
  attribution: QrAttribution;
  visitor_id: string;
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

export type OrderStatus =
  | 'pending'
  | 'preparing'
  | 'ready_for_pickup'
  | 'collected'
  | 'shipped'
  | 'delivered'
  | 'cancelled';
export type FulfillmentMethod = 'click_and_collect' | 'delivery';

/** Suivi de livraison (Phase 2) : public avec la référence, détaillé avec le téléphone ou le compte. */
export interface DeliveryEvent {
  status: string;
  status_label: string;
  occurred_at: string;
  location: string;
}
export interface OrderDelivery {
  status: string;
  status_label: string;
  zone: string | null;
  city: string;
  carrier: string;
  tracking_number: string;
  tracking_url: string;
  estimated_delivery_date: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  delivery_attempts: number;
  events: DeliveryEvent[];
  recipient_name?: string;
  recipient_phone?: string;
  district?: string;
  address_line?: string;
  landmark?: string;
  instructions?: string;
  room_code?: string;
  campus_place?: string;
  has_location?: boolean;
  courier_name?: string;
  courier_phone?: string;
  fee_xof?: number;
  received_by?: string;
}
export interface CampusPlace {
  id: number;
  name: string;
  description: string;
}
export interface DeliveryZone {
  id: number;
  code: string;
  name: string;
  /** campus : livreurs internes, jusqu'en chambre ; national : livreurs externes. */
  kind?: 'campus' | 'national';
  description: string;
  fee_xof: number;
  min_days: number;
  max_days: number;
  /** Profils autorisés (vide : tout le monde). */
  restricted_to?: string[];
  places?: CampusPlace[];
}
export interface DeliveryAddressPayload {
  zone_id: number;
  room_code?: string;
  campus_place_id?: number;
  city?: string;
  district?: string;
  address_line?: string;
  landmark?: string;
  instructions?: string;
  latitude?: number;
  longitude?: number;
}
export type PaymentStatus = 'unpaid' | 'pending' | 'paid' | 'failed' | 'refunded';

export interface OrderCreatePayload {
  customer: {
    first_name: string;
    last_name: string;
    phone: string;
    email?: string;
    affiliation?: string;
  };
  fulfillment_method: FulfillmentMethod;
  pickup_point_id?: number;
  delivery?: DeliveryAddressPayload;
  items: { variant_id: number; quantity: number; source_qr_code?: string }[];
  customer_note?: string;
  accept_terms?: boolean;
  promo_code?: string;
  /** Moyen de paiement choisi (intention, aucun débit tant que le paiement en ligne est inactif). */
  payment_method?: string;
}

export interface OrderLine {
  product_name: string;
  /** null si le produit n'est plus en vente. */
  product_slug?: string | null;
  variant_id?: number | null;
  variant_label: string;
  /** Photo du produit (miniature), null sans photo. */
  image_url?: string | null;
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
  payment_method?: string;
  payment_method_label?: string;
  fulfillment_method: FulfillmentMethod;
  fulfillment_method_label?: string;
  /** Livraison uniquement (null pour un retrait en boutique). */
  delivery?: OrderDelivery | null;
  shipped_at?: string | null;
  delivered_at?: string | null;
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
  /** Paiement au retrait / à la livraison : annulée et remise en stock si dépassé. */
  pickup_deadline_at?: string | null;
  is_expired?: boolean;
  collected_at?: string | null;
  cancelled_at?: string | null;
  customer_display_name?: string;
  warnings?: { code: string; source_qr_code?: string }[];
}

/** Suivi public minimal (GET /orders/{ref}/) : pas de code de retrait, nom masqué. */
export type OrderTracking = Omit<OrderConfirmation, 'pickup_code' | 'pickup_qr_payload'>;
