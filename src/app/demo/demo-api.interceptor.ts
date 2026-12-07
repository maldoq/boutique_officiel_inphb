import {
  HttpErrorResponse,
  HttpHeaders,
  HttpInterceptorFn,
  HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { Observable, delay, mergeMap, of, throwError } from 'rxjs';
import { API_BASE_URL } from '../core/api/api-config';
import { readJson, removeKey, writeJson } from '../core/util/storage';
import { uuidv4 } from '../core/util/uuid';
import { PAYMENT_METHODS, paymentMethod } from '../core/payment/payment.models';
import {
  DEMO_DB_VERSION,
  DEMO_PICKUP,
  DemoCustomer,
  DemoDb,
  DemoEvent,
  DemoOrder,
  DemoProduct,
  DemoPromo,
  DemoQr,
  DemoVariant,
  code,
  createDemoDb,
} from './demo-data';
import {
  AUDIENCE_LABEL,
  evaluatePromo,
  offersFor,
  promoOut,
  purchaseHistory,
} from './demo-promotions';

/**
 * MODE DÉMONSTRATION — remplace l’API Django tant qu’elle n’est pas prête.
 *
 * Activé uniquement si `environment.demoData` est vrai (voir app.config.ts).
 * Répond aux routes du contrat (spécification G.3/G.4) avec les mêmes formats JSON et
 * les mêmes erreurs { error: { code, message, details } }, à partir de demo-data.ts.
 * L’état (stocks, commandes, événements, QR) est conservé dans le localStorage du navigateur ;
 * `resetDemoData()` le réinitialise. Aucune requête ne part vers un serveur.
 */

const STORAGE_KEY = 'inphb.demo.v1';
const MAX_QTY = 10;
const LATENCY_MS = 250;
const LABELS: Record<string, string> = {
  in_stock: 'En stock',
  low_stock: 'Stock limité',
  out_of_stock: 'Rupture',
  coming_soon: 'Bientôt disponible',
};
const STATUS: Record<string, string> = {
  pending: 'En attente de validation',
  preparing: 'En préparation',
  ready_for_pickup: 'Prête au retrait',
  collected: 'Retirée',
  cancelled: 'Annulée',
};
const PAY: Record<string, string> = {
  unpaid: 'Non payée',
  pending: 'Paiement en cours',
  paid: 'Payée',
  failed: 'Paiement échoué',
  refunded: 'Remboursée',
};
const NEXT: Record<string, string[]> = {
  pending: ['preparing', 'ready_for_pickup', 'cancelled'],
  preparing: ['ready_for_pickup', 'cancelled'],
  ready_for_pickup: ['collected', 'cancelled'],
  collected: [],
  cancelled: [],
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------- état persistant

let db: DemoDb | null = null;
/** Jetons d'accès en mémoire : admin → e-mail du compte, client → id du compte. */
const adminTokens = new Map<string, string>();
/** Auteur des actions admin (historique des statuts et des QR). */
let actorEmail = 'systeme';
const customerTokens = new Map<string, number>();

function load(): DemoDb {
  if (db) return db;
  const stored = readJson<DemoDb>(STORAGE_KEY);
  db = stored?.version === DEMO_DB_VERSION ? stored : createDemoDb();
  save();
  return db;
}

function save(): void {
  if (db) writeJson(STORAGE_KEY, db);
}

/** Efface les données de démonstration du navigateur et repart du jeu initial. */
export function resetDemoData(): void {
  removeKey(STORAGE_KEY);
  db = null;
  adminTokens.clear();
  customerTokens.clear();
}

// ---------------------------------------------------------------- utilitaires

class DemoError {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly message: string,
    readonly details: Record<string, unknown> = {},
  ) {}
}
const fail = (status: number, c: string, message: string, details: Record<string, unknown> = {}) =>
  new DemoError(status, c, message, details);
const invalid = (details: Record<string, unknown>) =>
  fail(400, 'validation_error', 'Certaines données sont invalides.', details);
const now = () => new Date().toISOString();
const rnd = () => Math.random();

const cat = (id: number) => load().categories.find((c) => c.id === id)!;
const priceOf = (p: DemoProduct, v: DemoVariant) => v.price_xof ?? p.price_xof;
const label = (v: { size: string; color: string; model: string }) =>
  [v.size, v.color, v.model].filter(Boolean).join(' / ') || 'Standard';

function vAvail(p: DemoProduct, v: DemoVariant): string {
  if (p.is_coming_soon) return 'coming_soon';
  if (!v.is_active || v.stock_quantity === 0) return 'out_of_stock';
  return v.stock_quantity <= (v.low_stock_threshold ?? 3) ? 'low_stock' : 'in_stock';
}
function pAvail(p: DemoProduct): string {
  const order = ['in_stock', 'low_stock', 'out_of_stock', 'coming_soon'];
  const all = p.variants.filter((v) => v.is_active).map((v) => vAvail(p, v));
  return all.sort((a, b) => order.indexOf(a) - order.indexOf(b))[0] ?? 'out_of_stock';
}
const uniq = (a: string[]) => [...new Set(a.filter(Boolean))];

function summary(p: DemoProduct) {
  const c = cat(p.category);
  const main = p.images.find((i) => i.is_main) ?? p.images[0];
  return {
    id: p.id,
    slug: p.slug,
    reference: p.reference,
    name: p.name,
    short_description: p.short_description,
    category: { id: c.id, slug: c.slug, name: c.name },
    price_xof: p.price_xof,
    compare_at_price_xof: p.compare_at_price_xof,
    is_on_sale: !!p.compare_at_price_xof && p.compare_at_price_xof > p.price_xof,
    currency: 'XOF',
    main_image: main
      ? {
          url: main.url,
          thumbnail_url: main.thumbnail_url,
          alt: main.alt_text,
          width: 600,
          height: 600,
        }
      : null,
    availability: pAvail(p),
    availability_label: LABELS[pAvail(p)],
    has_variants: p.variants.length > 1,
  };
}

function detail(p: DemoProduct) {
  const variants = p.variants.filter((v) => v.is_active);
  return {
    ...summary(p),
    description: p.description,
    images: p.images.map((i) => ({
      id: i.id,
      url: i.url,
      thumbnail_url: i.thumbnail_url,
      alt: i.alt_text,
      is_main: i.is_main,
    })),
    is_coming_soon: p.is_coming_soon,
    options: {
      sizes: uniq(variants.map((v) => v.size)),
      colors: uniq(variants.map((v) => v.color)),
      models: uniq(variants.map((v) => v.model)),
    },
    variants: variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      label: v.label,
      size: v.size,
      color: v.color,
      model: v.model,
      price_xof: priceOf(p, v),
      availability: vAvail(p, v),
      availability_label: LABELS[vAvail(p, v)],
      max_orderable_quantity: p.is_coming_soon ? 0 : Math.min(v.stock_quantity, MAX_QTY),
    })),
    related_products: load()
      .products.filter((x) => x.is_active && x.category === p.category && x.id !== p.id)
      .slice(0, 4)
      .map((x) => ({
        id: x.id,
        slug: x.slug,
        name: x.name,
        price_xof: x.price_xof,
        main_image: summary(x).main_image,
      })),
    seo: {
      title: `${p.name} | Boutique INP-HB`,
      description: p.short_description,
      canonical_path: `/produits/${p.slug}`,
    },
  };
}

function variantById(id: number): { p: DemoProduct; v: DemoVariant } | null {
  for (const p of load().products) {
    const v = p.variants.find((x) => x.id === id);
    if (v) return { p, v };
  }
  return null;
}

function qrOut(q: DemoQr, base: string) {
  const d = load();
  const b = d.boxes.find((x) => x.id === q.box)!;
  const p = d.products.find((x) => x.id === q.product)!;
  return {
    id: q.id,
    code: q.code,
    is_active: q.is_active,
    public_url: `${location.origin}/q/${q.code}`,
    image_png_url: `${base}/admin/qr-codes/${q.id}/image/?format=png`,
    image_svg_url: `${base}/admin/qr-codes/${q.id}/image/?format=svg`,
    box: { id: b.id, code: b.code, label: b.label },
    product: { id: p.id, slug: p.slug, name: p.name },
    replaced_by: q.replaced_by,
    scans_count: d.events.filter((e) => e.event_type === 'qr_scan' && e.qr === q.id).length,
    note: q.note,
    created_at: q.created_at,
  };
}

function boxOut(id: number) {
  const d = load();
  const b = d.boxes.find((x) => x.id === id)!;
  const active = d.qrs.filter((q) => q.box === id && q.is_active);
  return {
    ...b,
    active_qr_count: active.length,
    products: active.map((q) => {
      const p = d.products.find((x) => x.id === q.product)!;
      return { id: p.id, name: p.name, slug: p.slug };
    }),
  };
}

/** Miniature de la photo principale d'un produit (comme l'API : null sans photo). */
function productThumb(productId: number | undefined): string | null {
  const p = load().products.find((x) => x.id === productId);
  const img = p ? (p.images.find((x) => x.is_main) ?? p.images[0]) : undefined;
  return img?.thumbnail_url ?? null;
}

function adminProduct(p: DemoProduct) {
  const c = cat(p.category);
  return {
    ...p,
    thumbnail_url: productThumb(p.id),
    category: { id: c.id, name: c.name, slug: c.slug },
    availability: pAvail(p),
    availability_label: LABELS[pAvail(p)],
    total_stock: p.variants.reduce((n, v) => n + v.stock_quantity, 0),
    variants: p.variants.map((v) => ({
      ...v,
      effective_price_xof: priceOf(p, v),
      availability: vAvail(p, v),
      availability_label: LABELS[vAvail(p, v)],
    })),
  };
}

function publicOrder(o: DemoOrder, withCode: boolean) {
  const out = {
    public_reference: o.public_reference,
    status: o.status,
    status_label: STATUS[o.status],
    payment_status: o.payment_status,
    payment_status_label: PAY[o.payment_status],
    payment_method: o.payment_method ?? '',
    payment_method_label: paymentMethod(o.payment_method)?.label ?? '',
    payment_message:
      'Le paiement en ligne n’est pas encore activé. Votre commande est enregistrée et en attente de validation par la Boutique.',
    fulfillment_method: 'click_and_collect',
    pickup_point: DEMO_PICKUP,
    items: o.items.map((i) => ({
      product_name: i.product_name,
      product_slug: load().products.find((x) => x.id === i.product_id && x.is_active)?.slug ?? null,
      variant_id: i.variant_id,
      image_url: productThumb(i.product_id),
      variant_label: i.variant_label,
      sku: i.sku,
      unit_price_xof: i.unit_price_xof,
      quantity: i.quantity,
      line_total_xof: i.line_total_xof,
      source: i.source_qr ? { qr_code: i.source_qr, box_code: i.source_box } : null,
    })),
    subtotal_xof: o.subtotal_xof,
    discount_xof: o.discount_xof,
    promo_code: o.promo_code,
    shipping_fee_xof: 0,
    total_xof: o.total_xof,
    currency: 'XOF',
    created_at: o.created_at,
    ready_at: o.ready_at,
    collected_at: o.collected_at,
    cancelled_at: o.cancelled_at,
    customer_display_name: `${o.customer.first_name[0]}. ${o.customer.last_name[0]}.`,
  };
  return withCode
    ? {
        ...out,
        pickup_code: o.pickup_code,
        pickup_qr_payload: `INPHB-PICKUP:${o.public_reference}:${o.pickup_code}`,
        warnings: o.warnings,
      }
    : out;
}

function adminOrder(o: DemoOrder) {
  const src = o.items.find((i) => i.source_box);
  return {
    id: o.id,
    ...publicOrder(o, true),
    channel: o.channel,
    customer: o.customer,
    source_box: src ? { code: src.source_box } : null,
    status_history: o.history,
    internal_note: o.internal_note,
    customer_note: o.customer_note,
    cancellation_reason: o.cancellation_reason,
    items: o.items.map((i) => ({
      ...i,
      image_url: productThumb(i.product_id),
      source: i.source_qr ? { qr_code: i.source_qr, box_code: i.source_box } : null,
    })),
    items_count: o.items.reduce((n, i) => n + i.quantity, 0),
    items_preview: o.items.map((i) => ({
      product_name: i.product_name,
      variant_label: i.variant_label,
      quantity: i.quantity,
      image_url: productThumb(i.product_id),
    })),
  };
}

function paginate<T>(list: T[], q: URLSearchParams, size = 20) {
  const page = Math.max(1, Number(q.get('page') || 1));
  const ps = Math.min(100, Math.max(1, Number(q.get('page_size') || size)));
  const start = (page - 1) * ps;
  if (start > 0 && start >= list.length) throw fail(404, 'not_found', 'Page invalide.');
  return {
    count: list.length,
    next: start + ps < list.length ? `?page=${page + 1}` : null,
    previous: page > 1 ? `?page=${page - 1}` : null,
    results: list.slice(start, start + ps),
  };
}

const inPeriod = (iso: string, q: URLSearchParams) => {
  const d = iso.slice(0, 10);
  return (
    (!q.get('date_from') || d >= q.get('date_from')!) &&
    (!q.get('date_to') || d <= q.get('date_to')!)
  );
};

function record(
  type: DemoEvent['event_type'],
  e: Partial<DemoEvent> & { visitor_id: string; channel: string },
): DemoEvent {
  const d = load();
  const ev: DemoEvent = {
    id: d.events.length + 1,
    event_type: type,
    occurred_at: now(),
    qr: null,
    box: null,
    product: null,
    variant: null,
    order: null,
    quantity: null,
    ...e,
  };
  d.events.push(ev);
  return ev;
}

function validateLines(
  items: { variant_id: number; quantity: number; expected_unit_price_xof?: number }[],
) {
  return items.map((it) => {
    const f = variantById(it.variant_id);
    if (!f) {
      return {
        variant_id: it.variant_id,
        product_name: '—',
        variant_label: '—',
        unit_price_xof: 0,
        quantity: it.quantity,
        line_total_xof: 0,
        availability: 'out_of_stock',
        max_orderable_quantity: 0,
        issues: [{ code: 'product_unavailable', message: 'Produit indisponible.' }],
      };
    }
    const { p, v } = f;
    const unit = priceOf(p, v);
    const issues: { code: string; message: string }[] = [];
    if (p.is_coming_soon || !p.is_active || !v.is_active)
      issues.push({
        code: 'product_unavailable',
        message: 'Ce produit n’est pas commandable actuellement.',
      });
    else if (v.stock_quantity === 0)
      issues.push({ code: 'out_of_stock', message: 'Cette variante est en rupture.' });
    else if (it.quantity > v.stock_quantity)
      issues.push({
        code: 'insufficient_stock',
        message: `Seulement ${v.stock_quantity} disponible(s).`,
      });
    if (it.quantity > MAX_QTY)
      issues.push({ code: 'quantity_limit_exceeded', message: `Maximum ${MAX_QTY} par ligne.` });
    if (it.expected_unit_price_xof !== undefined && it.expected_unit_price_xof !== unit)
      issues.push({ code: 'price_changed', message: 'Le prix a changé depuis votre ajout.' });
    return {
      variant_id: v.id,
      product_name: p.name,
      variant_label: v.label,
      unit_price_xof: unit,
      quantity: it.quantity,
      line_total_xof: unit * it.quantity,
      availability: vAvail(p, v),
      max_orderable_quantity: p.is_coming_soon ? 0 : Math.min(v.stock_quantity, MAX_QTY),
      issues,
    };
  });
}

function transition(
  o: DemoOrder,
  to: string,
  extra: { note?: string; reason?: string } = {},
): void {
  if (!NEXT[o.status].includes(to))
    throw fail(
      409,
      'invalid_status_transition',
      `Transition impossible de « ${STATUS[o.status]} » vers « ${STATUS[to]} ».`,
    );
  o.history.push({
    from_status: o.status,
    to_status: to,
    to_status_label: STATUS[to],
    created_at: now(),
    changed_by: actorEmail,
    note: extra.note ?? '',
  });
  o.status = to as DemoOrder['status'];
  if (to === 'ready_for_pickup') o.ready_at = now();
  if (to === 'collected') o.collected_at = now();
  if (to === 'cancelled') {
    o.cancelled_at = now();
    o.cancellation_reason = extra.reason ?? '';
    for (const i of o.items) {
      const f = variantById(i.variant_id);
      if (f) f.v.stock_quantity += i.quantity;
    }
  }
}

// ---------------------------------------------------------------- routes

interface Ctx {
  params: Record<string, string>;
  q: URLSearchParams;
  body: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  visitor: string;
  channel: string;
  headers: HttpHeaders;
  base: string;
  /** Compte admin authentifié (routes admin). */
  adminEmail?: string;
  /** Compte client authentifié, s'il y en a un (routes /me/ et commande). */
  customerId?: number;
}
type Result = { status?: number; body: unknown; blob?: boolean };
type Handler = (c: Ctx) => Result | unknown;
interface Route {
  method: string;
  re: RegExp;
  handler: Handler;
  auth: false | 'admin' | 'customer';
}

const routes: Route[] = [];
/** Adresses des clients de démonstration (en mémoire, perdues au rechargement). */
const demoAddresses = new Map<number, Record<string, unknown>[]>();
let demoAddressSeq = 1;
/** auth : true ou 'admin' = jeton personnel requis ; 'customer' = jeton client requis. */
const route = (
  method: string,
  pattern: string,
  handler: Handler,
  auth: boolean | 'admin' | 'customer' = false,
) =>
  routes.push({
    method,
    re: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}/?$`),
    handler,
    auth: auth === true ? 'admin' : auth,
  });
const created = (body: unknown): Result => ({ status: 201, body });

// ---- public
route('GET', '/health', () => ({ status: 'ok', database: 'ok', version: 'demo', time: now() }));
route('GET', '/app/config', () => ({
  shop: {
    name: 'Boutique INP-HB',
    slogan: 'FORMER – INNOVER – PRODUIRE',
    contact_phone: '',
    contact_email: '',
  },
  currency: 'XOF',
  mobile: { min_supported_version: '1.0.0', latest_version: '1.0.0' },
  features: {
    guest_checkout: true,
    online_payment: false,
    customer_accounts: true,
    delivery: false,
    promo_codes: true,
  },
  // Extension proposée : accroche affichée aux invités pour les inciter à créer un compte.
  promotions: {
    account_offer:
      'Avec un compte : -10 % sur votre première commande et des codes réservés aux membres.',
  },
  payment: {
    enabled: false,
    message:
      'Le paiement en ligne n’est pas encore activé. Votre commande sera enregistrée et validée par la Boutique.',
    methods: PAYMENT_METHODS.map((x) => ({
      id: x.id,
      label: x.label,
      kind: x.kind,
      online: false,
    })),
  },
  limits: { max_qty_per_line: MAX_QTY, max_lines_per_order: 30 },
  pickup_points: [DEMO_PICKUP],
  legal_pages: [],
  maintenance_mode: false,
}));
route('GET', '/pickup-points', () => [DEMO_PICKUP]);
route('GET', '/categories', () =>
  load()
    .categories.filter((c) => c.is_active)
    .sort((a, b) => a.position - b.position)
    .map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      description: c.description,
      children: [],
      product_count: load().products.filter((p) => p.is_active && p.category === c.id).length,
    })),
);
route('GET', '/products', ({ q }) => {
  let list = load().products.filter((p) => p.is_active && cat(p.category).is_active);
  const s = (q.get('search') ?? '').toLowerCase().trim();
  if (s)
    list = list.filter((p) =>
      `${p.name} ${p.reference} ${p.short_description}`.toLowerCase().includes(s),
    );
  if (q.get('category')) list = list.filter((p) => cat(p.category).slug === q.get('category'));
  if (q.get('min_price')) list = list.filter((p) => p.price_xof >= Number(q.get('min_price')));
  if (q.get('max_price')) list = list.filter((p) => p.price_xof <= Number(q.get('max_price')));
  if (q.get('availability')) list = list.filter((p) => pAvail(p) === q.get('availability'));
  if (q.get('featured') === 'true') list = list.filter((p) => p.is_featured);
  const sorters: Record<string, (a: DemoProduct, b: DemoProduct) => number> = {
    price: (a, b) => a.price_xof - b.price_xof,
    '-price': (a, b) => b.price_xof - a.price_xof,
    name: (a, b) => a.name.localeCompare(b.name, 'fr'),
    '-created_at': (a, b) => b.created_at.localeCompare(a.created_at),
  };
  const o = q.get('ordering') ?? '';
  if (sorters[o]) list = [...list].sort(sorters[o]);
  return paginate(list.map(summary), q);
});
route('GET', '/products/:slug/related', ({ params }) => {
  const p = load().products.find((x) => x.slug === params['slug'] && x.is_active);
  if (!p) throw fail(404, 'not_found', 'Produit introuvable.');
  return detail(p).related_products;
});
route('GET', '/products/:slug', ({ params }) => {
  const p = load().products.find((x) => x.slug === params['slug'] && x.is_active);
  if (!p) throw fail(404, 'not_found', 'Produit introuvable.');
  return detail(p);
});
route('GET', '/qr/:code/resolve', ({ params, visitor, channel }) => {
  const d = load();
  const q = d.qrs.find((x) => x.code === params['code'].toUpperCase());
  if (!q) throw fail(404, 'qr_not_found', 'Ce QR code est inconnu.');
  const b = d.boxes.find((x) => x.id === q.box)!;
  const p = d.products.find((x) => x.id === q.product)!;
  if (!q.is_active || !b.is_active || !p.is_active)
    throw fail(410, 'qr_inactive', 'Ce QR code n’est plus actif.', { redirect_path: '/' });
  const recent = d.events.find(
    (e) =>
      e.event_type === 'qr_scan' &&
      e.qr === q.id &&
      e.visitor_id === visitor &&
      Date.now() - Date.parse(e.occurred_at) < 10_000,
  );
  const ev =
    recent ??
    record('qr_scan', { visitor_id: visitor, channel, qr: q.id, box: b.id, product: p.id });
  save();
  return {
    qr_code: q.code,
    box: { code: b.code, label: b.label, site: b.site },
    product: { id: p.id, slug: p.slug, name: p.name },
    redirect_path: `/produits/${p.slug}?src=${q.code}`,
    attribution: {
      source_qr_code: q.code,
      source_box_code: b.code,
      source_product_id: p.id,
      scanned_at: ev.occurred_at,
    },
    visitor_id: visitor,
  };
});
route('POST', '/tracking/events', ({ body, visitor, channel }) => {
  const allowed = ['product_view', 'add_to_cart', 'remove_from_cart', 'checkout_started'];
  if (!allowed.includes(body?.event_type))
    throw invalid({ event_type: ['Type d’événement non autorisé.'] });
  const d = load();
  const p = d.products.find((x) => x.id === body.product_id || x.slug === body.product_slug);
  if (!p) throw invalid({ product_id: ['Produit inconnu.'] });
  const q = body.source_qr_code
    ? d.qrs.find((x) => x.code === body.source_qr_code && x.product === p.id)
    : undefined;
  const e = record(body.event_type, {
    visitor_id: visitor,
    channel,
    qr: q?.id ?? null,
    box: q?.box ?? null,
    product: p.id,
    variant: body.variant_id ?? null,
    quantity: body.quantity ?? null,
  });
  save();
  return created({ id: e.id, recorded: true, attribution_applied: !!q, visitor_id: visitor });
});
route('POST', '/cart/validate', ({ body, customerId }) => {
  const items = validateLines(body?.items ?? []);
  const subtotal = items.reduce((n, i) => n + i.line_total_xof, 0);
  // Code promo facultatif : évalué pour le client connecté s'il y en a un (jeton client facultatif).
  const promo = body?.promo_code
    ? evaluatePromo(load(), String(body.promo_code), subtotal, { customerId })
    : null;
  const discount = promo?.status === 'applied' ? promo.discount_xof : 0;
  return {
    items,
    subtotal_xof: subtotal,
    discount_xof: discount,
    promo: promo ? promoOut(promo) : null,
    fees_xof: 0,
    total_xof: subtotal - discount,
    currency: 'XOF',
    is_valid: items.every((i) => !i.issues.some((x) => x.code !== 'price_changed')),
  };
});
route('POST', '/orders', ({ body, visitor, channel, headers, customerId }) => {
  const d = load();
  const key = headers.get('Idempotency-Key');
  const existing = key ? d.orders.find((o) => o.idempotency_key === key) : undefined;
  if (existing) return { status: 200, body: publicOrder(existing, true) };
  const c = body?.customer ?? {};
  const det: Record<string, string[]> = {};
  if (!c.first_name || c.first_name.trim().length < 2) det['first_name'] = ['Prénom invalide.'];
  if (!c.last_name || c.last_name.trim().length < 2) det['last_name'] = ['Nom invalide.'];
  const digits = String(c.phone ?? '').replace(/\D/g, '');
  if (digits.length < 10) det['phone'] = ['Numéro de téléphone invalide.'];
  if (body?.pickup_point_id !== DEMO_PICKUP.id)
    throw fail(400, 'pickup_point_unavailable', 'Point de retrait inconnu ou inactif.');
  if (Object.keys(det).length) throw invalid({ customer: det });
  const lines = validateLines(body?.items ?? []);
  if (!lines.length) throw invalid({ items: ['Le panier est vide.'] });
  const bad = lines.filter((l) => l.issues.some((i) => i.code !== 'price_changed'));
  if (bad.length) {
    throw fail(
      409,
      'insufficient_stock',
      `Stock insuffisant pour « ${bad[0].product_name} – ${bad[0].variant_label} ».`,
      {
        items: bad.map((l) => ({
          variant_id: l.variant_id,
          requested: l.quantity,
          available: l.max_orderable_quantity,
        })),
      },
    );
  }
  const subtotalAll = lines.reduce((n, l) => n + l.line_total_xof, 0);
  const promo = body?.promo_code
    ? evaluatePromo(d, String(body.promo_code), subtotalAll, { customerId, phone: digits })
    : null;
  // Un code refusé bloque la commande : le client décide de le retirer, rien n'est appliqué en silence.
  if (promo && promo.status === 'rejected')
    throw fail(409, promo.reason!, promo.message, { promo: promoOut(promo) });
  const warnings: DemoOrder['warnings'] = [];
  const items = (
    body.items as { variant_id: number; quantity: number; source_qr_code?: string }[]
  ).map((it, idx) => {
    const { p, v } = variantById(it.variant_id)!;
    let q = it.source_qr_code ? d.qrs.find((x) => x.code === it.source_qr_code) : undefined;
    if (it.source_qr_code && (!q || q.product !== p.id)) {
      warnings.push({ code: 'attribution_ignored', source_qr_code: it.source_qr_code });
      q = undefined;
    }
    v.stock_quantity -= it.quantity;
    const box = q ? d.boxes.find((b) => b.id === q!.box)! : null;
    return {
      product_id: p.id,
      variant_id: v.id,
      product_name: p.name,
      product_reference: p.reference,
      variant_label: v.label,
      sku: v.sku,
      unit_price_xof: lines[idx].unit_price_xof,
      quantity: it.quantity,
      line_total_xof: lines[idx].line_total_xof,
      source_qr: q?.code ?? null,
      source_box: box?.code ?? null,
      source_box_id: box?.id ?? null,
      source_qr_id: q?.id ?? null,
    };
  });
  const o: DemoOrder = {
    id: uuidv4(),
    // Jeton client facultatif : la commande est rattachée au compte (parcours invité inchangé).
    customer_id: customerId ?? null,
    public_reference: `CMD-${code(rnd, 8)}`,
    pickup_code: code(rnd, 6),
    status: 'pending',
    payment_status: 'unpaid',
    customer: {
      first_name: c.first_name.trim(),
      last_name: c.last_name.trim(),
      phone: `+225${digits.slice(-10)}`,
      ...(c.email ? { email: c.email } : {}),
    },
    customer_note: body.customer_note ?? '',
    payment_method: paymentMethod(body.payment_method) ? body.payment_method : '',
    internal_note: '',
    cancellation_reason: '',
    channel,
    items,
    subtotal_xof: subtotalAll,
    discount_xof: promo?.discount_xof ?? 0,
    promo_code: promo?.code ?? null,
    total_xof: subtotalAll - (promo?.discount_xof ?? 0),
    created_at: now(),
    ready_at: null,
    collected_at: null,
    cancelled_at: null,
    idempotency_key: key,
    warnings,
    history: [
      {
        from_status: null,
        to_status: 'pending',
        to_status_label: STATUS['pending'],
        created_at: now(),
        changed_by: null,
        note: '',
      },
    ],
  };
  d.orders.push(o);
  if (promo?.promo) promo.promo.usage_count += 1; // compteur incrémenté dans la même « transaction »
  // Un événement order_created par source QR distincte (règle d’attribution par ligne).
  for (const qrId of new Set(items.map((i) => i.source_qr_id))) {
    const i = items.find((x) => x.source_qr_id === qrId)!;
    record('order_created', {
      visitor_id: visitor,
      channel,
      qr: qrId,
      box: i.source_box_id,
      product: i.product_id,
      order: o.id,
    });
  }
  save();
  return created(publicOrder(o, true));
});
route('POST', '/orders/lookup', ({ body }) => {
  const ref = String(body?.public_reference ?? '').toUpperCase();
  const phone = String(body?.phone ?? '')
    .replace(/\D/g, '')
    .slice(-10);
  const o = load().orders.find(
    (x) => x.public_reference === ref && x.customer.phone.replace(/\D/g, '').endsWith(phone),
  );
  if (!o || phone.length < 8) throw fail(404, 'not_found', 'Commande introuvable.');
  return publicOrder(o, true);
});
route('GET', '/orders/:ref', ({ params }) => {
  const o = load().orders.find((x) => x.public_reference === params['ref'].toUpperCase());
  if (!o) throw fail(404, 'not_found', 'Commande introuvable.');
  return publicOrder(o, false);
});
route('POST', '/payments/initiate', () => {
  throw fail(503, 'payment_not_configured', 'Le paiement en ligne n’est pas encore activé.');
});

// ---- admin : authentification
const findAdmin = (email?: string) => load().admins.find((a) => a.email === email);

/** Règles proches des validateurs Django par défaut ; le vrai serveur reste juge. */
function checkNewPassword(pw: unknown, email: string, field = 'new_password'): void {
  const p = String(pw ?? '');
  const errors: string[] = [];
  if (p.length < 8)
    errors.push('Ce mot de passe est trop court. Il doit contenir au minimum 8 caractères.');
  if (/^\d+$/.test(p)) errors.push('Ce mot de passe est entièrement numérique.');
  if (['password', 'motdepasse', '12345678', 'azertyui', 'inphb2026'].includes(p.toLowerCase()))
    errors.push('Ce mot de passe est trop courant.');
  if (p && email && p.toLowerCase().includes(email.split('@')[0].toLowerCase()))
    errors.push('Le mot de passe est trop semblable à l’adresse e-mail.');
  if (errors.length) throw invalid({ [field]: errors });
}

route('POST', '/admin/auth/login', ({ body }) => {
  const admin = findAdmin(
    String(body?.email ?? body?.username ?? '')
      .trim()
      .toLowerCase(),
  );
  if (!admin || body?.password !== admin.password)
    throw fail(401, 'invalid_credentials', 'E-mail ou mot de passe incorrect.');
  const access = `demo-access-${uuidv4()}`;
  const refresh = `demo-refresh-${uuidv4()}`;
  adminTokens.set(access, admin.email);
  load().refreshTokens.push(`${refresh}|${admin.email}`);
  save();
  return { access, refresh, access_expires_in: 1800, user: admin.user };
});
route('POST', '/admin/auth/refresh', ({ body }) => {
  const d = load();
  const i = d.refreshTokens.findIndex(
    (t) => t.split('|')[0] === body?.refresh && !t.includes('|client:'),
  );
  if (i < 0) throw fail(401, 'authentication_failed', 'Session expirée.');
  const email = d.refreshTokens[i].split('|')[1];
  d.refreshTokens.splice(i, 1);
  const access = `demo-access-${uuidv4()}`;
  const refresh = `demo-refresh-${uuidv4()}`;
  adminTokens.set(access, email);
  d.refreshTokens.push(`${refresh}|${email}`);
  save();
  return { access, refresh };
});
route(
  'POST',
  '/admin/auth/logout',
  ({ body }) => {
    const d = load();
    d.refreshTokens = d.refreshTokens.filter((t) => t.split('|')[0] !== body?.refresh);
    save();
    return { status: 204, body: null };
  },
  true,
);
route('GET', '/admin/auth/me', ({ adminEmail }) => findAdmin(adminEmail)!.user, true);
route(
  'POST',
  '/admin/auth/change-password',
  ({ body, adminEmail }) => {
    const admin = findAdmin(adminEmail)!;
    if (body?.old_password !== admin.password)
      throw invalid({ old_password: ['Votre ancien mot de passe est incorrect.'] });
    if (body?.new_password === body?.old_password)
      throw invalid({
        new_password: ['Le nouveau mot de passe doit être différent de l’ancien.'],
      });
    checkNewPassword(body?.new_password, admin.email);
    admin.password = body.new_password;
    admin.user.must_change_password = false;
    save();
    return { status: 204, body: null };
  },
  true,
);

// ---- client connecté (Phase 2 du backend) : formats supposés, à confirmer avec l'équipe API
const customerOut = (c: DemoCustomer) => {
  const { password: _p, ...rest } = c;
  void _p;
  return rest;
};

function issueCustomerTokens(c: DemoCustomer) {
  const access = `demo-client-${uuidv4()}`;
  const refresh = `demo-client-refresh-${uuidv4()}`;
  customerTokens.set(access, c.id);
  load().refreshTokens.push(`${refresh}|client:${c.id}`);
  save();
  return { access, refresh, access_expires_in: 1800, customer: customerOut(c) };
}

const findCustomer = (id?: number) => {
  const c = load().customers.find((x) => x.id === id);
  if (!c) throw fail(401, 'not_authenticated', 'Authentification requise.');
  return c;
};

const normalizePhone = (raw: unknown) => {
  const digits = String(raw ?? '').replace(/\D/g, '');
  return digits.length >= 10 ? `+225${digits.slice(-10)}` : null;
};

const closeCustomerSessions = (id: number) => {
  const d = load();
  d.refreshTokens = d.refreshTokens.filter((t) => !t.endsWith(`|client:${id}`));
  for (const [t, cid] of customerTokens) if (cid === id) customerTokens.delete(t);
};

route('POST', '/auth/register', ({ body }) => {
  const d = load();
  const email = String(body?.email ?? '')
    .trim()
    .toLowerCase();
  const det: Record<string, string[]> = {};
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    det['email'] = ['Saisissez une adresse e-mail valide.'];
  else if (d.customers.some((c) => c.email === email) || d.admins.some((a) => a.email === email))
    det['email'] = ['Un compte existe déjà avec cette adresse e-mail.'];
  if (String(body?.first_name ?? '').trim().length < 2) det['first_name'] = ['Prénom invalide.'];
  if (String(body?.last_name ?? '').trim().length < 2) det['last_name'] = ['Nom invalide.'];
  const phone = normalizePhone(body?.phone);
  if (!phone) det['phone'] = ['Numéro de téléphone invalide.'];
  if (Object.keys(det).length) throw invalid(det);
  checkNewPassword(body?.password, email, 'password');
  const c: DemoCustomer = {
    id: ++d.nextId,
    email,
    password: body.password,
    first_name: String(body.first_name).trim(),
    last_name: String(body.last_name).trim(),
    phone: phone!,
    default_pickup_point: DEMO_PICKUP.id,
    marketing_consent: body?.marketing_consent === true,
    marketing_consent_at: body?.marketing_consent === true ? now() : null,
    notification_preferences: { email: true, sms: false, whatsapp: false },
    date_joined: now(),
  };
  d.customers.push(c);
  // Adresses saisies à l'inscription (démonstration : gardées en mémoire).
  const list: Record<string, unknown>[] = [];
  for (const a of Array.isArray(body?.addresses) ? body.addresses : [])
    list.push({ ...a, id: demoAddressSeq++, is_default: list.length === 0 || !!a.is_default });
  demoAddresses.set(c.id, list);
  return created(issueCustomerTokens(c));
});

route('POST', '/auth/login', ({ body }) => {
  const email = String(body?.email ?? '')
    .trim()
    .toLowerCase();
  const c = load().customers.find((x) => x.email === email);
  if (!c || c.password !== body?.password)
    throw fail(401, 'invalid_credentials', 'E-mail ou mot de passe incorrect.');
  return issueCustomerTokens(c);
});

route('POST', '/auth/refresh', ({ body }) => {
  const d = load();
  const i = d.refreshTokens.findIndex(
    (t) => t.split('|')[0] === body?.refresh && t.includes('|client:'),
  );
  if (i < 0) throw fail(401, 'authentication_failed', 'Session expirée.');
  const id = Number(d.refreshTokens[i].split('|client:')[1]);
  d.refreshTokens.splice(i, 1);
  const c = d.customers.find((x) => x.id === id);
  if (!c) throw fail(401, 'authentication_failed', 'Session expirée.');
  const { access, refresh } = issueCustomerTokens(c);
  return { access, refresh };
});

route('POST', '/auth/logout', ({ body }) => {
  const d = load();
  d.refreshTokens = d.refreshTokens.filter((t) => t.split('|')[0] !== body?.refresh);
  save();
  return { status: 204, body: null };
});

route('POST', '/auth/password-reset', ({ body }) => {
  // Réponse identique que le compte existe ou non : pas d'énumération des comptes.
  const d = load();
  const c = d.customers.find(
    (x) =>
      x.email ===
      String(body?.email ?? '')
        .trim()
        .toLowerCase(),
  );
  const answer: Record<string, unknown> = {
    detail: 'Si un compte correspond à cette adresse, un e-mail de réinitialisation a été envoyé.',
  };
  if (c) {
    const token = code(rnd, 24);
    d.resetTokens[token] = c.id;
    save();
    // Champ propre au mode démonstration, faute d'envoi d'e-mail : absent du vrai contrat.
    answer['demo_reset_path'] = `/mot-de-passe-oublie/nouveau?uid=${c.id}&token=${token}`;
  }
  return answer;
});

route('POST', '/auth/password-reset/confirm', ({ body }) => {
  const d = load();
  const id = d.resetTokens[String(body?.token ?? '')];
  if (!id || id !== Number(body?.uid))
    throw fail(400, 'invalid_token', 'Ce lien de réinitialisation est invalide ou a expiré.');
  const c = d.customers.find((x) => x.id === id)!;
  checkNewPassword(body?.new_password, c.email);
  c.password = body.new_password;
  delete d.resetTokens[String(body.token)];
  closeCustomerSessions(c.id); // toutes les sessions du compte sont fermées
  save();
  return { detail: 'Votre mot de passe a été modifié. Vous pouvez vous connecter.' };
});

route('GET', '/me', ({ customerId }) => customerOut(findCustomer(customerId)), 'customer');

route(
  'PATCH',
  '/me',
  ({ body, customerId }) => {
    const c = findCustomer(customerId);
    const det: Record<string, string[]> = {};
    if (body.first_name !== undefined && String(body.first_name).trim().length < 2)
      det['first_name'] = ['Prénom invalide.'];
    if (body.last_name !== undefined && String(body.last_name).trim().length < 2)
      det['last_name'] = ['Nom invalide.'];
    const phone = body.phone !== undefined ? normalizePhone(body.phone) : c.phone;
    if (!phone) det['phone'] = ['Numéro de téléphone invalide.'];
    if (Object.keys(det).length) throw invalid(det);
    if (body.first_name !== undefined) c.first_name = String(body.first_name).trim();
    if (body.last_name !== undefined) c.last_name = String(body.last_name).trim();
    c.phone = phone!;
    if (body.default_pickup_point !== undefined) c.default_pickup_point = body.default_pickup_point;
    if (body.notification_preferences)
      c.notification_preferences = {
        ...c.notification_preferences,
        ...body.notification_preferences,
      };
    if (body.marketing_consent !== undefined && !!body.marketing_consent !== c.marketing_consent) {
      c.marketing_consent = !!body.marketing_consent;
      c.marketing_consent_at = c.marketing_consent ? now() : null;
    }
    save();
    return customerOut(c);
  },
  'customer',
);

const myOrders = (id: number) =>
  load()
    .orders.filter((o) => o.customer_id === id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

route(
  'GET',
  '/me/orders',
  ({ customerId, q }) => {
    const c = findCustomer(customerId);
    return paginate(
      myOrders(c.id).map((o) => ({
        public_reference: o.public_reference,
        status: o.status,
        status_label: STATUS[o.status],
        payment_status: o.payment_status,
        payment_status_label: PAY[o.payment_status],
        total_xof: o.total_xof,
        items_count: o.items.reduce((n, i) => n + i.quantity, 0),
        items: o.items.map((i) => {
          const p = load().products.find((x) => x.id === i.product_id);
          const img = p ? (p.images.find((x) => x.is_main) ?? p.images[0]) : undefined;
          return {
            product_name: i.product_name,
            product_slug: p?.is_active ? p.slug : null,
            variant_id: i.variant_id,
            variant_label: i.variant_label,
            quantity: i.quantity,
            image_url: img?.thumbnail_url ?? null,
          };
        }),
        fulfillment_method: 'click_and_collect',
        pickup_point: { id: DEMO_PICKUP.id, name: DEMO_PICKUP.name },
        created_at: o.created_at,
      })),
      q,
      10,
    );
  },
  'customer',
);

route(
  'GET',
  '/me/orders/:ref',
  ({ customerId, params }) => {
    // Une commande d'un autre compte répond 404, exactement comme une commande inexistante.
    const o = myOrders(findCustomer(customerId).id).find(
      (x) => x.public_reference === params['ref'].toUpperCase(),
    );
    if (!o) throw fail(404, 'not_found', 'Commande introuvable.');
    return publicOrder(o, true);
  },
  'customer',
);

route(
  'POST',
  '/me/data-export',
  ({ customerId }) => {
    const c = findCustomer(customerId);
    return {
      detail: 'Export prêt.',
      export: {
        generated_at: now(),
        account: customerOut(c),
        orders: myOrders(c.id).map((o) => publicOrder(o, false)),
      },
    };
  },
  'customer',
);

route(
  'POST',
  '/me/delete-account',
  ({ customerId, body }) => {
    const d = load();
    const c = findCustomer(customerId);
    if (body?.password !== c.password) throw invalid({ password: ['Mot de passe incorrect.'] });
    // Les commandes restent pour la gestion de la Boutique, détachées du compte et anonymisées.
    for (const o of d.orders.filter((x) => x.customer_id === c.id)) {
      o.customer_id = null;
      o.customer = { first_name: 'Client', last_name: 'supprimé', phone: '+2250000000000' };
    }
    d.customers = d.customers.filter((x) => x.id !== c.id);
    closeCustomerSessions(c.id);
    save();
    return { status: 204, body: null };
  },
  'customer',
);

// ---- admin : catalogue
route(
  'GET',
  '/admin/categories',
  () =>
    load().categories.map((c) => ({
      ...c,
      product_count: load().products.filter((p) => p.category === c.id).length,
    })),
  true,
);
route(
  'POST',
  '/admin/categories',
  ({ body }) => {
    const d = load();
    if (!body?.name?.trim()) throw invalid({ name: ['Nom obligatoire.'] });
    const slug = body.name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    if (d.categories.some((c) => c.slug === slug))
      throw invalid({ name: ['Une catégorie porte déjà ce nom.'] });
    const c = {
      id: ++d.nextId,
      slug,
      name: body.name.trim(),
      description: '',
      parent: body.parent ?? null,
      is_active: !!body.is_active,
      position: d.categories.length + 1,
    };
    d.categories.push(c);
    save();
    return created({ ...c, product_count: 0 });
  },
  true,
);
route(
  'PATCH',
  '/admin/categories/:id',
  ({ params, body }) => {
    const c = load().categories.find((x) => x.id === Number(params['id']));
    if (!c) throw fail(404, 'not_found', 'Catégorie introuvable.');
    Object.assign(c, body);
    save();
    return c;
  },
  true,
);
route(
  'GET',
  '/admin/products',
  ({ q }) => {
    let list = load().products.map(adminProduct);
    const s = (q.get('search') ?? '').toLowerCase();
    if (s) list = list.filter((p) => `${p.name} ${p.reference}`.toLowerCase().includes(s));
    if (q.get('category')) list = list.filter((p) => p.category.id === Number(q.get('category')));
    if (q.get('is_active')) list = list.filter((p) => String(p.is_active) === q.get('is_active'));
    if (q.get('availability')) list = list.filter((p) => p.availability === q.get('availability'));
    if (q.get('low_stock') === 'true')
      list = list.filter((p) =>
        p.variants.some((v) => v.availability === 'low_stock' || v.availability === 'out_of_stock'),
      );
    if (q.get('ordering') === 'name') list.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    return paginate(list, q, 25);
  },
  true,
);
route(
  'GET',
  '/admin/products/:id/variants',
  ({ params }) => {
    const p = load().products.find((x) => x.id === Number(params['id']));
    if (!p) throw fail(404, 'not_found', 'Produit introuvable.');
    return adminProduct(p).variants;
  },
  true,
);
route(
  'POST',
  '/admin/products/:id/variants',
  ({ params, body }) => {
    const d = load();
    const p = d.products.find((x) => x.id === Number(params['id']));
    if (!p) throw fail(404, 'not_found', 'Produit introuvable.');
    if (!body?.sku) throw invalid({ sku: ['SKU obligatoire.'] });
    if (d.products.some((x) => x.variants.some((v) => v.sku === body.sku)))
      throw invalid({ sku: ['Ce SKU existe déjà.'] });
    const v: DemoVariant = {
      id: ++d.nextId,
      sku: body.sku,
      size: body.size ?? '',
      color: body.color ?? '',
      model: body.model ?? '',
      label: '',
      price_xof: body.price_xof ?? null,
      stock_quantity: Number(body.initial_stock ?? 0),
      low_stock_threshold: body.low_stock_threshold ?? null,
      is_active: body.is_active ?? true,
    };
    v.label = label(v);
    p.variants.push(v);
    save();
    return created(v);
  },
  true,
);
route(
  'GET',
  '/admin/products/:id',
  ({ params }) => {
    const p = load().products.find((x) => x.id === Number(params['id']));
    if (!p) throw fail(404, 'not_found', 'Produit introuvable.');
    return adminProduct(p);
  },
  true,
);
route(
  'PATCH',
  '/admin/products/:id',
  ({ params, body }) => {
    const p = load().products.find((x) => x.id === Number(params['id']));
    if (!p) throw fail(404, 'not_found', 'Produit introuvable.');
    if (body.price_xof !== undefined && !(body.price_xof > 0))
      throw invalid({ price_xof: ['Le prix doit être supérieur à 0.'] });
    const { variants: _ignored, ...rest } = body;
    void _ignored;
    Object.assign(p, rest);
    save();
    return adminProduct(p);
  },
  true,
);
route(
  'POST',
  '/admin/products',
  ({ body }) => {
    const d = load();
    if (!body?.reference) throw invalid({ reference: ['Référence obligatoire.'] });
    if (d.products.some((p) => p.reference === body.reference))
      throw invalid({ reference: ['Cette référence existe déjà.'] });
    if (!d.categories.some((c) => c.id === body.category))
      throw invalid({ category: ['Catégorie inconnue.'] });
    const id = ++d.nextId;
    const slug =
      body.slug ||
      body.name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
    if (d.products.some((p) => p.slug === slug))
      throw invalid({ slug: ['Cette adresse est déjà utilisée.'] });
    const p: DemoProduct = {
      id,
      slug,
      reference: body.reference,
      name: body.name,
      category: body.category,
      short_description: body.short_description ?? '',
      description: body.description ?? '',
      price_xof: body.price_xof,
      compare_at_price_xof: body.compare_at_price_xof ?? null,
      is_active: body.is_active ?? true,
      is_featured: !!body.is_featured,
      is_coming_soon: !!body.is_coming_soon,
      created_at: now(),
      images: [],
      variants: (body.variants ?? []).map(
        (v: Partial<DemoVariant> & { initial_stock?: number }) => {
          const nv = {
            id: ++d.nextId,
            sku: v.sku ?? '',
            size: v.size ?? '',
            color: v.color ?? '',
            model: v.model ?? '',
            label: '',
            price_xof: null,
            stock_quantity: Number(v.initial_stock ?? 0),
            low_stock_threshold: v.low_stock_threshold ?? null,
            is_active: true,
          };
          nv.label = label(nv);
          return nv;
        },
      ),
    };
    d.products.push(p);
    save();
    return created(adminProduct(p));
  },
  true,
);
route(
  'POST',
  '/admin/products/:id/images',
  () => {
    throw fail(
      503,
      'demo_unsupported',
      'Le téléversement de photos n’est pas disponible en mode démonstration.',
    );
  },
  true,
);
route(
  'PATCH',
  '/admin/product-images/:id',
  ({ params, body }) => {
    const id = Number(params['id']);
    const p = load().products.find((x) => x.images.some((i) => i.id === id));
    if (!p) throw fail(404, 'not_found', 'Image introuvable.');
    if (body.is_main) p.images.forEach((i) => (i.is_main = i.id === id));
    save();
    return p.images.find((i) => i.id === id);
  },
  true,
);
route(
  'DELETE',
  '/admin/product-images/:id',
  ({ params }) => {
    const id = Number(params['id']);
    const p = load().products.find((x) => x.images.some((i) => i.id === id));
    if (!p) throw fail(404, 'not_found', 'Image introuvable.');
    p.images = p.images.filter((i) => i.id !== id);
    if (p.images.length && !p.images.some((i) => i.is_main)) p.images[0].is_main = true;
    save();
    return { status: 204, body: null };
  },
  true,
);
route(
  'PATCH',
  '/admin/variants/:id',
  ({ params, body }) => {
    const f = variantById(Number(params['id']));
    if (!f) throw fail(404, 'not_found', 'Variante introuvable.');
    Object.assign(f.v, body);
    f.v.label = label(f.v);
    save();
    return f.v;
  },
  true,
);
route(
  'POST',
  '/admin/variants/:id/stock-adjustments',
  ({ params, body }) => {
    const f = variantById(Number(params['id']));
    if (!f) throw fail(404, 'not_found', 'Variante introuvable.');
    const next =
      body.new_quantity !== undefined
        ? Number(body.new_quantity)
        : f.v.stock_quantity + Number(body.delta ?? 0);
    if (next < 0) throw invalid({ delta: ['Le stock ne peut pas devenir négatif.'] });
    const before = f.v.stock_quantity;
    f.v.stock_quantity = next;
    save();
    return created({ balance_before: before, balance_after: next, reason: body.reason });
  },
  true,
);
route(
  'GET',
  '/admin/stock/alerts',
  () =>
    load().products.flatMap((p) =>
      p.variants
        .filter((v) => ['low_stock', 'out_of_stock'].includes(vAvail(p, v)) && !p.is_coming_soon)
        .map((v) => ({
          variant_id: v.id,
          sku: v.sku,
          label: v.label,
          product: { id: p.id, name: p.name, thumbnail_url: productThumb(p.id) },
          stock_quantity: v.stock_quantity,
          low_stock_threshold: v.low_stock_threshold,
          availability: vAvail(p, v),
        })),
    ),
  true,
);

// ---- admin : commandes
const findOrder = (id: string) => {
  const o = load().orders.find((x) => x.id === id);
  if (!o) throw fail(404, 'not_found', 'Commande introuvable.');
  return o;
};
route(
  'GET',
  '/admin/orders',
  ({ q }) => {
    const all = load().orders;
    let list = [...all].sort((a, b) => b.created_at.localeCompare(a.created_at));
    const counts = Object.fromEntries(
      Object.keys(STATUS).map((s) => [s, all.filter((o) => o.status === s).length]),
    );
    if (q.get('status')) list = list.filter((o) => o.status === q.get('status'));
    if (q.get('payment_status'))
      list = list.filter((o) => o.payment_status === q.get('payment_status'));
    const s = (q.get('search') ?? '').toLowerCase();
    if (s)
      list = list.filter((o) =>
        `${o.public_reference} ${o.customer.first_name} ${o.customer.last_name} ${o.customer.phone}`
          .toLowerCase()
          .includes(s),
      );
    list = list.filter((o) => inPeriod(o.created_at, q));
    return { ...paginate(list.map(adminOrder), q, 25), meta: { status_counts: counts } };
  },
  true,
);
route(
  'POST',
  '/admin/orders/pickup-lookup',
  ({ body }) => {
    const c = String(body?.code ?? String(body?.payload ?? '').split(':')[2] ?? '').toUpperCase();
    const o = load().orders.find((x) => x.pickup_code === c);
    if (!o) throw fail(404, 'not_found', 'Commande introuvable.');
    return adminOrder(o);
  },
  true,
);
route('GET', '/admin/orders/:id', ({ params }) => adminOrder(findOrder(params['id'])), true);
route(
  'PATCH',
  '/admin/orders/:id/status',
  ({ params, body }) => {
    const o = findOrder(params['id']);
    if (body?.status === 'cancelled' && !body.reason)
      throw invalid({ reason: ['Le motif est obligatoire.'] });
    if (
      body?.status === 'collected' &&
      String(body.pickup_code ?? '').toUpperCase() !== o.pickup_code
    )
      throw invalid({ pickup_code: ['Le code de retrait est obligatoire pour cette transition.'] });
    transition(o, body.status, body);
    save();
    return adminOrder(o);
  },
  true,
);
route(
  'PATCH',
  '/admin/orders/:id',
  ({ params, body }) => {
    const o = findOrder(params['id']);
    if (typeof body?.internal_note === 'string') o.internal_note = body.internal_note;
    save();
    return adminOrder(o);
  },
  true,
);
route(
  'POST',
  '/admin/orders/:id/verify-pickup',
  ({ params, body }) => {
    const o = findOrder(params['id']);
    if (o.status !== 'ready_for_pickup')
      throw fail(409, 'invalid_status_transition', 'La commande n’est pas prête au retrait.');
    if (String(body?.pickup_code ?? '').toUpperCase() !== o.pickup_code)
      throw fail(400, 'invalid_pickup_code', 'Code de retrait incorrect.');
    transition(o, 'collected');
    save();
    return adminOrder(o);
  },
  true,
);

// ---- admin : boxes et QR
const findQr = (id: string) => {
  const q = load().qrs.find((x) => x.id === Number(id));
  if (!q) throw fail(404, 'not_found', 'QR introuvable.');
  return q;
};
const qrConflict = (box: number, product: number, except?: number) =>
  load().qrs.some((o) => o.id !== except && o.box === box && o.product === product && o.is_active);
const logQr = (id: number, action: string) => {
  const d = load();
  (d.qrHistory[id] ??= []).push({ action, actor_email: actorEmail, created_at: now() });
};

route(
  'GET',
  '/admin/boxes',
  ({ q }) =>
    paginate(
      load().boxes.map((b) => boxOut(b.id)),
      q,
      100,
    ),
  true,
);
route(
  'POST',
  '/admin/boxes',
  ({ body }) => {
    const d = load();
    if (!/^BOX-[A-Z0-9]+(-[A-Z0-9]+)*$/.test(body?.code ?? ''))
      throw invalid({ code: ['Format attendu : BOX-CENTRE-01.'] });
    if (d.boxes.some((b) => b.code === body.code))
      throw invalid({ code: ['Ce code existe déjà.'] });
    if (!body.label?.trim()) throw invalid({ label: ['Libellé obligatoire.'] });
    const b = {
      id: ++d.nextId,
      code: body.code,
      label: body.label,
      site: body.site ?? '',
      location_details: body.location_details ?? '',
      is_active: body.is_active ?? true,
      notes: body.notes ?? '',
    };
    d.boxes.push(b);
    save();
    return created(boxOut(b.id));
  },
  true,
);
route(
  'GET',
  '/admin/boxes/:id/qr-codes',
  ({ params, base }) =>
    load()
      .qrs.filter((q) => q.box === Number(params['id']))
      .map((q) => qrOut(q, base)),
  true,
);
route(
  'GET',
  '/admin/boxes/:id',
  ({ params }) => {
    if (!load().boxes.some((b) => b.id === Number(params['id'])))
      throw fail(404, 'not_found', 'Box introuvable.');
    return boxOut(Number(params['id']));
  },
  true,
);
route(
  'PATCH',
  '/admin/boxes/:id',
  ({ params, body }) => {
    const b = load().boxes.find((x) => x.id === Number(params['id']));
    if (!b) throw fail(404, 'not_found', 'Box introuvable.');
    const { code: _c, ...rest } = body;
    void _c;
    Object.assign(b, rest);
    save();
    return boxOut(b.id);
  },
  true,
);
route(
  'GET',
  '/admin/qr-codes',
  ({ q, base }) => {
    let list = load().qrs;
    if (q.get('is_active')) list = list.filter((x) => String(x.is_active) === q.get('is_active'));
    if (q.get('box')) list = list.filter((x) => x.box === Number(q.get('box')));
    if (q.get('product')) list = list.filter((x) => x.product === Number(q.get('product')));
    return paginate(
      list.map((x) => qrOut(x, base)),
      q,
      100,
    );
  },
  true,
);
route(
  'POST',
  '/admin/qr-codes',
  ({ body, base }) => {
    const d = load();
    if (!d.boxes.some((b) => b.id === body?.box_id)) throw invalid({ box_id: ['Box inconnue.'] });
    if (!d.products.some((p) => p.id === body?.product_id))
      throw invalid({ product_id: ['Produit inconnu.'] });
    if (qrConflict(body.box_id, body.product_id))
      throw fail(409, 'qr_conflict', 'Un QR actif existe déjà pour ce couple box–produit.');
    const q: DemoQr = {
      id: ++d.nextId,
      code: code(rnd, 10),
      box: body.box_id,
      product: body.product_id,
      is_active: true,
      replaced_by: null,
      note: body.note ?? '',
      created_at: now(),
    };
    d.qrs.push(q);
    logQr(q.id, 'qr.create');
    save();
    return created(qrOut(q, base));
  },
  true,
);
route(
  'POST',
  '/admin/qr-codes/:id/deactivate',
  ({ params, base }) => {
    const q = findQr(params['id']);
    q.is_active = false;
    logQr(q.id, 'qr.deactivate');
    save();
    return qrOut(q, base);
  },
  true,
);
route(
  'POST',
  '/admin/qr-codes/:id/activate',
  ({ params, base }) => {
    const q = findQr(params['id']);
    if (q.replaced_by)
      throw fail(409, 'qr_replaced', 'Ce QR a été remplacé et ne peut pas être réactivé.');
    if (qrConflict(q.box, q.product, q.id))
      throw fail(409, 'qr_conflict', 'Un QR actif existe déjà pour ce couple box–produit.');
    q.is_active = true;
    logQr(q.id, 'qr.activate');
    save();
    return qrOut(q, base);
  },
  true,
);
route(
  'POST',
  '/admin/qr-codes/:id/regenerate',
  ({ params, base }) => {
    const d = load();
    const old = findQr(params['id']);
    const fresh: DemoQr = {
      ...old,
      id: ++d.nextId,
      code: code(rnd, 10),
      created_at: now(),
      replaced_by: null,
      is_active: true,
    };
    old.is_active = false;
    old.replaced_by = { id: fresh.id, code: fresh.code };
    d.qrs.push(fresh);
    logQr(old.id, 'qr.regenerate');
    logQr(fresh.id, 'qr.create');
    save();
    return created(qrOut(fresh, base));
  },
  true,
);
route(
  'POST',
  '/admin/qr-codes/:id/reassign',
  ({ params, body, base }) => {
    const q = findQr(params['id']);
    const box = body?.box_id ?? q.box;
    const product = body?.product_id ?? q.product;
    if (qrConflict(box, product, q.id))
      throw fail(409, 'qr_conflict', 'Un QR actif existe déjà pour ce couple box–produit.');
    q.box = box;
    q.product = product;
    logQr(q.id, 'qr.reassign');
    save();
    return qrOut(q, base);
  },
  true,
);
route(
  'GET',
  '/admin/qr-codes/:id/history',
  ({ params }) => load().qrHistory[Number(params['id'])] ?? [],
  true,
);
route(
  'GET',
  '/admin/qr-codes/:id/image',
  ({ params }) => {
    const q = findQr(params['id']);
    // Image volontairement non scannable : un QR imprimable doit être produit par le vrai backend.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><rect width="240" height="240" fill="#fff"/><rect x="16" y="16" width="208" height="208" fill="none" stroke="#15221B" stroke-width="6" stroke-dasharray="14 9"/><text x="120" y="104" font-family="sans-serif" font-size="15" font-weight="700" text-anchor="middle" fill="#15221B">QR DE DÉMONSTRATION</text><text x="120" y="126" font-family="sans-serif" font-size="12" text-anchor="middle" fill="#55635B">non imprimable</text><text x="120" y="158" font-family="monospace" font-size="17" font-weight="700" text-anchor="middle" fill="#06743A">${q.code}</text></svg>`;
    return { body: new Blob([svg], { type: 'image/svg+xml' }), blob: true };
  },
  true,
);

// ---- admin : traçabilité et statistiques
route(
  'GET',
  '/admin/tracking/events',
  ({ q }) => {
    const d = load();
    let list = [...d.events]
      .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))
      .filter((e) => inPeriod(e.occurred_at, q));
    if (q.get('event_type')) list = list.filter((e) => e.event_type === q.get('event_type'));
    if (q.get('channel')) list = list.filter((e) => e.channel === q.get('channel'));
    if (q.get('box')) list = list.filter((e) => e.box === Number(q.get('box')));
    if (q.get('product')) list = list.filter((e) => e.product === Number(q.get('product')));
    if (q.get('qr'))
      list = list.filter((e) => d.qrs.find((x) => x.id === e.qr)?.code === q.get('qr'));
    return paginate(
      list.map((e) => ({
        ...e,
        visitor_id: e.visitor_id.slice(0, 8),
        qr: e.qr ? { code: d.qrs.find((x) => x.id === e.qr)?.code ?? '—' } : null,
        box: e.box ? { code: d.boxes.find((b) => b.id === e.box)?.code ?? '—' } : null,
        product: e.product
          ? { id: e.product, name: d.products.find((p) => p.id === e.product)?.name ?? '—' }
          : null,
        variant: e.variant ? { id: e.variant, label: variantById(e.variant)?.v.label } : null,
        order: e.order
          ? { public_reference: d.orders.find((o) => o.id === e.order)?.public_reference ?? '—' }
          : null,
      })),
      q,
      50,
    );
  },
  true,
);
route(
  'GET',
  '/admin/analytics/box-performance',
  ({ q }) => {
    const d = load();
    const evs = d.events.filter((e) => e.box && inPeriod(e.occurred_at, q));
    const groupBy = q.get('group_by') === 'box_product' ? 'box_product' : 'box';
    const keys =
      groupBy === 'box'
        ? d.boxes.map((box) => ({ box, product: undefined as DemoProduct | undefined }))
        : d.qrs
            .map((x) => ({
              box: d.boxes.find((b) => b.id === x.box)!,
              product: d.products.find((p) => p.id === x.product),
            }))
            .filter(
              (v, i, a) =>
                a.findIndex((w) => w.box.id === v.box.id && w.product?.id === v.product?.id) === i,
            );
    const liveOrders = d.orders.filter(
      (o) => o.status !== 'cancelled' && inPeriod(o.created_at, q),
    );
    const rate = (a: number, b: number) => (b ? Math.round((a / b) * 10000) / 10000 : null);
    const rows = keys.map(({ box, product }) => {
      const E = evs.filter((e) => e.box === box.id && (!product || e.product === product.id));
      const vis = (t: string) =>
        new Set(E.filter((e) => e.event_type === t).map((e) => e.visitor_id)).size;
      const lines = liveOrders.flatMap((o) =>
        o.items
          .filter((i) => i.source_box_id === box.id && (!product || i.product_id === product.id))
          .map((i) => ({ ...i, o })),
      );
      const uv = vis('qr_scan');
      const ordersAttr = new Set(lines.map((l) => l.o.id)).size;
      return {
        box: { id: box.id, code: box.code, label: box.label },
        ...(product ? { product: { id: product.id, name: product.name } } : {}),
        scans: E.filter((e) => e.event_type === 'qr_scan').length,
        unique_visitors: uv,
        product_views: E.filter((e) => e.event_type === 'product_view').length,
        add_to_cart: E.filter((e) => e.event_type === 'add_to_cart').length,
        orders_attributed: ordersAttr,
        units_attributed: lines.reduce((n, l) => n + l.quantity, 0),
        order_value_attributed_xof: lines.reduce((n, l) => n + l.line_total_xof, 0),
        paid_revenue_xof: lines
          .filter((l) => l.o.payment_status === 'paid')
          .reduce((n, l) => n + l.line_total_xof, 0),
        rates: {
          scan_to_view: rate(vis('product_view'), uv),
          view_to_cart: rate(vis('add_to_cart'), vis('product_view')),
          scan_to_order: rate(ordersAttr, uv),
        },
      };
    });
    const sum = (
      k:
        | 'scans'
        | 'unique_visitors'
        | 'product_views'
        | 'add_to_cart'
        | 'orders_attributed'
        | 'order_value_attributed_xof'
        | 'paid_revenue_xof',
    ) => rows.reduce((n, r) => n + r[k], 0);
    return {
      period: { date_from: q.get('date_from'), date_to: q.get('date_to') },
      group_by: groupBy,
      definitions: {
        scans: 'Événements qr_scan des QR de la box (doublons de moins de 10 s filtrés).',
        unique_visitors: 'Identifiants de visite anonymes distincts ayant scanné un QR de la box.',
        order_value_attributed_xof:
          'Somme des lignes de commandes non annulées attribuées à la box. Ce n’est pas du chiffre d’affaires encaissé.',
        paid_revenue_xof:
          'Même somme limitée aux commandes payées (0 tant que le paiement n’est pas connecté).',
        scan_to_order: 'Commandes attribuées ÷ visiteurs uniques (— si aucun visiteur).',
      },
      results: rows,
      totals: {
        scans: sum('scans'),
        unique_visitors: sum('unique_visitors'),
        product_views: sum('product_views'),
        add_to_cart: sum('add_to_cart'),
        orders_attributed: sum('orders_attributed'),
        order_value_attributed_xof: sum('order_value_attributed_xof'),
        paid_revenue_xof: sum('paid_revenue_xof'),
      },
    };
  },
  true,
);
route(
  'GET',
  '/admin/dashboard/summary',
  ({ q }) => {
    const d = load();
    const os = d.orders.filter((o) => inPeriod(o.created_at, q));
    const live = os.filter((o) => o.status !== 'cancelled');
    const value = live.reduce((n, o) => n + o.total_xof, 0);
    const paid = live
      .filter((o) => o.payment_status === 'paid')
      .reduce((n, o) => n + o.total_xof, 0);
    const tally = (pairs: [string, number][]) => {
      const m = new Map<string, number>();
      for (const [k, v] of pairs) m.set(k, (m.get(k) ?? 0) + v);
      return [...m.entries()].sort((a, b) => b[1] - a[1]);
    };
    const units = tally(
      live.flatMap((o) => o.items.map((i) => [i.product_name, i.quantity] as [string, number])),
    );
    const views = tally(
      d.events
        .filter((e) => e.event_type === 'product_view' && inPeriod(e.occurred_at, q))
        .map(
          (e) => [d.products.find((p) => p.id === e.product)?.name ?? '—', 1] as [string, number],
        ),
    );
    const byCat = tally(
      live.flatMap((o) =>
        o.items.map(
          (i) =>
            [
              cat(d.products.find((p) => p.id === i.product_id)!.category).name,
              i.line_total_xof,
            ] as [string, number],
        ),
      ),
    );
    const avail = d.products
      .filter((p) => !p.is_coming_soon)
      .flatMap((p) => p.variants.map((v) => vAvail(p, v)));
    return {
      period: { date_from: q.get('date_from'), date_to: q.get('date_to') },
      orders_count: live.length,
      order_value_xof: value,
      paid_revenue_xof: paid,
      discounts_xof: live.reduce((n, o) => n + o.discount_xof, 0),
      promo_orders_count: live.filter((o) => o.promo_code).length,
      average_order_value_xof: live.length ? Math.round(value / live.length) : null,
      orders_by_status: Object.keys(STATUS).map((s) => ({
        status: s,
        label: STATUS[s],
        count: os.filter((o) => o.status === s).length,
      })),
      orders_to_prepare: os.filter((o) => o.status === 'pending' || o.status === 'preparing')
        .length,
      orders_ready: os.filter((o) => o.status === 'ready_for_pickup').length,
      orders_collected: os.filter((o) => o.status === 'collected').length,
      low_stock_variants: avail.filter((a) => a === 'low_stock').length,
      out_of_stock_variants: avail.filter((a) => a === 'out_of_stock').length,
      scans: d.events.filter((e) => e.event_type === 'qr_scan' && inPeriod(e.occurred_at, q))
        .length,
      top_products_sold: units.slice(0, 5).map(([name, u]) => ({ name, units: u })),
      top_products_viewed: views.slice(0, 5).map(([name, v]) => ({ name, views: v })),
      sales_by_category: byCat.map(([category, v]) => ({ category, value_xof: v })),
      sales_by_pickup_point: live.length
        ? [{ pickup_point: DEMO_PICKUP.name, orders: live.length, value_xof: value }]
        : [],
      sales_by_payment_method: [],
    };
  },
  true,
);

// Les fichiers CSV sont produits par le vrai backend : la démonstration le dit au lieu d'inventer un fichier.
route(
  'GET',
  '/admin/exports/:file',
  () => {
    throw fail(
      503,
      'demo_unsupported',
      'Les exports CSV ne sont pas disponibles en mode démonstration : ils sont produits par le serveur.',
    );
  },
  true,
);

// ---- adresses du client (démonstration : en mémoire, perdues au rechargement)
const addrSummary = (a: Record<string, unknown>) =>
  a['kind'] === 'campus'
    ? [a['room_code'] ? `Chambre ${a['room_code']}` : '', 'Campus INP-HB']
        .filter(Boolean)
        .join(', ')
    : [a['address_line'], a['district'], a['city']].filter(Boolean).join(', ') +
      (a['landmark'] ? ` — ${a['landmark']}` : '');
const addrOut = (a: Record<string, unknown>) => ({
  zone_name: '',
  campus_place_name: '',
  kind_label: a['kind'] === 'campus' ? 'Sur le campus INP-HB' : 'En ville',
  ...a,
  summary: addrSummary(a),
});
const myAddresses = (customerId: number | undefined) => {
  const id = findCustomer(customerId).id;
  if (!demoAddresses.has(id)) demoAddresses.set(id, []);
  return demoAddresses.get(id)!;
};
route('GET', '/me/addresses', ({ customerId }) => myAddresses(customerId).map(addrOut), 'customer');
route(
  'POST',
  '/me/addresses',
  ({ customerId, body }) => {
    const list = myAddresses(customerId);
    const isDefault = !!body.is_default || list.length === 0;
    if (isDefault) list.forEach((a) => (a['is_default'] = false));
    const a = { ...body, id: demoAddressSeq++, is_default: isDefault };
    list.push(a);
    return created(addrOut(a));
  },
  'customer',
);
route(
  'PATCH',
  '/me/addresses/:id',
  ({ customerId, params, body }) => {
    const list = myAddresses(customerId);
    const a = list.find((x) => x['id'] === Number(params['id']));
    if (!a) throw fail(404, 'not_found', 'Adresse introuvable.');
    if (body.is_default) list.forEach((x) => (x['is_default'] = false));
    Object.assign(a, body, { is_default: body.is_default || a['is_default'] });
    return addrOut(a);
  },
  'customer',
);
route(
  'DELETE',
  '/me/addresses/:id',
  ({ customerId, params }) => {
    const list = myAddresses(customerId);
    const i = list.findIndex((x) => x['id'] === Number(params['id']));
    if (i < 0) throw fail(404, 'not_found', 'Adresse introuvable.');
    const [gone] = list.splice(i, 1);
    if (gone['is_default'] && list.length) list[0]['is_default'] = true;
    return { status: 204, body: null };
  },
  'customer',
);

// ---- codes promo et historique de consommation (Phase 2 : routes et formats proposés, à confirmer)
route(
  'GET',
  '/me/purchase-history',
  ({ customerId }) => purchaseHistory(load(), findCustomer(customerId).id),
  'customer',
);
route(
  'GET',
  '/me/promo-codes',
  ({ customerId }) => offersFor(load(), findCustomer(customerId).id),
  'customer',
);

const promoAdminOut = (p: DemoPromo) => ({ ...p, audience_label: AUDIENCE_LABEL[p.audience] });

function validatePromoInput(
  body: Record<string, unknown>,
  existing?: DemoPromo,
): Partial<DemoPromo> {
  const d = load();
  const det: Record<string, string[]> = {};
  const merged = { ...existing, ...body } as Partial<DemoPromo>;
  const code = String(merged.code ?? '')
    .trim()
    .toUpperCase();
  if (!/^[A-Z0-9]{3,30}$/.test(code))
    det['code'] = ['3 à 30 lettres majuscules ou chiffres, sans espace.'];
  else if (d.promos.some((p) => p.code === code && p.id !== existing?.id))
    det['code'] = ['Ce code existe déjà.'];
  if (!String(merged.label ?? '').trim()) det['label'] = ['Décrivez l’offre en une phrase.'];
  const value = Number(merged.value);
  if (merged.discount_type !== 'percent' && merged.discount_type !== 'fixed')
    det['discount_type'] = ['Type de remise invalide.'];
  else if (merged.discount_type === 'percent' && !(value >= 1 && value <= 100))
    det['value'] = ['Pourcentage entre 1 et 100.'];
  else if (merged.discount_type === 'fixed' && !(value >= 1))
    det['value'] = ['Montant supérieur à 0.'];
  if (!['all', 'customers', 'new_customers', 'loyal_customers'].includes(String(merged.audience)))
    det['audience'] = ['Public invalide.'];
  if (merged.audience === 'loyal_customers' && !(Number(merged.loyalty_min_orders) >= 1))
    det['loyalty_min_orders'] = ['Indiquez le nombre de commandes retirées exigé.'];
  if (merged.valid_from && merged.valid_until && merged.valid_from > merged.valid_until)
    det['valid_until'] = ['La fin doit être postérieure au début.'];
  for (const k of [
    'min_subtotal_xof',
    'max_discount_xof',
    'usage_limit',
    'per_customer_limit',
  ] as const) {
    const v = merged[k];
    if (v !== null && v !== undefined && !(Number(v) >= 1)) det[k] = ['Valeur positive ou vide.'];
  }
  if (Object.keys(det).length) throw invalid(det);
  const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
  return {
    code,
    label: String(merged.label).trim(),
    discount_type: merged.discount_type,
    value,
    min_subtotal_xof: num(merged.min_subtotal_xof),
    max_discount_xof: merged.discount_type === 'percent' ? num(merged.max_discount_xof) : null,
    valid_from: merged.valid_from || null,
    valid_until: merged.valid_until || null,
    usage_limit: num(merged.usage_limit),
    per_customer_limit: num(merged.per_customer_limit),
    audience: merged.audience,
    loyalty_min_orders:
      merged.audience === 'loyal_customers' ? num(merged.loyalty_min_orders) : null,
    is_active: merged.is_active ?? true,
  };
}

route(
  'GET',
  '/admin/promo-codes',
  ({ q }) => {
    let list = [...load().promos].sort((a, b) => b.created_at.localeCompare(a.created_at));
    const s = (q.get('search') ?? '').toUpperCase();
    if (s) list = list.filter((p) => p.code.includes(s) || p.label.toUpperCase().includes(s));
    if (q.get('is_active')) list = list.filter((p) => String(p.is_active) === q.get('is_active'));
    if (q.get('audience')) list = list.filter((p) => p.audience === q.get('audience'));
    return paginate(list.map(promoAdminOut), q, 50);
  },
  true,
);
route(
  'POST',
  '/admin/promo-codes',
  ({ body }) => {
    const d = load();
    const p = {
      id: ++d.nextId,
      usage_count: 0,
      created_at: now(),
      ...validatePromoInput(body ?? {}),
    } as DemoPromo;
    d.promos.push(p);
    save();
    return created(promoAdminOut(p));
  },
  true,
);
route(
  'GET',
  '/admin/promo-codes/:id/usage',
  ({ params }) => {
    const d = load();
    const p = d.promos.find((x) => x.id === Number(params['id']));
    if (!p) throw fail(404, 'not_found', 'Code promo introuvable.');
    const uses = d.orders
      .filter((o) => o.promo_code === p.code)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((o) => ({
        order_id: o.id,
        public_reference: o.public_reference,
        created_at: o.created_at,
        status: o.status,
        status_label: STATUS[o.status],
        customer_name: `${o.customer.first_name} ${o.customer.last_name}`,
        customer_id: o.customer_id,
        is_guest: o.customer_id === null,
        subtotal_xof: o.subtotal_xof,
        discount_xof: o.discount_xof,
        total_xof: o.total_xof,
      }));
    const live = uses.filter((u) => u.status !== 'cancelled');
    return {
      promo: promoAdminOut(p),
      totals: {
        orders: live.length,
        discount_xof: live.reduce((n, u) => n + u.discount_xof, 0),
        order_value_xof: live.reduce((n, u) => n + u.total_xof, 0),
        guest_orders: live.filter((u) => u.is_guest).length,
        customer_orders: live.filter((u) => !u.is_guest).length,
      },
      results: uses,
    };
  },
  true,
);
route(
  'GET',
  '/admin/promo-codes/:id',
  ({ params }) => {
    const p = load().promos.find((x) => x.id === Number(params['id']));
    if (!p) throw fail(404, 'not_found', 'Code promo introuvable.');
    return promoAdminOut(p);
  },
  true,
);
route(
  'PATCH',
  '/admin/promo-codes/:id',
  ({ params, body }) => {
    const p = load().promos.find((x) => x.id === Number(params['id']));
    if (!p) throw fail(404, 'not_found', 'Code promo introuvable.');
    // Le code d'un coupon déjà utilisé ne change plus : il figure sur des commandes.
    if (body?.code && String(body.code).toUpperCase() !== p.code && p.usage_count > 0) {
      throw invalid({
        code: [
          'Ce code a déjà été utilisé : il ne peut plus être renommé. Désactivez-le et créez-en un autre.',
        ],
      });
    }
    Object.assign(p, validatePromoInput(body ?? {}, p));
    save();
    return promoAdminOut(p);
  },
  true,
);

route(
  'GET',
  '/admin/customers',
  ({ q }) => {
    const d = load();
    let list = d.customers.map((c) => {
      const h = purchaseHistory(d, c.id);
      return {
        id: c.id,
        email: c.email,
        civility: (c as { civility?: string }).civility ?? '',
        civility_label:
          ({ mme: 'Madame', m: 'Monsieur' } as Record<string, string>)[
            (c as { civility?: string }).civility ?? ''
          ] ?? '',
        first_name: c.first_name,
        last_name: c.last_name,
        phone: c.phone,
        date_joined: c.date_joined,
        marketing_consent: c.marketing_consent,
        orders_count: h.orders_count,
        collected_orders_count: h.collected_orders_count,
        total_ordered_xof: h.total_ordered_xof,
        savings_xof: h.savings_xof,
        last_order_at: h.last_order_at,
      };
    });
    const s = (q.get('search') ?? '').toLowerCase();
    if (s)
      list = list.filter((c) =>
        `${c.first_name} ${c.last_name} ${c.email} ${c.phone}`.toLowerCase().includes(s),
      );
    const sorters: Record<string, (a: (typeof list)[0], b: (typeof list)[0]) => number> = {
      '-total_ordered_xof': (a, b) => b.total_ordered_xof - a.total_ordered_xof,
      '-last_order_at': (a, b) => (b.last_order_at ?? '').localeCompare(a.last_order_at ?? ''),
      '-date_joined': (a, b) => b.date_joined.localeCompare(a.date_joined),
    };
    list.sort(sorters[q.get('ordering') ?? ''] ?? sorters['-last_order_at']);
    return paginate(list, q, 25);
  },
  true,
);
route(
  'GET',
  '/admin/customers/:id',
  ({ params }) => {
    const d = load();
    const c = d.customers.find((x) => x.id === Number(params['id']));
    if (!c) throw fail(404, 'not_found', 'Client introuvable.');
    return {
      customer: customerOut(c),
      history: purchaseHistory(d, c.id),
      orders: d.orders
        .filter((o) => o.customer_id === c.id)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((o) => ({
          id: o.id,
          public_reference: o.public_reference,
          created_at: o.created_at,
          status: o.status,
          status_label: STATUS[o.status],
          payment_status: o.payment_status,
          payment_status_label: PAY[o.payment_status],
          total_xof: o.total_xof,
          discount_xof: o.discount_xof,
          promo_code: o.promo_code,
        })),
      addresses: (demoAddresses.get(c.id) ?? []).map(addrOut),
    };
  },
  true,
);

// ---------------------------------------------------------------- intercepteur

function respond(req: HttpRequest<unknown>, base: string): Observable<HttpResponse<unknown>> {
  const url = new URL(req.urlWithParams, location.origin);
  const path = url.pathname.slice(
    new URL(base, location.origin).pathname.replace(/\/+$/, '').length,
  );
  const incoming = req.headers.get('X-Visitor-Id');
  const visitor = incoming && UUID.test(incoming) ? incoming : uuidv4();
  const channel = req.headers.get('X-Client-Platform') ?? 'web';
  const headers = new HttpHeaders({ 'X-Visitor-Id': visitor, 'X-Demo-Data': 'true' });

  try {
    const r = routes.find((x) => x.method === req.method && x.re.test(path));
    if (!r) throw fail(404, 'not_found', 'Ressource introuvable (mode démonstration).');
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
    const adminEmail = adminTokens.get(token);
    const customerId = customerTokens.get(token);
    // Un jeton client ne donne jamais accès à l'administration, et inversement.
    if (r.auth === 'admin' && !adminEmail)
      throw fail(401, 'not_authenticated', 'Authentification requise.');
    if (r.auth === 'customer' && customerId === undefined)
      throw fail(401, 'not_authenticated', 'Authentification requise.');
    actorEmail = adminEmail ?? 'systeme';
    const params = path.match(r.re)?.groups ?? {};
    const out = r.handler({
      params,
      q: url.searchParams,
      body: structuredClone(req.body ?? {}),
      visitor,
      channel,
      headers: req.headers,
      base,
      adminEmail,
      customerId,
    }) as Result | unknown;
    const isResult =
      !!out &&
      typeof out === 'object' &&
      'body' in (out as object) &&
      ('status' in (out as object) || 'blob' in (out as object));
    const status = isResult ? ((out as Result).status ?? 200) : 200;
    const body = isResult ? (out as Result).body : out;
    // Copie : le composant ne doit pas pouvoir modifier la base en mémoire par référence.
    const safe = body instanceof Blob || body === null ? body : structuredClone(body);
    return of(new HttpResponse({ status, body: safe, headers, url: req.url }));
  } catch (e) {
    const err =
      e instanceof DemoError
        ? e
        : fail(500, 'server_error', 'Erreur inattendue (mode démonstration).');
    if (!(e instanceof DemoError)) console.error('[démo]', e);
    return throwError(
      () =>
        new HttpErrorResponse({
          status: err.status,
          statusText: 'Demo',
          url: req.url,
          headers,
          error: { error: { code: err.code, message: err.message, details: err.details } },
        }),
    );
  }
}

/** À placer en dernier dans la chaîne : les en-têtes visiteur et le jeton admin sont déjà ajoutés. */
export const demoApiInterceptor: HttpInterceptorFn = (req, next) => {
  const base = inject(API_BASE_URL);
  if (!req.url.startsWith(base)) return next(req);
  return of(null).pipe(
    delay(LATENCY_MS),
    mergeMap(() => respond(req, base)),
  );
};
