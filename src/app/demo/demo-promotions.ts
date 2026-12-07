/**
 * MODE DÉMONSTRATION — règles des codes promo et historique de consommation.
 *
 * Ces fonctions reproduisent ce que le serveur Django devra faire (règle R01 : le serveur
 * est seul juge des remises). Elles servent de spécification exécutable pour l'équipe API.
 */
import { DemoDb, DemoOrder, DemoPromo } from './demo-data';

export type PromoRejection =
  | 'promo_invalid'
  | 'promo_inactive'
  | 'promo_expired'
  | 'promo_usage_limit'
  | 'promo_login_required'
  | 'promo_not_eligible'
  | 'promo_already_used'
  | 'promo_min_subtotal';

export interface PromoEvaluation {
  code: string;
  status: 'applied' | 'rejected';
  discount_xof: number;
  label: string | null;
  reason: PromoRejection | null;
  message: string;
  promo: DemoPromo | null;
}

export const AUDIENCE_LABEL: Record<DemoPromo['audience'], string> = {
  all: 'Tout le monde',
  customers: 'Clients connectés',
  new_customers: 'Première commande d’un compte',
  loyal_customers: 'Clients fidèles',
};

const formatXof = (v: number) => `${new Intl.NumberFormat('fr-FR').format(v)} F CFA`;

const liveOrders = (db: DemoDb) => db.orders.filter((o) => o.status !== 'cancelled');
const ordersOfCustomer = (db: DemoDb, id: number) =>
  liveOrders(db).filter((o) => o.customer_id === id);
const digits = (phone: string) => phone.replace(/\D/g, '').slice(-10);

/** Remise brute d'un code sur un sous-total (arrondi à l'entier inférieur, jamais au-delà du sous-total). */
export function discountFor(p: DemoPromo, subtotal: number): number {
  let d = p.discount_type === 'percent' ? Math.floor((subtotal * p.value) / 100) : p.value;
  if (p.max_discount_xof) d = Math.min(d, p.max_discount_xof);
  return Math.max(0, Math.min(d, subtotal));
}

/** Nombre de commandes retirées (base du programme de fidélité). */
export function collectedCount(db: DemoDb, customerId: number): number {
  return db.orders.filter((o) => o.customer_id === customerId && o.status === 'collected').length;
}

/**
 * Évalue un code pour un panier. `phone` n'est connu qu'à la création de commande :
 * la limite par client d'un invité est alors vérifiée sur son numéro.
 */
export function evaluatePromo(
  db: DemoDb,
  rawCode: string,
  subtotal: number,
  ctx: { customerId?: number; phone?: string; at?: number },
): PromoEvaluation {
  const code = rawCode.trim().toUpperCase();
  const reject = (
    reason: PromoRejection,
    message: string,
    promo: DemoPromo | null = null,
  ): PromoEvaluation => ({
    code,
    status: 'rejected',
    discount_xof: 0,
    label: promo?.label ?? null,
    reason,
    message,
    promo,
  });
  const p = db.promos.find((x) => x.code === code);
  if (!p) return reject('promo_invalid', 'Ce code promo n’existe pas.');
  const t = ctx.at ?? Date.now();
  if (!p.is_active) return reject('promo_inactive', 'Ce code promo n’est plus actif.', p);
  if (
    (p.valid_from && t < Date.parse(p.valid_from)) ||
    (p.valid_until && t > Date.parse(p.valid_until))
  ) {
    return reject('promo_expired', 'Ce code promo n’est pas valable à cette date.', p);
  }
  if (p.usage_limit !== null && p.usage_count >= p.usage_limit) {
    return reject(
      'promo_usage_limit',
      'Ce code promo a atteint son nombre maximal d’utilisations.',
      p,
    );
  }

  // Codes réservés aux comptes : c'est ce qui distingue un client connecté d'un invité.
  if (p.audience !== 'all' && ctx.customerId === undefined) {
    return reject(
      'promo_login_required',
      'Ce code est réservé aux clients connectés à leur compte.',
      p,
    );
  }
  if (
    p.audience === 'new_customers' &&
    ctx.customerId !== undefined &&
    ordersOfCustomer(db, ctx.customerId).length > 0
  ) {
    return reject(
      'promo_not_eligible',
      'Ce code est réservé à la première commande d’un compte.',
      p,
    );
  }
  if (p.audience === 'loyal_customers' && ctx.customerId !== undefined) {
    const done = collectedCount(db, ctx.customerId);
    const need = p.loyalty_min_orders ?? 0;
    if (done < need) {
      const left = need - done;
      return reject(
        'promo_not_eligible',
        `Encore ${left} commande${left > 1 ? 's' : ''} retirée${left > 1 ? 's' : ''} pour débloquer ce code.`,
        p,
      );
    }
  }

  if (p.per_customer_limit !== null) {
    const used = liveOrders(db).filter(
      (o) =>
        o.promo_code === p.code &&
        ((ctx.customerId !== undefined && o.customer_id === ctx.customerId) ||
          (ctx.phone && digits(o.customer.phone) === digits(ctx.phone))),
    ).length;
    if (used >= p.per_customer_limit) {
      return reject(
        'promo_already_used',
        p.per_customer_limit === 1
          ? 'Vous avez déjà utilisé ce code.'
          : `Vous avez déjà utilisé ce code ${used} fois (maximum ${p.per_customer_limit}).`,
        p,
      );
    }
  }

  if (p.min_subtotal_xof && subtotal < p.min_subtotal_xof) {
    return reject(
      'promo_min_subtotal',
      `Ce code s’applique dès ${formatXof(p.min_subtotal_xof)} d’achats (il manque ${formatXof(p.min_subtotal_xof - subtotal)}).`,
      p,
    );
  }

  const d = discountFor(p, subtotal);
  return {
    code,
    status: 'applied',
    discount_xof: d,
    label: p.label,
    reason: null,
    message: `Remise de ${formatXof(d)} appliquée.`,
    promo: p,
  };
}

/** Forme publique d'une évaluation (jamais le détail interne du code). */
export function promoOut(e: PromoEvaluation) {
  return {
    code: e.code,
    status: e.status,
    label: e.label,
    discount_xof: e.discount_xof,
    reason: e.reason,
    message: e.message,
  };
}

/** Offres visibles dans l'espace client : disponibles, à débloquer ou déjà utilisées. */
export function offersFor(db: DemoDb, customerId: number) {
  const now = Date.now();
  return db.promos
    .filter(
      (p) =>
        p.is_active &&
        (!p.valid_until || Date.parse(p.valid_until) > now) &&
        (!p.valid_from || Date.parse(p.valid_from) <= now),
    )
    .map((p) => {
      const e = evaluatePromo(db, p.code, Number.MAX_SAFE_INTEGER, { customerId });
      const state =
        e.status === 'applied'
          ? 'available'
          : e.reason === 'promo_already_used'
            ? 'used'
            : e.reason === 'promo_not_eligible' && p.audience === 'loyal_customers'
              ? 'locked'
              : e.reason === 'promo_not_eligible'
                ? 'not_eligible'
                : 'unavailable';
      const done = collectedCount(db, customerId);
      return {
        code: p.code,
        label: p.label,
        discount_type: p.discount_type,
        value: p.value,
        min_subtotal_xof: p.min_subtotal_xof,
        max_discount_xof: p.max_discount_xof,
        valid_until: p.valid_until,
        audience: p.audience,
        exclusive: p.audience !== 'all',
        state,
        message: state === 'available' ? null : e.message,
        progress:
          p.audience === 'loyal_customers' && p.loyalty_min_orders
            ? { done: Math.min(done, p.loyalty_min_orders), required: p.loyalty_min_orders }
            : null,
      };
    })
    .filter((o) => o.state !== 'unavailable');
}

/** Historique de consommation agrégé (même forme pour le client et pour le personnel). */
export function purchaseHistory(db: DemoDb, customerId: number) {
  const all = db.orders.filter((o) => o.customer_id === customerId);
  const live = all.filter((o) => o.status !== 'cancelled');
  const collected = live.filter((o) => o.status === 'collected');
  const byDate = [...live].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const sum = (list: DemoOrder[], k: 'total_xof' | 'discount_xof') =>
    list.reduce((n, o) => n + o[k], 0);

  // 12 derniers mois, y compris les mois sans commande (zéro réel, pas de donnée inventée).
  const months: { month: string; orders: number; total_xof: number }[] = [];
  const d = new Date();
  for (let i = 11; i >= 0; i--) {
    const m = new Date(d.getFullYear(), d.getMonth() - i, 1);
    const key = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`;
    const inMonth = live.filter((o) => o.created_at.slice(0, 7) === key);
    months.push({ month: key, orders: inMonth.length, total_xof: sum(inMonth, 'total_xof') });
  }

  const productMap = new Map<
    number,
    {
      variant_id: number;
      product_id: number;
      quantity: number;
      total_xof: number;
      orders: Set<string>;
      last: string;
      name: string;
      variant_label: string;
    }
  >();
  const categoryMap = new Map<string, { quantity: number; total_xof: number }>();
  for (const o of live) {
    for (const i of o.items) {
      const cur = productMap.get(i.variant_id) ?? {
        variant_id: i.variant_id,
        product_id: i.product_id,
        quantity: 0,
        total_xof: 0,
        orders: new Set<string>(),
        last: o.created_at,
        name: i.product_name,
        variant_label: i.variant_label,
      };
      cur.quantity += i.quantity;
      cur.total_xof += i.line_total_xof;
      cur.orders.add(o.id);
      if (o.created_at > cur.last) cur.last = o.created_at;
      productMap.set(i.variant_id, cur);
      const prod = db.products.find((p) => p.id === i.product_id);
      const catName = db.categories.find((c) => c.id === prod?.category)?.name ?? 'Autre';
      const c = categoryMap.get(catName) ?? { quantity: 0, total_xof: 0 };
      c.quantity += i.quantity;
      c.total_xof += i.line_total_xof;
      categoryMap.set(catName, c);
    }
  }

  const loyal = db.promos
    .filter((p) => p.audience === 'loyal_customers' && p.is_active && p.loyalty_min_orders)
    .sort((a, b) => (a.loyalty_min_orders ?? 0) - (b.loyalty_min_orders ?? 0));
  const next = loyal.find((p) => collected.length < (p.loyalty_min_orders ?? 0)) ?? null;

  return {
    orders_count: live.length,
    collected_orders_count: collected.length,
    cancelled_orders_count: all.length - live.length,
    total_ordered_xof: sum(live, 'total_xof'),
    total_collected_xof: sum(collected, 'total_xof'),
    savings_xof: sum(live, 'discount_xof'),
    average_order_xof: live.length ? Math.round(sum(live, 'total_xof') / live.length) : null,
    first_order_at: byDate[0]?.created_at ?? null,
    last_order_at: byDate[byDate.length - 1]?.created_at ?? null,
    monthly: months,
    categories: [...categoryMap.entries()]
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.total_xof - a.total_xof),
    products: [...productMap.values()]
      .sort((a, b) => b.last.localeCompare(a.last))
      .map((v) => {
        const p = db.products.find((x) => x.id === v.product_id);
        const color = p?.variants.find((x) => x.id === v.variant_id)?.color.toLowerCase() ?? '';
        const main =
          (color && p?.images.find((i) => i.alt_text.toLowerCase().includes(color))) ||
          p?.images.find((i) => i.is_main) ||
          p?.images[0];
        return {
          product_id: v.product_id,
          product_slug: p?.slug ?? null,
          product_name: v.name,
          variant_id: v.variant_id,
          variant_label: v.variant_label,
          image_url: main?.thumbnail_url ?? null,
          quantity: v.quantity,
          total_xof: v.total_xof,
          orders_count: v.orders.size,
          last_purchased_at: v.last,
          still_available: !!p?.is_active && !p.is_coming_soon,
        };
      }),
    loyalty: {
      collected_orders: collected.length,
      next_reward: next
        ? {
            label: next.label,
            code: next.code,
            required: next.loyalty_min_orders!,
            remaining: next.loyalty_min_orders! - collected.length,
          }
        : null,
    },
    promo_codes_used: [...new Set(live.map((o) => o.promo_code).filter((c): c is string => !!c))],
  };
}
