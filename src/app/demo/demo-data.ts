/**
 * DONNÉES DE DÉMONSTRATION — à utiliser tant que l’API Django n’est pas disponible.
 *
 * Tout ce fichier est fictif : produits, prix, stocks, boxes, QR, commandes et événements.
 * Il n’est utilisé que si `environment.demoData` vaut `true` (voir demo-api.interceptor.ts).
 * Les images des produits sont des illustrations de démonstration (public/demo/produits/).
 */

export interface DemoCategory {
  id: number;
  slug: string;
  name: string;
  description: string;
  parent: number | null;
  is_active: boolean;
  position: number;
}

export interface DemoVariant {
  id: number;
  sku: string;
  size: string;
  color: string;
  model: string;
  label: string;
  price_xof: number | null;
  stock_quantity: number;
  low_stock_threshold: number | null;
  is_active: boolean;
}

export interface DemoImage {
  id: number;
  url: string;
  thumbnail_url: string;
  alt_text: string;
  is_main: boolean;
}

export interface DemoProduct {
  id: number;
  slug: string;
  reference: string;
  name: string;
  category: number;
  short_description: string;
  description: string;
  price_xof: number;
  compare_at_price_xof: number | null;
  is_active: boolean;
  is_featured: boolean;
  is_coming_soon: boolean;
  created_at: string;
  images: DemoImage[];
  variants: DemoVariant[];
}

export interface DemoBox {
  id: number;
  code: string;
  label: string;
  site: string;
  location_details: string;
  is_active: boolean;
  notes: string;
}

export interface DemoQr {
  id: number;
  code: string;
  box: number;
  product: number;
  is_active: boolean;
  replaced_by: { id: number; code: string } | null;
  note: string;
  created_at: string;
}

export interface DemoOrderItem {
  product_id: number;
  variant_id: number;
  product_name: string;
  product_reference: string;
  variant_label: string;
  sku: string;
  unit_price_xof: number;
  quantity: number;
  line_total_xof: number;
  source_qr: string | null;
  source_box: string | null;
  source_box_id: number | null;
  source_qr_id: number | null;
}

export interface DemoOrder {
  id: string;
  /** Compte client lié (null = commande invitée). */
  customer_id: number | null;
  public_reference: string;
  pickup_code: string;
  status: 'pending' | 'preparing' | 'ready_for_pickup' | 'collected' | 'cancelled';
  payment_status: 'unpaid' | 'pending' | 'paid' | 'failed' | 'refunded';
  customer: { first_name: string; last_name: string; phone: string; email?: string };
  customer_note: string;
  /** Moyen de paiement choisi (intention ; vide pour l’historique fictif). */
  payment_method?: string;
  internal_note: string;
  cancellation_reason: string;
  channel: string;
  items: DemoOrderItem[];
  subtotal_xof: number;
  discount_xof: number;
  /** Code promo appliqué (null si aucun). */
  promo_code: string | null;
  total_xof: number;
  created_at: string;
  ready_at: string | null;
  collected_at: string | null;
  cancelled_at: string | null;
  idempotency_key: string | null;
  warnings: { code: string; source_qr_code?: string }[];
  history: {
    from_status: string | null;
    to_status: string;
    to_status_label: string;
    created_at: string;
    changed_by: string | null;
    note: string;
  }[];
}

export interface DemoEvent {
  id: number;
  event_type:
    | 'qr_scan'
    | 'product_view'
    | 'add_to_cart'
    | 'remove_from_cart'
    | 'checkout_started'
    | 'order_created';
  occurred_at: string;
  visitor_id: string;
  channel: string;
  qr: number | null;
  box: number | null;
  product: number | null;
  variant: number | null;
  order: string | null;
  quantity: number | null;
}

export interface DemoAdmin {
  email: string;
  password: string;
  user: typeof DEMO_ADMIN.user;
}

export interface DemoCustomer {
  id: number;
  email: string;
  password: string;
  first_name: string;
  last_name: string;
  phone: string;
  default_pickup_point: number | null;
  marketing_consent: boolean;
  marketing_consent_at: string | null;
  notification_preferences: { email: boolean; sms: boolean; whatsapp: boolean };
  date_joined: string;
}

/**
 * Code promo — modèle PromoCode de la spécification (Phase 2) ÉTENDU, à confirmer avec l'équipe API :
 * audience, per_customer_limit et loyalty_min_orders n'existent pas encore dans la spécification.
 */
export interface DemoPromo {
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
  /** all : tout le monde ; customers : clients connectés ; new_customers : 1re commande d'un compte ; loyal_customers : fidélité. */
  audience: 'all' | 'customers' | 'new_customers' | 'loyal_customers';
  /** Utilisations maximales par client (compte, ou téléphone pour un invité). */
  per_customer_limit: number | null;
  /** Fidélité : nombre de commandes retirées exigé. */
  loyalty_min_orders: number | null;
  created_at: string;
}

export interface DemoDb {
  version: number;
  nextId: number;
  admins: DemoAdmin[];
  promos: DemoPromo[];
  customers: DemoCustomer[];
  /** Jetons de réinitialisation de mot de passe client : token → id client. */
  resetTokens: Record<string, number>;
  categories: DemoCategory[];
  products: DemoProduct[];
  boxes: DemoBox[];
  qrs: DemoQr[];
  orders: DemoOrder[];
  events: DemoEvent[];
  qrHistory: Record<number, { action: string; actor_email: string; created_at: string }[]>;
  refreshTokens: string[];
}

export const DEMO_DB_VERSION = 4;

export const DEMO_ADMIN = {
  email: 'demo@exemple.ci',
  password: 'demo-password-123',
  user: {
    id: 1,
    email: 'demo@exemple.ci',
    first_name: 'Compte',
    last_name: 'Démo',
    roles: ['RESPONSABLE_BOUTIQUE'],
    must_change_password: false,
    capabilities: [
      'catalog.view',
      'catalog.manage',
      'stock.view',
      'stock.manage',
      'orders.view',
      'orders.manage',
      'pickup.manage',
      'boxes.view',
      'boxes.manage',
      'tracking.view',
      'analytics.view',
      'analytics.export',
      'promotions.manage',
      'payments.view',
      'audit.view',
      'settings.manage',
    ],
  },
};

/** Second compte : créé par un administrateur, il doit changer son mot de passe à la première connexion. */
export const DEMO_NEW_ADMIN = {
  email: 'nouveau@exemple.ci',
  password: 'temporaire-123',
  user: {
    id: 2,
    email: 'nouveau@exemple.ci',
    first_name: 'Nouvel',
    last_name: 'Agent',
    roles: ['GESTIONNAIRE_COMMANDES'],
    must_change_password: true,
    capabilities: ['orders.view', 'orders.manage', 'pickup.manage', 'catalog.view', 'stock.view'],
  },
};

/** Compte client de démonstration (comptes clients : Phase 2 du backend). */
export const DEMO_CUSTOMER = {
  email: 'client@exemple.ci',
  password: 'client-demo-123',
};

export const DEMO_PICKUP = {
  id: 1,
  code: 'BOUTIQUE-CENTRE',
  name: 'Boutique INP-HB Centre',
  address: 'Campus Centre, Yamoussoukro (adresse de démonstration)',
  opening_hours: 'Lun–Ven 8h–17h, sam 9h–13h',
  instructions: 'Présentez votre code de retrait au comptoir.',
};

const IMG = '/demo/produits/';
const DAY = 86_400_000;

/** Générateur pseudo-aléatoire déterministe : le même historique à chaque réinitialisation. */
function prng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function variantLabel(v: { size: string; color: string; model: string }): string {
  return [v.size, v.color, v.model].filter(Boolean).join(' / ') || 'Standard';
}

interface ProductSeed {
  id: number;
  slug: string;
  reference: string;
  name: string;
  category: number;
  price: number;
  compare?: number;
  featured?: boolean;
  comingSoon?: boolean;
  short: string;
  description: string;
  images: [file: string, alt: string][];
  /** [taille, couleur, stock] */
  variants: [string, string, number][];
}

const PRODUCTS: ProductSeed[] = [
  {
    id: 1,
    slug: 'polo-inp-hb-vert',
    reference: 'INP-TEX-001',
    name: 'Polo INP-HB vert',
    category: 1,
    price: 12000,
    compare: 15000,
    featured: true,
    short: 'Polo piqué vert institutionnel, col blanc, finitions orange.',
    description:
      'Le polo emblématique de l’INP-HB : coton piqué respirant, col et boutonnière contrastés, écusson brodé côté cœur.\n\nCoupe droite, adaptée aux cérémonies comme au quotidien sur le campus.',
    images: [['polo-vert.svg', 'Polo vert INP-HB à col blanc']],
    variants: [
      ['S', 'Vert', 6],
      ['M', 'Vert', 2],
      ['L', 'Vert', 9],
      ['XL', 'Vert', 0],
    ],
  },
  {
    id: 2,
    slug: 'polo-inp-hb-blanc',
    reference: 'INP-TEX-002',
    name: 'Polo INP-HB blanc',
    category: 1,
    price: 12000,
    featured: true,
    short: 'Polo blanc à col orange et liserés verts.',
    description:
      'Polo blanc aux couleurs de l’Institut : col orange, liserés verts aux manches et écusson brodé.\n\nCoton piqué, lavage en machine à 30 °C.',
    images: [['polo-blanc.svg', 'Polo blanc INP-HB à col orange']],
    variants: [
      ['S', 'Blanc', 5],
      ['M', 'Blanc', 11],
      ['L', 'Blanc', 7],
      ['XL', 'Blanc', 3],
    ],
  },
  {
    id: 3,
    slug: 'maillot-inp-hb-vert',
    reference: 'INP-TEX-003',
    name: 'Maillot de sport INP-HB',
    category: 1,
    price: 9000,
    short: 'Maillot vert en tissu technique pour les compétitions inter-écoles.',
    description:
      'Maillot léger à séchage rapide, floqué INP-HB sur la poitrine. Idéal pour les tournois et les journées sportives.',
    images: [['maillot-vert.svg', 'Maillot de sport vert INP-HB']],
    variants: [
      ['M', 'Vert', 14],
      ['L', 'Vert', 10],
      ['XL', 'Vert', 4],
    ],
  },
  {
    id: 4,
    slug: 'tee-shirt-inp-hb-blanc',
    reference: 'INP-TEX-004',
    name: 'Tee-shirt INP-HB blanc',
    category: 1,
    price: 7500,
    short: 'Tee-shirt blanc en coton, logo vert.',
    description:
      'Le basique du campus : coton doux, col rond bord-côte vert, impression INP-HB sur la poitrine.',
    images: [['tee-shirt-blanc.svg', 'Tee-shirt blanc INP-HB']],
    variants: [
      ['S', 'Blanc', 8],
      ['M', 'Blanc', 12],
      ['L', 'Blanc', 9],
    ],
  },
  {
    id: 5,
    slug: 'sweat-capuche-inp-hb',
    reference: 'INP-TEX-005',
    name: 'Sweat à capuche INP-HB',
    category: 1,
    price: 18000,
    featured: true,
    short: 'Sweat molletonné à capuche, disponible en orange et en vert.',
    description:
      'Molleton brossé chaud, poche kangourou, cordons blancs et grand marquage INP-HB.\n\nLe sweat des soirées fraîches de l’harmattan.',
    images: [
      ['sweat-orange.svg', 'Sweat à capuche orange INP-HB'],
      ['sweat-vert.svg', 'Sweat à capuche vert INP-HB'],
    ],
    variants: [
      ['M', 'Orange', 3],
      ['L', 'Orange', 1],
      ['M', 'Vert', 4],
      ['L', 'Vert', 2],
    ],
  },
  {
    id: 6,
    slug: 'veste-softshell-inp-hb',
    reference: 'INP-TEX-006',
    name: 'Veste softshell INP-HB',
    category: 1,
    price: 25000,
    comingSoon: true,
    short: 'Veste coupe-vent déperlante, arrivée prochaine en boutique.',
    description:
      'Veste softshell noire, doublure polaire, poches zippées. Commandable dès sa réception à la Boutique INP-HB Centre.',
    images: [['veste-softshell.svg', 'Veste softshell noire INP-HB']],
    variants: [
      ['M', 'Noir', 0],
      ['L', 'Noir', 0],
    ],
  },
  {
    id: 7,
    slug: 'casquette-inp-hb',
    reference: 'INP-ACC-001',
    name: 'Casquette INP-HB',
    category: 2,
    price: 5000,
    featured: true,
    short: 'Casquette brodée, visière contrastée, taille ajustable.',
    description:
      'Six panneaux en coton sergé, broderie INP-HB en relief, fermeture réglable à l’arrière.',
    images: [
      ['casquette-vert.svg', 'Casquette verte à visière orange'],
      ['casquette-orange.svg', 'Casquette orange à visière verte'],
    ],
    variants: [
      ['', 'Vert', 12],
      ['', 'Orange', 2],
    ],
  },
  {
    id: 8,
    slug: 'sac-cabas-inp-hb',
    reference: 'INP-ACC-002',
    name: 'Sac cabas INP-HB',
    category: 2,
    price: 4500,
    short: 'Grand sac en toile épaisse, anses renforcées.',
    description:
      'Le cabas pour les cours, le marché ou la bibliothèque : toile robuste, impression écusson et INP-HB.',
    images: [
      ['sac-vert.svg', 'Sac cabas vert INP-HB'],
      ['sac-orange.svg', 'Sac cabas orange INP-HB'],
    ],
    variants: [
      ['', 'Vert', 18],
      ['', 'Orange', 9],
    ],
  },
  {
    id: 9,
    slug: 'gourde-isotherme-inp-hb',
    reference: 'INP-ACC-003',
    name: 'Gourde isotherme 500 ml',
    category: 2,
    price: 9000,
    compare: 11000,
    short: 'Inox double paroi : 12 h au frais, 6 h au chaud.',
    description: 'Gourde en acier inoxydable, bouchon étanche, gravure INP-HB verticale. Sans BPA.',
    images: [
      ['gourde-vert.svg', 'Gourde verte INP-HB'],
      ['gourde-orange.svg', 'Gourde orange INP-HB'],
    ],
    variants: [
      ['', 'Vert', 6],
      ['', 'Orange', 5],
    ],
  },
  {
    id: 10,
    slug: 'mug-inp-hb',
    reference: 'INP-BUR-001',
    name: 'Mug INP-HB',
    category: 3,
    price: 4000,
    short: 'Mug céramique blanc 330 ml, anse orange.',
    description: 'Mug en céramique émaillée, passe au lave-vaisselle. Écusson vert INP-HB.',
    images: [['mug.svg', 'Mug blanc INP-HB à anse orange']],
    variants: [['', '', 24]],
  },
  {
    id: 11,
    slug: 'carnet-a5-inp-hb',
    reference: 'INP-BUR-002',
    name: 'Carnet A5 FORMER – INNOVER – PRODUIRE',
    category: 3,
    price: 3500,
    featured: true,
    short: 'Carnet ligné 160 pages, couverture rigide verte.',
    description:
      'Couverture rigide, dos orange, élastique de fermeture et devise de l’Institut sur la couverture.',
    images: [['carnet.svg', 'Carnet A5 vert INP-HB']],
    variants: [['', '', 40]],
  },
  {
    id: 12,
    slug: 'stylo-metal-inp-hb',
    reference: 'INP-BUR-003',
    name: 'Stylo métal gravé',
    category: 3,
    price: 2500,
    short: 'Stylo bille en métal, gravure orange.',
    description: 'Corps métal laqué noir, encre bleue, gravure INP-HB. Livré dans un étui.',
    images: [['stylo.svg', 'Stylo métal noir gravé INP-HB']],
    variants: [['', '', 0]],
  },
];

const CATEGORIES: DemoCategory[] = [
  {
    id: 1,
    slug: 'textile',
    name: 'Textile',
    description: 'Polos, tee-shirts, sweats et vestes aux couleurs de l’INP-HB.',
    parent: null,
    is_active: true,
    position: 1,
  },
  {
    id: 2,
    slug: 'accessoires',
    name: 'Accessoires',
    description: 'Casquettes, sacs et gourdes.',
    parent: null,
    is_active: true,
    position: 2,
  },
  {
    id: 3,
    slug: 'bureau-papeterie',
    name: 'Bureau & papeterie',
    description: 'Carnets, stylos et mugs.',
    parent: null,
    is_active: true,
    position: 3,
  },
];

const BOXES: DemoBox[] = [
  {
    id: 1,
    code: 'BOX-CENTRE-01',
    label: 'Box Hall Centre',
    site: 'Centre',
    location_details: 'Hall principal, face à l’accueil',
    is_active: true,
    notes: '',
  },
  {
    id: 2,
    code: 'BOX-ESA-01',
    label: 'Box ESA',
    site: 'ESA',
    location_details: 'Entrée de l’École Supérieure d’Agronomie',
    is_active: true,
    notes: '',
  },
  {
    id: 3,
    code: 'BOX-ESTP-01',
    label: 'Box ESTP',
    site: 'ESTP',
    location_details: 'Bibliothèque de l’ESTP',
    is_active: true,
    notes: '',
  },
  {
    id: 4,
    code: 'BOX-SUD-01',
    label: 'Box Résidence Sud',
    site: 'Sud',
    location_details: 'Foyer de la résidence Sud',
    is_active: false,
    notes: 'Vitrine en maintenance (démonstration).',
  },
];

/** [code, box, produit] — le polo vert est exposé dans deux boxes, avec deux QR distincts. */
const QRS: [string, number, number][] = [
  ['CENTREPOLO', 1, 1],
  ['CENTRESWEAT', 1, 5],
  ['CENTRECARN', 1, 11],
  ['ESAPOLO22', 2, 1],
  ['ESACASQ', 2, 7],
  ['ESAGOURDE', 2, 9],
  ['ESTPSAC', 3, 8],
  ['ESTPMUG', 3, 10],
  ['SUDTEE', 4, 4],
];

const FIRST = [
  'Awa',
  'Yao',
  'Aïcha',
  'Koffi',
  'Mariam',
  'Serge',
  'Fatou',
  'Ibrahim',
  'Grâce',
  'Moussa',
];
const LAST = [
  'Koné',
  'Kouassi',
  'Traoré',
  'Yapi',
  'Bamba',
  'N’Guessan',
  'Diabaté',
  'Coulibaly',
  'Aka',
  'Ouattara',
];
const STATUS_LABEL: Record<string, string> = {
  pending: 'En attente de validation',
  preparing: 'En préparation',
  ready_for_pickup: 'Prête au retrait',
  collected: 'Retirée',
  cancelled: 'Annulée',
};

export function code(rand: () => number, n: number): string {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: n }, () => a[Math.floor(rand() * a.length)]).join('');
}

function visitor(rand: () => number): string {
  const h = () => Math.floor(rand() * 16).toString(16);
  const s = (n: number) => Array.from({ length: n }, h).join('');
  return `${s(8)}-${s(4)}-4${s(3)}-${'89ab'[Math.floor(rand() * 4)]}${s(3)}-${s(12)}`;
}

/** Construit la base de démonstration initiale (catalogue + historique fictif de 14 jours). */
export function createDemoDb(now = Date.now()): DemoDb {
  const products: DemoProduct[] = PRODUCTS.map((p) => ({
    id: p.id,
    slug: p.slug,
    reference: p.reference,
    name: p.name,
    category: p.category,
    short_description: p.short,
    description: p.description,
    price_xof: p.price,
    compare_at_price_xof: p.compare ?? null,
    is_active: true,
    is_featured: !!p.featured,
    is_coming_soon: !!p.comingSoon,
    created_at: new Date(now - (40 - p.id * 3) * DAY).toISOString(),
    images: p.images.map(([file, alt], i) => ({
      id: p.id * 100 + i,
      url: IMG + file,
      thumbnail_url: IMG + file,
      alt_text: alt,
      is_main: i === 0,
    })),
    variants: p.variants.map(([size, color, stock], i) => {
      const ref = p.reference.replace('INP-', '');
      const v = { size, color, model: '' };
      return {
        id: p.id * 10 + i,
        sku: `${ref}-${size || 'U'}-${(color || 'STD').slice(0, 3).toUpperCase()}`,
        ...v,
        label: variantLabel(v),
        price_xof: null,
        stock_quantity: stock,
        low_stock_threshold: null,
        is_active: true,
      };
    }),
  }));

  const qrs: DemoQr[] = QRS.map(([c, box, product], i) => ({
    id: i + 1,
    code: c,
    box,
    product,
    is_active: box !== 4,
    replaced_by: null,
    note: '',
    created_at: new Date(now - 30 * DAY).toISOString(),
  }));

  const db: DemoDb = {
    version: DEMO_DB_VERSION,
    nextId: 1000,
    admins: [
      {
        email: DEMO_ADMIN.email,
        password: DEMO_ADMIN.password,
        user: structuredClone(DEMO_ADMIN.user),
      },
      {
        email: DEMO_NEW_ADMIN.email,
        password: DEMO_NEW_ADMIN.password,
        user: structuredClone(DEMO_NEW_ADMIN.user),
      },
    ],
    customers: [
      {
        id: 501,
        email: DEMO_CUSTOMER.email,
        password: DEMO_CUSTOMER.password,
        first_name: 'Aïcha',
        last_name: 'Traoré',
        phone: '+2250707070707',
        default_pickup_point: 1,
        marketing_consent: false,
        marketing_consent_at: null,
        notification_preferences: { email: true, sms: false, whatsapp: false },
        date_joined: new Date(now - 20 * DAY).toISOString(),
      },
    ],
    resetTokens: {},
    promos: createDemoPromos(now),
    categories: structuredClone(CATEGORIES),
    products,
    boxes: structuredClone(BOXES),
    qrs,
    orders: [],
    events: [],
    qrHistory: Object.fromEntries(
      qrs.map((q) => [
        q.id,
        [{ action: 'qr.create', actor_email: DEMO_ADMIN.email, created_at: q.created_at }],
      ]),
    ),
    refreshTokens: [],
  };

  simulateHistory(db, now);
  // Trois commandes de l'historique fictif appartiennent au compte client de démonstration.
  const client = db.customers[0];
  // Deux commandes retirées (pour la fidélité) et la plus récente en cours.
  const collected = db.orders.filter((o) => o.status === 'collected').slice(-2);
  const active = db.orders
    .filter((o) => o.status !== 'cancelled' && o.status !== 'collected')
    .slice(-1);
  [...collected, ...active].forEach((o) => {
    o.customer_id = client.id;
    o.customer = {
      first_name: client.first_name,
      last_name: client.last_name,
      phone: client.phone,
      email: client.email,
    };
  });
  // Une commande passée avec le code de rentrée : économies visibles dans l'historique.
  const withPromo = collected[collected.length - 1];
  if (withPromo) {
    const discount = Math.min(3000, Math.floor(withPromo.subtotal_xof * 0.1));
    withPromo.promo_code = 'RENTREE2026';
    withPromo.discount_xof = discount;
    withPromo.total_xof = withPromo.subtotal_xof - discount;
    db.promos.find((p) => p.code === 'RENTREE2026')!.usage_count += 1;
  }
  return db;
}

/**
 * Historique fictif cohérent : chaque commande attribuée découle d’un scan, d’une consultation
 * et d’un ajout au panier du même visiteur. Aucune commande n’est payée (paiement non activé).
 */
function simulateHistory(db: DemoDb, now: number): void {
  const rand = prng(20261025);
  const activeQrs = db.qrs.filter((q) => q.is_active);
  let eventId = 1;
  const push = (e: Omit<DemoEvent, 'id'>) => db.events.push({ id: eventId++, ...e });

  for (let day = 13; day >= 0; day--) {
    const scans = 2 + Math.floor(rand() * 5);
    for (let s = 0; s < scans; s++) {
      const qr = activeQrs[Math.floor(rand() * activeQrs.length)];
      const product = db.products.find((p) => p.id === qr.product)!;
      const t0 = now - day * DAY - Math.floor(rand() * 9 * 3_600_000) - 3_600_000;
      const vis = visitor(rand);
      const channel = rand() < 0.55 ? 'android' : rand() < 0.7 ? 'web' : 'ios';
      const at = (min: number) => new Date(t0 + min * 60_000).toISOString();
      const base = {
        visitor_id: vis,
        channel,
        qr: qr.id,
        box: qr.box,
        product: product.id,
        order: null,
      };
      push({ ...base, event_type: 'qr_scan', occurred_at: at(0), variant: null, quantity: null });
      if (rand() < 0.15) continue;
      push({
        ...base,
        event_type: 'product_view',
        occurred_at: at(0.2),
        variant: null,
        quantity: null,
      });
      if (rand() < 0.55) continue;
      const variant = product.variants.find((v) => v.stock_quantity > 0) ?? product.variants[0];
      const qty = rand() < 0.8 ? 1 : 2;
      push({
        ...base,
        event_type: 'add_to_cart',
        occurred_at: at(1.5),
        variant: variant.id,
        quantity: qty,
      });
      if (rand() < 0.45 || product.is_coming_soon) continue;
      push({
        ...base,
        event_type: 'checkout_started',
        occurred_at: at(3),
        variant: null,
        quantity: null,
      });

      const price = variant.price_xof ?? product.price_xof;
      const status =
        day > 6
          ? rand() < 0.85
            ? 'collected'
            : 'cancelled'
          : day > 2
            ? 'ready_for_pickup'
            : rand() < 0.5
              ? 'preparing'
              : 'pending';
      const box = db.boxes.find((b) => b.id === qr.box)!;
      const created = at(4);
      const id = `demo-${eventId}-${code(rand, 6)}`;
      const flow = ['pending', 'preparing', 'ready_for_pickup', 'collected'];
      const reached =
        status === 'cancelled' ? ['pending', 'cancelled'] : flow.slice(0, flow.indexOf(status) + 1);
      const order: DemoOrder = {
        id,
        customer_id: null,
        public_reference: `CMD-${code(rand, 8)}`,
        pickup_code: code(rand, 6),
        status: status as DemoOrder['status'],
        payment_status: 'unpaid',
        customer: {
          first_name: FIRST[Math.floor(rand() * FIRST.length)],
          last_name: LAST[Math.floor(rand() * LAST.length)],
          phone: `+22507${String(Math.floor(rand() * 1e8)).padStart(8, '0')}`,
        },
        customer_note: '',
        internal_note: '',
        cancellation_reason: status === 'cancelled' ? 'Client injoignable (démonstration)' : '',
        channel,
        items: [
          {
            product_id: product.id,
            variant_id: variant.id,
            product_name: product.name,
            product_reference: product.reference,
            variant_label: variant.label,
            sku: variant.sku,
            unit_price_xof: price,
            quantity: qty,
            line_total_xof: price * qty,
            source_qr: qr.code,
            source_box: box.code,
            source_box_id: box.id,
            source_qr_id: qr.id,
          },
        ],
        subtotal_xof: price * qty,
        discount_xof: 0,
        promo_code: null,
        total_xof: price * qty,
        created_at: created,
        ready_at: reached.includes('ready_for_pickup') ? at(240) : null,
        collected_at: status === 'collected' ? at(1500) : null,
        cancelled_at: status === 'cancelled' ? at(2000) : null,
        idempotency_key: null,
        warnings: [],
        history: reached.map((to, i) => ({
          from_status: i === 0 ? null : reached[i - 1],
          to_status: to,
          to_status_label: STATUS_LABEL[to],
          created_at: at(i === 0 ? 4 : 60 * i * 6),
          changed_by: i === 0 ? null : DEMO_ADMIN.email,
          note: '',
        })),
      };
      db.orders.push(order);
      push({
        ...base,
        event_type: 'order_created',
        occurred_at: created,
        variant: null,
        quantity: null,
        order: id,
      });
    }
  }
}

/** Codes promo de démonstration : un pour tous, les autres réservés aux clients avec compte. */
function createDemoPromos(now: number): DemoPromo[] {
  const iso = (days: number) => new Date(now + days * DAY).toISOString();
  const base = { usage_count: 0, is_active: true, created_at: iso(-30), valid_from: iso(-30) };
  return [
    {
      ...base,
      id: 1,
      code: 'RENTREE2026',
      label: 'Rentrée : -10 % dès 10 000 F CFA',
      discount_type: 'percent',
      value: 10,
      min_subtotal_xof: 10000,
      max_discount_xof: 3000,
      valid_until: iso(45),
      usage_limit: 200,
      audience: 'all',
      per_customer_limit: 1,
      loyalty_min_orders: null,
    },
    {
      ...base,
      id: 2,
      code: 'BIENVENUE10',
      label: 'Bienvenue : -10 % sur votre première commande',
      discount_type: 'percent',
      value: 10,
      min_subtotal_xof: null,
      max_discount_xof: 5000,
      valid_until: null,
      usage_limit: null,
      audience: 'new_customers',
      per_customer_limit: 1,
      loyalty_min_orders: null,
    },
    {
      ...base,
      id: 3,
      code: 'MEMBRE1000',
      label: 'Membre : 1 000 F CFA offerts dès 5 000 F CFA',
      discount_type: 'fixed',
      value: 1000,
      min_subtotal_xof: 5000,
      max_discount_xof: null,
      valid_until: iso(90),
      usage_limit: null,
      audience: 'customers',
      per_customer_limit: 2,
      loyalty_min_orders: null,
    },
    {
      ...base,
      id: 4,
      code: 'FIDELE15',
      label: 'Fidélité : -15 % après 3 commandes retirées',
      discount_type: 'percent',
      value: 15,
      min_subtotal_xof: null,
      max_discount_xof: 6000,
      valid_until: null,
      usage_limit: null,
      audience: 'loyal_customers',
      per_customer_limit: 1,
      loyalty_min_orders: 3,
    },
    {
      ...base,
      id: 5,
      code: 'VACANCES',
      label: 'Vacances (terminé)',
      discount_type: 'percent',
      value: 20,
      min_subtotal_xof: null,
      max_discount_xof: null,
      valid_from: iso(-120),
      valid_until: iso(-60),
      usage_limit: null,
      audience: 'all',
      per_customer_limit: null,
      loyalty_min_orders: null,
    },
  ];
}
