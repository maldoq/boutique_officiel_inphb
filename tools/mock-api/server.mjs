/**
 * API SIMULÉE — DÉVELOPPEMENT ET TESTS UNIQUEMENT.
 *
 * Reproduit le contrat de la spécification backend (parties C.5, G.1, G.3, G.4)
 * pour développer et tester le frontend sans le serveur Django.
 * Toutes les données sont FICTIVES et marquées « démonstration ».
 * Ce fichier n'est jamais inclus dans le build Angular et ne doit pas être déployé.
 *
 * Lancement : node tools/mock-api/server.mjs   (port 8000, préfixe /api/v1)
 * Compte de démonstration : demo@exemple.ci / demo-password-123 (non sensible)
 */
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';

const PORT = Number(process.env.PORT || 8000);
const BASE = `http://localhost:${PORT}`;
const WEB = process.env.WEB_BASE || 'http://localhost:4200';
const MAX_QTY = 10;
const now = () => new Date().toISOString();
const code = (n, alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789') => Array.from({ length: n }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');

// ---------------------------------------------------------------- données de démonstration
const categories = [
  { id: 1, slug: 'textile', name: 'Textile', parent: null, is_active: true, position: 1 },
  { id: 2, slug: 'papeterie', name: 'Papeterie', parent: null, is_active: true, position: 2 },
  { id: 3, slug: 'accessoires', name: 'Accessoires', parent: null, is_active: true, position: 3 },
];
let nextId = 100;
const products = [
  P(1, 'polo-inp-hb-vert', 'INP-TEX-001', 'Polo INP-HB Vert', 1, 12000, 15000, true, [['S', 'Vert', 4], ['M', 'Vert', 2], ['L', 'Vert', 8], ['XL', 'Vert', 0]]),
  P(2, 'tee-shirt-blanc', 'INP-TEX-002', 'Tee-shirt blanc brodé', 1, 7500, null, true, [['M', 'Blanc', 12], ['L', 'Blanc', 6]]),
  P(3, 'sweat-capuche', 'INP-TEX-003', 'Sweat à capuche INP-HB', 1, 18000, null, false, [['M', 'Gris', 3], ['L', 'Gris', 1]]),
  P(4, 'carnet-a5', 'INP-PAP-001', 'Carnet A5 FORMER – INNOVER – PRODUIRE', 2, 3500, null, true, [['', '', 40]]),
  P(5, 'stylo-metal', 'INP-PAP-002', 'Stylo métal gravé', 2, 2500, null, false, [['', '', 0]]),
  P(6, 'casquette', 'INP-ACC-001', 'Casquette INP-HB', 3, 5000, null, false, [['', 'Vert', 9], ['', 'Orange', 2]]),
  P(7, 'gourde', 'INP-ACC-002', 'Gourde isotherme 500 ml', 3, 9000, 11000, false, [['', '', 5]]),
  P(8, 'tote-bag', 'INP-ACC-003', 'Sac en toile INP-HB', 3, 4000, null, false, [['', '', 15]], true),
];
function P(id, slug, reference, name, category, price, compare, featured, vars, comingSoon = false) {
  return {
    id, slug, reference, name, category, price_xof: price, compare_at_price_xof: compare, is_featured: featured, is_coming_soon: comingSoon, is_active: true,
    short_description: `${name}. Produit de démonstration.`,
    description: `${name} aux couleurs de l’Institut.\n\nFiche de démonstration : texte, prix et stocks fictifs.`,
    created_at: new Date(Date.now() - id * 86400000).toISOString(),
    images: [],
    variants: vars.map(([size, color, stock], i) => ({
      id: id * 10 + i, sku: `${reference}-${size || 'STD'}-${color || 'STD'}`.toUpperCase(), size, color, model: '',
      label: [size, color].filter(Boolean).join(' / ') || 'Standard', price_xof: null, stock_quantity: stock, low_stock_threshold: null, is_active: true,
    })),
  };
}
const boxes = [
  { id: 1, code: 'BOX-CENTRE-01', label: 'Box Hall Centre', site: 'Centre', location_details: 'Hall principal, démonstration', is_active: true, notes: '' },
  { id: 2, code: 'BOX-ESA-01', label: 'Box ESA', site: 'ESA', location_details: 'Entrée ESA, démonstration', is_active: true, notes: '' },
  { id: 3, code: 'BOX-ESTP-01', label: 'Box ESTP', site: 'ESTP', location_details: 'Bibliothèque ESTP, démonstration', is_active: true, notes: '' },
];
const qrs = [
  { id: 1, code: 'CENTREPOLO', box: 1, product: 1, is_active: true, replaced_by: null, created_at: now(), note: '' },
  { id: 2, code: 'ESAPOLO22', box: 2, product: 1, is_active: true, replaced_by: null, created_at: now(), note: '' },
  { id: 3, code: 'CENTRECARN', box: 1, product: 4, is_active: true, replaced_by: null, created_at: now(), note: '' },
];
const pickup = { id: 1, code: 'BOUTIQUE-CENTRE', name: 'Boutique INP-HB Centre', address: 'Campus Centre, Yamoussoukro (démonstration)', opening_hours: 'Lun–Ven 8h–17h' };
const events = [];
const orders = [];
const qrHistory = { 1: [{ action: 'qr.create', actor_email: 'demo@exemple.ci', created_at: now() }], 2: [{ action: 'qr.create', actor_email: 'demo@exemple.ci', created_at: now() }], 3: [] };
const tokens = new Map(); // access -> user
const refreshTokens = new Set();
const USER = {
  id: 1, email: 'demo@exemple.ci', first_name: 'Compte', last_name: 'Démo', roles: ['RESPONSABLE_BOUTIQUE'], must_change_password: false,
  capabilities: ['catalog.view', 'catalog.manage', 'stock.view', 'stock.manage', 'orders.view', 'orders.manage', 'boxes.view', 'boxes.manage', 'tracking.view', 'analytics.view', 'analytics.export', 'audit.view', 'settings.manage', 'pickup.manage', 'payments.view'],
};

// ---------------------------------------------------------------- utilitaires
const LABELS = { in_stock: 'En stock', low_stock: 'Stock limité', out_of_stock: 'Rupture', coming_soon: 'Bientôt disponible' };
const STATUS = { pending: 'En attente de validation', preparing: 'En préparation', ready_for_pickup: 'Prête au retrait', collected: 'Retirée', cancelled: 'Annulée' };
const PAY = { unpaid: 'Non payée', pending: 'Paiement en cours', paid: 'Payée', failed: 'Paiement échoué', refunded: 'Remboursée' };
const cat = (id) => categories.find((c) => c.id === id);
const priceOf = (p, v) => v.price_xof ?? p.price_xof;
function vAvail(p, v) {
  if (p.is_coming_soon) return 'coming_soon';
  if (v.stock_quantity === 0) return 'out_of_stock';
  return v.stock_quantity <= (v.low_stock_threshold ?? 3) ? 'low_stock' : 'in_stock';
}
function pAvail(p) {
  const order = ['in_stock', 'low_stock', 'out_of_stock', 'coming_soon'];
  return p.variants.filter((v) => v.is_active).map((v) => vAvail(p, v)).sort((a, b) => order.indexOf(a) - order.indexOf(b))[0] ?? 'out_of_stock';
}
const summary = (p) => ({
  id: p.id, slug: p.slug, reference: p.reference, name: p.name, short_description: p.short_description,
  category: { id: p.category, slug: cat(p.category).slug, name: cat(p.category).name },
  price_xof: p.price_xof, compare_at_price_xof: p.compare_at_price_xof, is_on_sale: !!p.compare_at_price_xof, currency: 'XOF',
  main_image: null, availability: pAvail(p), availability_label: LABELS[pAvail(p)], has_variants: p.variants.length > 1,
});
const pv = (p, v) => ({ id: v.id, sku: v.sku, label: v.label, size: v.size, color: v.color, model: v.model, price_xof: priceOf(p, v), availability: vAvail(p, v), availability_label: LABELS[vAvail(p, v)], max_orderable_quantity: p.is_coming_soon ? 0 : Math.min(v.stock_quantity, MAX_QTY) });
const uniq = (a) => [...new Set(a.filter(Boolean))];
const detail = (p) => ({
  ...summary(p), description: p.description, images: p.images, is_coming_soon: p.is_coming_soon,
  options: { sizes: uniq(p.variants.map((v) => v.size)), colors: uniq(p.variants.map((v) => v.color)), models: [] },
  variants: p.variants.filter((v) => v.is_active).map((v) => pv(p, v)),
  related_products: products.filter((x) => x.category === p.category && x.id !== p.id).slice(0, 4).map((x) => ({ id: x.id, slug: x.slug, name: x.name, price_xof: x.price_xof, main_image: null })),
  seo: { title: `${p.name} | Boutique INP-HB`, description: p.short_description, canonical_path: `/produits/${p.slug}` },
});
const variantById = (id) => { for (const p of products) { const v = p.variants.find((x) => x.id === id); if (v) return { p, v }; } return null; };
const qrOut = (q) => {
  const b = boxes.find((x) => x.id === q.box); const p = products.find((x) => x.id === q.product);
  return { id: q.id, code: q.code, is_active: q.is_active, public_url: `${WEB}/q/${q.code}`, image_png_url: `${BASE}/api/v1/admin/qr-codes/${q.id}/image/?format=png`, image_svg_url: `${BASE}/api/v1/admin/qr-codes/${q.id}/image/?format=svg`, box: { id: b.id, code: b.code, label: b.label }, product: { id: p.id, slug: p.slug, name: p.name }, replaced_by: q.replaced_by, scans_count: events.filter((e) => e.event_type === 'qr_scan' && e.qr === q.id).length, note: q.note, created_at: q.created_at };
};
const boxOut = (b) => ({ ...b, active_qr_count: qrs.filter((q) => q.box === b.id && q.is_active).length, products: qrs.filter((q) => q.box === b.id && q.is_active).map((q) => { const p = products.find((x) => x.id === q.product); return { id: p.id, name: p.name, slug: p.slug }; }) });
const adminProduct = (p) => ({ ...p, category: { id: p.category, name: cat(p.category).name, slug: cat(p.category).slug }, availability: pAvail(p), availability_label: LABELS[pAvail(p)], total_stock: p.variants.reduce((n, v) => n + v.stock_quantity, 0), variants: p.variants.map((v) => ({ ...v, effective_price_xof: priceOf(p, v), availability: vAvail(p, v), availability_label: LABELS[vAvail(p, v)] })) });
function publicOrder(o, withCode) {
  const base = {
    public_reference: o.public_reference, status: o.status, status_label: STATUS[o.status], payment_status: o.payment_status, payment_status_label: PAY[o.payment_status],
    payment_message: 'Le paiement en ligne n’est pas encore activé. Votre commande est enregistrée et en attente de validation par la Boutique.',
    fulfillment_method: 'click_and_collect', pickup_point: pickup,
    items: o.items.map((i) => ({ product_name: i.product_name, variant_label: i.variant_label, sku: i.sku, unit_price_xof: i.unit_price_xof, quantity: i.quantity, line_total_xof: i.line_total_xof, source: i.source_qr ? { qr_code: i.source_qr, box_code: i.source_box } : null })),
    subtotal_xof: o.total_xof, discount_xof: 0, shipping_fee_xof: 0, total_xof: o.total_xof, currency: 'XOF', created_at: o.created_at, ready_at: o.ready_at, collected_at: o.collected_at, cancelled_at: o.cancelled_at,
    customer_display_name: `${o.customer.first_name[0]}. ${o.customer.last_name[0]}.`,
  };
  return withCode ? { ...base, pickup_code: o.pickup_code, pickup_qr_payload: `INPHB-PICKUP:${o.public_reference}:${o.pickup_code}`, warnings: o.warnings ?? [] } : base;
}
const adminOrder = (o) => ({ id: o.id, ...publicOrder(o, true), channel: o.channel, customer: o.customer, source_box: o.items.find((i) => i.source_box) ? { code: o.items.find((i) => i.source_box).source_box } : null, status_history: o.history, internal_note: o.internal_note ?? '', customer_note: o.customer_note, cancellation_reason: o.cancellation_reason ?? '', items: o.items.map((i) => ({ ...i, source: i.source_qr ? { qr_code: i.source_qr, box_code: i.source_box } : null })) });

function paginate(list, q, size = 20) {
  const page = Math.max(1, Number(q.get('page') || 1)); const ps = Math.min(100, Number(q.get('page_size') || size));
  const start = (page - 1) * ps;
  if (start > 0 && start >= list.length) throw err(404, 'not_found', 'Page invalide.');
  return { count: list.length, next: start + ps < list.length ? `?page=${page + 1}` : null, previous: page > 1 ? `?page=${page - 1}` : null, results: list.slice(start, start + ps) };
}
function err(status, codeStr, message, details = {}) { const e = new Error(message); e.status = status; e.payload = { error: { code: codeStr, message, details } }; return e; }
const inPeriod = (iso, q) => { const d = iso.slice(0, 10); return (!q.get('date_from') || d >= q.get('date_from')) && (!q.get('date_to') || d <= q.get('date_to')); };

// ---------------------------------------------------------------- routes
const routes = [];
const route = (method, pattern, handler, auth = false) => routes.push({ method, re: new RegExp(`^/api/v1${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}/?$`), handler, auth });

route('GET', '/health', () => ({ status: 'ok', database: 'ok', version: 'mock', time: now() }));
route('GET', '/app/config', () => ({
  shop: { name: 'Boutique INP-HB', slogan: 'FORMER – INNOVER – PRODUIRE', contact_phone: '', contact_email: '' }, currency: 'XOF',
  mobile: { min_supported_version: '1.0.0', latest_version: '1.0.0' },
  features: { guest_checkout: true, online_payment: false, customer_accounts: false, delivery: false, promo_codes: false },
  payment: { enabled: false, message: 'Le paiement en ligne n’est pas encore activé. Votre commande sera enregistrée et validée par la Boutique.' },
  limits: { max_qty_per_line: MAX_QTY, max_lines_per_order: 30 }, pickup_points: [pickup], legal_pages: [], maintenance_mode: false,
}));
route('GET', '/categories', () => categories.filter((c) => c.is_active).map((c) => ({ id: c.id, slug: c.slug, name: c.name, children: [], product_count: products.filter((p) => p.is_active && p.category === c.id).length })));
route('GET', '/pickup-points', () => [pickup]);
route('GET', '/products', ({ q }) => {
  let list = products.filter((p) => p.is_active && cat(p.category).is_active);
  const s = (q.get('search') || '').toLowerCase();
  if (s) list = list.filter((p) => `${p.name} ${p.reference} ${p.short_description}`.toLowerCase().includes(s));
  if (q.get('category')) list = list.filter((p) => cat(p.category).slug === q.get('category'));
  if (q.get('min_price')) list = list.filter((p) => p.price_xof >= Number(q.get('min_price')));
  if (q.get('max_price')) list = list.filter((p) => p.price_xof <= Number(q.get('max_price')));
  if (q.get('availability')) list = list.filter((p) => pAvail(p) === q.get('availability'));
  if (q.get('featured') === 'true') list = list.filter((p) => p.is_featured);
  const o = q.get('ordering');
  const sorters = { price: (a, b) => a.price_xof - b.price_xof, '-price': (a, b) => b.price_xof - a.price_xof, name: (a, b) => a.name.localeCompare(b.name), '-created_at': (a, b) => b.created_at.localeCompare(a.created_at) };
  if (sorters[o]) list = [...list].sort(sorters[o]);
  return paginate(list.map(summary), q);
});
route('GET', '/products/:slug', ({ params }) => {
  const p = products.find((x) => x.slug === params.slug && x.is_active);
  if (!p) throw err(404, 'not_found', 'Produit introuvable.');
  return detail(p);
});
route('GET', '/qr/:code/resolve', ({ params, visitor, channel }) => {
  const q = qrs.find((x) => x.code === params.code.toUpperCase());
  if (!q) throw err(404, 'qr_not_found', 'Ce QR code est inconnu.');
  const b = boxes.find((x) => x.id === q.box); const p = products.find((x) => x.id === q.product);
  if (!q.is_active || !b.is_active || !p.is_active) throw err(410, 'qr_inactive', "Ce QR code n'est plus actif.", { redirect_path: '/' });
  const recent = events.find((e) => e.event_type === 'qr_scan' && e.qr === q.id && e.visitor_id === visitor && Date.now() - Date.parse(e.occurred_at) < 10000);
  const ev = recent ?? record('qr_scan', { visitor, channel, qr: q.id, box: b.id, product: p.id });
  return { qr_code: q.code, box: { code: b.code, label: b.label, site: b.site }, product: { id: p.id, slug: p.slug, name: p.name }, redirect_path: `/produits/${p.slug}?src=${q.code}`, attribution: { source_qr_code: q.code, source_box_code: b.code, source_product_id: p.id, scanned_at: ev.occurred_at }, visitor_id: visitor };
});
function record(type, { visitor, channel, qr = null, box = null, product = null, variant = null, order = null, quantity = null }) {
  const e = { id: events.length + 1, event_type: type, occurred_at: now(), visitor_id: visitor, channel, qr, box, product, variant, order, quantity };
  events.push(e);
  return e;
}
route('POST', '/tracking/events', ({ body, visitor, channel, setStatus }) => {
  const allowed = ['product_view', 'add_to_cart', 'remove_from_cart', 'checkout_started'];
  if (!allowed.includes(body.event_type)) throw err(400, 'validation_error', 'Certaines données sont invalides.', { event_type: ['Type d’événement non autorisé.'] });
  const p = products.find((x) => x.id === body.product_id || x.slug === body.product_slug);
  if (!p) throw err(400, 'validation_error', 'Certaines données sont invalides.', { product_id: ['Produit inconnu.'] });
  const q = body.source_qr_code ? qrs.find((x) => x.code === body.source_qr_code && x.product === p.id) : null;
  const e = record(body.event_type, { visitor, channel, qr: q?.id ?? null, box: q?.box ?? null, product: p.id, variant: body.variant_id ?? null, quantity: body.quantity ?? null });
  setStatus(201);
  return { id: e.id, recorded: true, attribution_applied: !!q, visitor_id: visitor };
});
function validateLines(items) {
  return items.map((it) => {
    const f = variantById(it.variant_id);
    if (!f) return { variant_id: it.variant_id, product_name: '?', variant_label: '?', unit_price_xof: 0, quantity: it.quantity, line_total_xof: 0, availability: 'out_of_stock', max_orderable_quantity: 0, issues: [{ code: 'product_unavailable', message: 'Produit indisponible.' }] };
    const { p, v } = f; const unit = priceOf(p, v); const max = p.is_coming_soon ? 0 : Math.min(v.stock_quantity, MAX_QTY);
    const issues = [];
    if (p.is_coming_soon) issues.push({ code: 'product_unavailable', message: 'Ce produit n’est pas encore commandable.' });
    else if (v.stock_quantity === 0) issues.push({ code: 'out_of_stock', message: 'Cette variante est en rupture.' });
    else if (it.quantity > v.stock_quantity) issues.push({ code: 'insufficient_stock', message: `Seulement ${v.stock_quantity} disponible(s).` });
    if (it.quantity > MAX_QTY) issues.push({ code: 'quantity_limit_exceeded', message: `Maximum ${MAX_QTY} par ligne.` });
    if (it.expected_unit_price_xof !== undefined && it.expected_unit_price_xof !== unit) issues.push({ code: 'price_changed', message: 'Le prix a changé depuis votre ajout.' });
    return { variant_id: v.id, product_name: p.name, variant_label: v.label, unit_price_xof: unit, quantity: it.quantity, line_total_xof: unit * it.quantity, availability: vAvail(p, v), max_orderable_quantity: max, issues };
  });
}
route('POST', '/cart/validate', ({ body }) => {
  const items = validateLines(body.items || []);
  const subtotal = items.reduce((n, i) => n + i.line_total_xof, 0);
  return { items, subtotal_xof: subtotal, discount_xof: 0, fees_xof: 0, total_xof: subtotal, currency: 'XOF', is_valid: items.every((i) => !i.issues.some((x) => x.code !== 'price_changed')) };
});
route('POST', '/orders', ({ body, visitor, channel, headers, setStatus }) => {
  const key = headers['idempotency-key'];
  const existing = key && orders.find((o) => o.idempotency_key === key);
  if (existing) { setStatus(200); return publicOrder(existing, true); }
  const c = body.customer || {}; const det = {};
  if (!c.first_name || c.first_name.trim().length < 2) det['customer'] = { ...(det.customer || {}), first_name: ['Prénom invalide.'] };
  if (!c.last_name || c.last_name.trim().length < 2) det['customer'] = { ...(det.customer || {}), last_name: ['Nom invalide.'] };
  const digits = (c.phone || '').replace(/\D/g, '');
  if (digits.length < 10) det['customer'] = { ...(det.customer || {}), phone: ['Numéro de téléphone invalide.'] };
  if (body.pickup_point_id !== 1) throw err(400, 'pickup_point_unavailable', 'Point de retrait inconnu ou inactif.');
  if (Object.keys(det).length) throw err(400, 'validation_error', 'Certaines données sont invalides.', det);
  const lines = validateLines(body.items || []);
  const bad = lines.filter((l) => l.issues.some((i) => i.code !== 'price_changed'));
  if (bad.length) throw err(409, 'insufficient_stock', `Stock insuffisant pour « ${bad[0].product_name} – ${bad[0].variant_label} ».`, { items: bad.map((l) => ({ variant_id: l.variant_id, requested: l.quantity, available: l.max_orderable_quantity })) });
  const warnings = []; const items = [];
  (body.items || []).forEach((it, idx) => {
    const { p, v } = variantById(it.variant_id); const l = lines[idx];
    let q = it.source_qr_code ? qrs.find((x) => x.code === it.source_qr_code) : null;
    if (it.source_qr_code && (!q || q.product !== p.id)) { warnings.push({ code: 'attribution_ignored', source_qr_code: it.source_qr_code }); q = null; }
    v.stock_quantity -= it.quantity;
    items.push({ product_id: p.id, variant_id: v.id, product_name: p.name, product_reference: p.reference, variant_label: v.label, sku: v.sku, unit_price_xof: l.unit_price_xof, quantity: it.quantity, line_total_xof: l.line_total_xof, source_qr: q?.code ?? null, source_box: q ? boxes.find((b) => b.id === q.box).code : null, source_box_id: q?.box ?? null, source_qr_id: q?.id ?? null });
  });
  const o = { id: randomUUID(), public_reference: `CMD-${code(8)}`, pickup_code: code(6), status: 'pending', payment_status: 'unpaid', customer: { ...c, phone: `+225${digits.slice(-10)}` }, customer_note: body.customer_note || '', channel, visitor, items, total_xof: items.reduce((n, i) => n + i.line_total_xof, 0), created_at: now(), ready_at: null, collected_at: null, cancelled_at: null, idempotency_key: key, warnings, history: [{ from_status: null, to_status: 'pending', to_status_label: STATUS.pending, created_at: now(), changed_by: null }] };
  orders.push(o);
  const sources = new Set(items.map((i) => i.source_qr_id));
  for (const s of sources) { const i = items.find((x) => x.source_qr_id === s); record('order_created', { visitor, channel, qr: s, box: i.source_box_id, product: i.product_id, order: o.id }); }
  setStatus(201);
  return publicOrder(o, true);
});
route('GET', '/orders/:ref', ({ params }) => { const o = orders.find((x) => x.public_reference === params.ref); if (!o) throw err(404, 'not_found', 'Commande introuvable.'); return publicOrder(o, false); });
route('POST', '/orders/lookup', ({ body }) => {
  const o = orders.find((x) => x.public_reference === (body.public_reference || '').toUpperCase() && x.customer.phone.replace(/\D/g, '').endsWith((body.phone || '').replace(/\D/g, '').slice(-10)));
  if (!o) throw err(404, 'not_found', 'Commande introuvable.');
  return publicOrder(o, true);
});
route('POST', '/payments/initiate', () => { throw err(503, 'payment_not_configured', 'Le paiement en ligne n’est pas encore activé.'); });

// ---- admin
route('POST', '/admin/auth/login', ({ body }) => {
  if ((body.email || body.username) !== USER.email || body.password !== 'demo-password-123') throw err(401, 'invalid_credentials', 'E-mail ou mot de passe incorrect.');
  const access = randomUUID(); const refresh = randomUUID(); tokens.set(access, USER); refreshTokens.add(refresh);
  return { access, refresh, access_expires_in: 1800, user: USER };
});
route('POST', '/admin/auth/refresh', ({ body }) => {
  if (!refreshTokens.has(body.refresh)) throw err(401, 'authentication_failed', 'Session expirée.');
  refreshTokens.delete(body.refresh); const access = randomUUID(); const refresh = randomUUID(); tokens.set(access, USER); refreshTokens.add(refresh);
  return { access, refresh };
});
route('POST', '/admin/auth/logout', ({ body, setStatus }) => { refreshTokens.delete(body.refresh); setStatus(204); return null; }, true);
route('GET', '/admin/auth/me', () => USER, true);
route('GET', '/admin/categories', () => categories.map((c) => ({ ...c, product_count: products.filter((p) => p.category === c.id).length })), true);
route('POST', '/admin/categories', ({ body, setStatus }) => {
  if (!body.name?.trim()) throw err(400, 'validation_error', 'Certaines données sont invalides.', { name: ['Nom obligatoire.'] });
  const c = { id: ++nextId, slug: body.name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-'), name: body.name, parent: body.parent ?? null, is_active: !!body.is_active, position: 9 };
  categories.push(c); setStatus(201); return c;
}, true);
route('PATCH', '/admin/categories/:id', ({ params, body }) => { const c = categories.find((x) => x.id === Number(params.id)); Object.assign(c, body); return c; }, true);
route('GET', '/admin/products', ({ q }) => {
  let list = products.map(adminProduct);
  const s = (q.get('search') || '').toLowerCase(); if (s) list = list.filter((p) => `${p.name} ${p.reference}`.toLowerCase().includes(s));
  if (q.get('category')) list = list.filter((p) => p.category.id === Number(q.get('category')));
  if (q.get('is_active')) list = list.filter((p) => String(p.is_active) === q.get('is_active'));
  if (q.get('availability')) list = list.filter((p) => p.availability === q.get('availability'));
  if (q.get('low_stock') === 'true') list = list.filter((p) => p.variants.some((v) => v.availability === 'low_stock' || v.availability === 'out_of_stock'));
  if (q.get('ordering') === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
  return paginate(list, q, 25);
}, true);
route('GET', '/admin/products/:id', ({ params }) => { const p = products.find((x) => x.id === Number(params.id)); if (!p) throw err(404, 'not_found', 'Produit introuvable.'); return adminProduct(p); }, true);
route('PATCH', '/admin/products/:id', ({ params, body }) => {
  const p = products.find((x) => x.id === Number(params.id));
  if (body.price_xof !== undefined && !(body.price_xof > 0)) throw err(400, 'validation_error', 'Certaines données sont invalides.', { price_xof: ['Le prix doit être supérieur à 0.'] });
  Object.assign(p, body); return adminProduct(p);
}, true);
route('POST', '/admin/products', ({ body, setStatus }) => {
  if (products.some((p) => p.reference === body.reference)) throw err(400, 'validation_error', 'Certaines données sont invalides.', { reference: ['Cette référence existe déjà.'] });
  const id = ++nextId;
  const p = { ...P(id, body.slug || `produit-${id}`, body.reference, body.name, body.category, body.price_xof, body.compare_at_price_xof, body.is_featured, []), ...body, id, images: [], variants: [] };
  p.variants = (body.variants || []).map((v, i) => ({ id: id * 10 + i, sku: v.sku, size: v.size || '', color: v.color || '', model: v.model || '', label: [v.size, v.color, v.model].filter(Boolean).join(' / ') || 'Standard', price_xof: null, stock_quantity: v.initial_stock || 0, low_stock_threshold: v.low_stock_threshold ?? null, is_active: true }));
  products.push(p); setStatus(201); return adminProduct(p);
}, true);
route('GET', '/admin/products/:id/variants', ({ params }) => adminProduct(products.find((x) => x.id === Number(params.id))).variants, true);
route('POST', '/admin/variants/:id/stock-adjustments', ({ params, body, setStatus }) => {
  const { v } = variantById(Number(params.id));
  const next = body.new_quantity !== undefined ? body.new_quantity : v.stock_quantity + body.delta;
  if (next < 0) throw err(400, 'validation_error', 'Le stock ne peut pas devenir négatif.', { delta: ['Stock insuffisant.'] });
  v.stock_quantity = next; setStatus(201); return { balance_after: next };
}, true);
route('PATCH', '/admin/variants/:id', ({ params, body }) => { const { v } = variantById(Number(params.id)); Object.assign(v, body); v.label = [v.size, v.color, v.model].filter(Boolean).join(' / ') || 'Standard'; return v; }, true);
route('GET', '/admin/stock/alerts', () => products.flatMap((p) => p.variants.filter((v) => ['low_stock', 'out_of_stock'].includes(vAvail(p, v))).map((v) => ({ variant_id: v.id, sku: v.sku, label: v.label, product: { id: p.id, name: p.name }, stock_quantity: v.stock_quantity, low_stock_threshold: v.low_stock_threshold }))), true);
route('GET', '/admin/orders', ({ q }) => {
  let list = [...orders].reverse();
  const counts = Object.fromEntries(Object.keys(STATUS).map((s) => [s, orders.filter((o) => o.status === s).length]));
  if (q.get('status')) list = list.filter((o) => o.status === q.get('status'));
  if (q.get('payment_status')) list = list.filter((o) => o.payment_status === q.get('payment_status'));
  const s = (q.get('search') || '').toLowerCase(); if (s) list = list.filter((o) => `${o.public_reference} ${o.customer.first_name} ${o.customer.last_name} ${o.customer.phone}`.toLowerCase().includes(s));
  list = list.filter((o) => inPeriod(o.created_at, q));
  return { ...paginate(list.map(adminOrder), q, 25), meta: { status_counts: counts } };
}, true);
const findOrder = (id) => { const o = orders.find((x) => x.id === id); if (!o) throw err(404, 'not_found', 'Commande introuvable.'); return o; };
route('GET', '/admin/orders/:id', ({ params }) => adminOrder(findOrder(params.id)), true);
route('PATCH', '/admin/orders/:id', ({ params, body }) => { const o = findOrder(params.id); o.internal_note = body.internal_note; return adminOrder(o); }, true);
const NEXT = { pending: ['preparing', 'ready_for_pickup', 'cancelled'], preparing: ['ready_for_pickup', 'cancelled'], ready_for_pickup: ['collected', 'cancelled'], collected: [], cancelled: [] };
function transition(o, to, extra = {}) {
  if (!NEXT[o.status].includes(to)) throw err(409, 'invalid_status_transition', `Transition impossible de « ${STATUS[o.status]} » vers « ${STATUS[to]} ».`);
  o.history.push({ from_status: o.status, to_status: to, to_status_label: STATUS[to], created_at: now(), changed_by: USER.email, note: extra.note || '' });
  o.status = to;
  if (to === 'ready_for_pickup') o.ready_at = now();
  if (to === 'collected') o.collected_at = now();
  if (to === 'cancelled') { o.cancelled_at = now(); o.cancellation_reason = extra.reason; for (const i of o.items) variantById(i.variant_id).v.stock_quantity += i.quantity; }
}
route('PATCH', '/admin/orders/:id/status', ({ params, body }) => {
  const o = findOrder(params.id);
  if (body.status === 'cancelled' && !body.reason) throw err(400, 'validation_error', 'Certaines données sont invalides.', { reason: ['Le motif est obligatoire.'] });
  if (body.status === 'collected' && body.pickup_code !== o.pickup_code) throw err(400, 'validation_error', 'Certaines données sont invalides.', { pickup_code: ['Le code de retrait est obligatoire pour cette transition.'] });
  transition(o, body.status, body); return adminOrder(o);
}, true);
route('POST', '/admin/orders/pickup-lookup', ({ body }) => {
  const c = body.code || (body.payload || '').split(':')[2];
  const o = orders.find((x) => x.pickup_code === (c || '').toUpperCase()); if (!o) throw err(404, 'not_found', 'Commande introuvable.'); return adminOrder(o);
}, true);
route('POST', '/admin/orders/:id/verify-pickup', ({ params, body }) => {
  const o = findOrder(params.id);
  if (o.status !== 'ready_for_pickup') throw err(409, 'invalid_status_transition', 'La commande n’est pas prête au retrait.');
  if ((body.pickup_code || '').toUpperCase() !== o.pickup_code) throw err(400, 'invalid_pickup_code', 'Code de retrait incorrect.');
  transition(o, 'collected'); return adminOrder(o);
}, true);
route('GET', '/admin/boxes', () => boxes.map(boxOut), true);
route('POST', '/admin/boxes', ({ body, setStatus }) => {
  if (!/^BOX-[A-Z0-9]+(-[A-Z0-9]+)*$/.test(body.code || '')) throw err(400, 'validation_error', 'Certaines données sont invalides.', { code: ['Format attendu : BOX-CENTRE-01.'] });
  if (boxes.some((b) => b.code === body.code)) throw err(400, 'validation_error', 'Certaines données sont invalides.', { code: ['Ce code existe déjà.'] });
  const b = { id: ++nextId, notes: '', ...body }; boxes.push(b); setStatus(201); return boxOut(b);
}, true);
route('GET', '/admin/boxes/:id', ({ params }) => { const b = boxes.find((x) => x.id === Number(params.id)); if (!b) throw err(404, 'not_found', 'Box introuvable.'); return boxOut(b); }, true);
route('PATCH', '/admin/boxes/:id', ({ params, body }) => { const b = boxes.find((x) => x.id === Number(params.id)); Object.assign(b, body); return boxOut(b); }, true);
route('GET', '/admin/boxes/:id/qr-codes', ({ params }) => qrs.filter((q) => q.box === Number(params.id)).map(qrOut), true);
route('GET', '/admin/qr-codes', ({ q }) => {
  let list = qrs; if (q.get('is_active')) list = list.filter((x) => String(x.is_active) === q.get('is_active'));
  return paginate(list.map(qrOut), q, 100);
}, true);
route('POST', '/admin/qr-codes', ({ body, setStatus }) => {
  if (qrs.some((x) => x.box === body.box_id && x.product === body.product_id && x.is_active)) throw err(409, 'qr_conflict', 'Un QR actif existe déjà pour ce couple box–produit.');
  const qn = { id: ++nextId, code: code(10), box: body.box_id, product: body.product_id, is_active: true, replaced_by: null, created_at: now(), note: body.note || '' };
  qrs.push(qn); qrHistory[qn.id] = [{ action: 'qr.create', actor_email: USER.email, created_at: now() }]; setStatus(201); return qrOut(qn);
}, true);
const findQr = (id) => qrs.find((x) => x.id === Number(id));
route('POST', '/admin/qr-codes/:id/deactivate', ({ params }) => { const x = findQr(params.id); x.is_active = false; qrHistory[x.id].push({ action: 'qr.deactivate', actor_email: USER.email, created_at: now() }); return qrOut(x); }, true);
route('POST', '/admin/qr-codes/:id/activate', ({ params }) => {
  const x = findQr(params.id);
  if (qrs.some((o) => o.id !== x.id && o.box === x.box && o.product === x.product && o.is_active)) throw err(409, 'qr_conflict', 'Un QR actif existe déjà pour ce couple box–produit.');
  x.is_active = true; qrHistory[x.id].push({ action: 'qr.activate', actor_email: USER.email, created_at: now() }); return qrOut(x);
}, true);
route('POST', '/admin/qr-codes/:id/regenerate', ({ params }) => {
  const x = findQr(params.id); const n = { ...x, id: ++nextId, code: code(10), created_at: now(), replaced_by: null };
  x.is_active = false; x.replaced_by = { id: n.id, code: n.code }; qrs.push(n);
  qrHistory[n.id] = [{ action: 'qr.create', actor_email: USER.email, created_at: now() }]; qrHistory[x.id].push({ action: 'qr.regenerate', actor_email: USER.email, created_at: now() });
  return qrOut(n);
}, true);
route('POST', '/admin/qr-codes/:id/reassign', ({ params, body }) => {
  const x = findQr(params.id); const box = body.box_id ?? x.box; const product = body.product_id ?? x.product;
  if (qrs.some((o) => o.id !== x.id && o.box === box && o.product === product && o.is_active)) throw err(409, 'qr_conflict', 'Un QR actif existe déjà pour ce couple box–produit.');
  x.box = box; x.product = product; qrHistory[x.id].push({ action: 'qr.reassign', actor_email: USER.email, created_at: now() }); return qrOut(x);
}, true);
route('GET', '/admin/qr-codes/:id/history', ({ params }) => qrHistory[Number(params.id)] ?? [], true);
route('GET', '/admin/qr-codes/:id/image', ({ params, raw }) => {
  const x = findQr(params.id);
  raw('image/svg+xml', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#fff"/><rect x="20" y="20" width="160" height="160" fill="none" stroke="#000" stroke-width="6" stroke-dasharray="12 8"/><text x="100" y="95" font-family="sans-serif" font-size="14" text-anchor="middle">IMAGE QR SIMULÉE</text><text x="100" y="120" font-family="monospace" font-size="14" text-anchor="middle">${x.code}</text></svg>`);
}, true);
route('GET', '/admin/tracking/events', ({ q }) => {
  let list = [...events].reverse().filter((e) => inPeriod(e.occurred_at, q));
  for (const k of ['event_type', 'channel']) if (q.get(k)) list = list.filter((e) => e[k] === q.get(k));
  if (q.get('box')) list = list.filter((e) => e.box === Number(q.get('box')));
  if (q.get('product')) list = list.filter((e) => e.product === Number(q.get('product')));
  if (q.get('qr')) list = list.filter((e) => qrs.find((x) => x.id === e.qr)?.code === q.get('qr'));
  return paginate(list.map((e) => ({ ...e, visitor_id: e.visitor_id.slice(0, 8), qr: e.qr ? { code: findQr(e.qr).code } : null, box: e.box ? { code: boxes.find((b) => b.id === e.box).code } : null, product: e.product ? { id: e.product, name: products.find((p) => p.id === e.product).name } : null, variant: e.variant ? { id: e.variant, label: variantById(e.variant)?.v.label } : null, order: e.order ? { public_reference: orders.find((o) => o.id === e.order).public_reference } : null })), q, 50);
}, true);
route('GET', '/admin/analytics/box-performance', ({ q }) => {
  const evs = events.filter((e) => e.box && inPeriod(e.occurred_at, q)); const groupBy = q.get('group_by') || 'box';
  const keys = groupBy === 'box' ? boxes.map((b) => ({ box: b })) : qrs.map((x) => ({ box: boxes.find((b) => b.id === x.box), product: products.find((p) => p.id === x.product) })).filter((v, i, a) => a.findIndex((w) => w.box.id === v.box.id && w.product.id === v.product.id) === i);
  const rows = keys.map(({ box, product }) => {
    const m = (e) => e.box === box.id && (!product || e.product === product.id);
    const E = evs.filter(m); const vis = (t) => new Set(E.filter((e) => e.event_type === t).map((e) => e.visitor_id)).size;
    const lines = orders.filter((o) => o.status !== 'cancelled' && inPeriod(o.created_at, q)).flatMap((o) => o.items.filter((i) => i.source_box_id === box.id && (!product || i.product_id === product.id)).map((i) => ({ ...i, o })));
    const uv = vis('qr_scan'); const ordersAttr = new Set(lines.map((l) => l.o.id)).size; const rate = (a, b) => (b ? Math.round((a / b) * 10000) / 10000 : null);
    return { box: { id: box.id, code: box.code, label: box.label }, ...(product ? { product: { id: product.id, name: product.name } } : {}), scans: E.filter((e) => e.event_type === 'qr_scan').length, unique_visitors: uv, product_views: E.filter((e) => e.event_type === 'product_view').length, add_to_cart: E.filter((e) => e.event_type === 'add_to_cart').length, orders_attributed: ordersAttr, units_attributed: lines.reduce((n, l) => n + l.quantity, 0), order_value_attributed_xof: lines.reduce((n, l) => n + l.line_total_xof, 0), paid_revenue_xof: lines.filter((l) => l.o.payment_status === 'paid').reduce((n, l) => n + l.line_total_xof, 0), rates: { scan_to_view: rate(vis('product_view'), uv), view_to_cart: rate(vis('add_to_cart'), vis('product_view')), scan_to_order: rate(ordersAttr, uv) } };
  });
  const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
  return { period: { date_from: q.get('date_from'), date_to: q.get('date_to') }, group_by: groupBy, definitions: { scans: 'Événements qr_scan des QR de la box (doublons < 10 s filtrés).', unique_visitors: 'Identifiants de visite distincts ayant scanné un QR de la box.', order_value_attributed_xof: 'Somme des lignes de commandes non annulées attribuées à la box — n’est pas du chiffre d’affaires encaissé.', paid_revenue_xof: 'Même somme limitée aux commandes payées (0 tant que le paiement n’est pas connecté).', scan_to_order: 'orders_attributed ÷ unique_visitors (null si 0).' }, results: rows, totals: { scans: sum('scans'), unique_visitors: sum('unique_visitors'), product_views: sum('product_views'), add_to_cart: sum('add_to_cart'), orders_attributed: sum('orders_attributed'), order_value_attributed_xof: sum('order_value_attributed_xof'), paid_revenue_xof: sum('paid_revenue_xof') } };
}, true);
route('GET', '/admin/dashboard/summary', ({ q }) => {
  const os = orders.filter((o) => inPeriod(o.created_at, q)); const live = os.filter((o) => o.status !== 'cancelled');
  const value = live.reduce((n, o) => n + o.total_xof, 0); const paid = live.filter((o) => o.payment_status === 'paid').reduce((n, o) => n + o.total_xof, 0);
  const units = {}; for (const o of live) for (const i of o.items) units[i.product_name] = (units[i.product_name] || 0) + i.quantity;
  const views = {}; for (const e of events.filter((e) => e.event_type === 'product_view' && inPeriod(e.occurred_at, q))) { const n = products.find((p) => p.id === e.product).name; views[n] = (views[n] || 0) + 1; }
  const byCat = {}; for (const o of live) for (const i of o.items) { const c = cat(products.find((p) => p.id === i.product_id).category).name; byCat[c] = (byCat[c] || 0) + i.line_total_xof; }
  const allVariants = products.flatMap((p) => p.variants.map((v) => vAvail(p, v)));
  return { period: { date_from: q.get('date_from'), date_to: q.get('date_to') }, orders_count: live.length, order_value_xof: value, paid_revenue_xof: paid, average_order_value_xof: live.length ? Math.round(value / live.length) : null, orders_by_status: Object.keys(STATUS).map((s) => ({ status: s, label: STATUS[s], count: os.filter((o) => o.status === s).length })), orders_to_prepare: os.filter((o) => ['pending', 'preparing'].includes(o.status)).length, orders_ready: os.filter((o) => o.status === 'ready_for_pickup').length, orders_collected: os.filter((o) => o.status === 'collected').length, low_stock_variants: allVariants.filter((a) => a === 'low_stock').length, out_of_stock_variants: allVariants.filter((a) => a === 'out_of_stock').length, scans: events.filter((e) => e.event_type === 'qr_scan' && inPeriod(e.occurred_at, q)).length, top_products_sold: Object.entries(units).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, u]) => ({ name, units: u })), top_products_viewed: Object.entries(views).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, v]) => ({ name, views: v })), sales_by_category: Object.entries(byCat).map(([category, v]) => ({ category, value_xof: v })), sales_by_pickup_point: live.length ? [{ pickup_point: pickup.name, orders: live.length, value_xof: value }] : [], sales_by_payment_method: [] };
}, true);

// ---------------------------------------------------------------- serveur
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Headers', 'content-type, authorization, idempotency-key, x-visitor-id, x-client-platform, x-app-version');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Expose-Headers', 'X-Visitor-Id');
  if (req.method === 'OPTIONS') return res.writeHead(204).end();
  const url = new URL(req.url, BASE);
  const visitor = UUID.test(req.headers['x-visitor-id'] || '') ? req.headers['x-visitor-id'] : randomUUID();
  res.setHeader('X-Visitor-Id', visitor);
  let body = {};
  if (['POST', 'PATCH'].includes(req.method)) {
    const chunks = []; for await (const c of req) chunks.push(c);
    try { body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}; } catch { body = {}; }
  }
  let status = 200; let rawSent = false;
  try {
    const r = routes.find((x) => x.method === req.method && x.re.test(url.pathname));
    if (!r) throw err(404, 'not_found', 'Ressource introuvable.');
    if (r.auth) {
      const t = (req.headers.authorization || '').replace(/^Bearer /, '');
      if (!tokens.has(t)) throw err(401, 'not_authenticated', 'Authentification requise.');
    }
    const params = url.pathname.match(r.re).groups || {};
    const out = await r.handler({ params, q: url.searchParams, body, visitor, channel: ['web', 'android', 'ios'].includes(req.headers['x-client-platform']) ? req.headers['x-client-platform'] : 'unknown', headers: req.headers, setStatus: (s) => (status = s), raw: (type, content) => { rawSent = true; res.writeHead(200, { 'Content-Type': type }).end(content); } });
    if (rawSent) return;
    if (status === 204) return res.writeHead(204).end();
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(out));
  } catch (e) {
    const s = e.status || 500;
    res.writeHead(s, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(e.payload || { error: { code: 'server_error', message: 'Erreur inattendue.', details: {} } }));
    if (!e.status) console.error(e);
  }
}).listen(PORT, '0.0.0.0', () => console.log(`API simulée (données de démonstration) : ${BASE}/api/v1`));
