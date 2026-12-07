/**
 * Paiement — CHOIX DU MOYEN ET APERÇU DU PARCOURS MOBILE MONEY (décision D05).
 *
 * Aucun opérateur n'est connecté : aucune requête vers Wave, Orange Money, MTN MoMo, Moov Money
 * ou Trésor Money n'est émise, aucune référence de transaction n'est fabriquée et aucun écran ne
 * présente une commande comme payée. Le moyen choisi est enregistré avec la commande (intention).
 * Le paiement réel passera par le serveur (POST /api/v1/payments/initiate/, Phase 2) puis par
 * l'opérateur : le parcours d'aperçu (page /commande/paiement) en reprend les étapes.
 */
import { PaymentStatus } from '../models/api.models';

export type PaymentProvider = 'wave' | 'orange_money' | 'mtn_momo' | 'moov_money' | 'tresor_money';
export type PaymentMethodId = PaymentProvider | 'on_pickup';

export interface PaymentMethodInfo {
  id: PaymentMethodId;
  label: string;
  kind: 'mobile_money' | 'on_pickup';
  /** Pastille de couleur (pas de logo de marque) : initiales sur fond aux couleurs de l'opérateur. */
  initials: string;
  bg: string;
  fg: string;
  /** Préfixes des numéros ivoiriens de l'opérateur (aide à la saisie, jamais bloquant). */
  prefixes: string[];
  /** Où le client valide la demande, une fois le paiement en ligne activé. */
  validation: string;
}

export const PAYMENT_METHODS: PaymentMethodInfo[] = [
  {
    id: 'wave',
    label: 'Wave',
    kind: 'mobile_money',
    initials: 'W',
    bg: '#1dc4ff',
    fg: '#0b2a3a',
    prefixes: [],
    validation: 'dans l’application Wave (notification de paiement)',
  },
  {
    id: 'orange_money',
    label: 'Orange Money',
    kind: 'mobile_money',
    initials: 'OM',
    bg: '#ff7900',
    fg: '#ffffff',
    prefixes: ['07'],
    validation: 'sur votre téléphone Orange, avec votre code secret Orange Money',
  },
  {
    id: 'mtn_momo',
    label: 'MTN Mobile Money',
    kind: 'mobile_money',
    initials: 'MTN',
    bg: '#ffcc00',
    fg: '#1a1a1a',
    prefixes: ['05'],
    validation: 'sur votre téléphone MTN, avec votre code secret MoMo',
  },
  {
    id: 'moov_money',
    label: 'Moov Money',
    kind: 'mobile_money',
    initials: 'MV',
    bg: '#0057a8',
    fg: '#ffffff',
    prefixes: ['01'],
    validation: 'sur votre téléphone Moov, avec votre code secret Moov Money',
  },
  {
    id: 'tresor_money',
    label: 'Trésor Money (TréMo)',
    kind: 'mobile_money',
    initials: 'TM',
    bg: '#0a7a3d',
    fg: '#ffffff',
    prefixes: [],
    validation: 'dans l’application Trésor Money',
  },
  {
    id: 'on_pickup',
    label: 'Payer au retrait',
    kind: 'on_pickup',
    initials: 'CFA',
    bg: '#eef2ef',
    fg: '#15221b',
    prefixes: [],
    validation: 'à la Boutique, au moment du retrait',
  },
];

/** Compatibilité : opérateurs Mobile Money seuls. */
export const PAYMENT_PROVIDERS = PAYMENT_METHODS.filter((m) => m.kind === 'mobile_money');

export function paymentMethod(id: string | null | undefined): PaymentMethodInfo | undefined {
  return PAYMENT_METHODS.find((m) => m.id === id);
}

/** Chiffres nationaux (10) d'un numéro ivoirien saisi librement ; null si autre format. */
export function nationalDigits(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 13 && digits.startsWith('225')) return digits.slice(3);
  return null;
}

/** Le numéro semble-t-il appartenir à un autre opérateur ? (simple avertissement) */
export function prefixMismatch(method: PaymentMethodInfo, raw: string): boolean {
  const national = nationalDigits(raw);
  if (!national || method.prefixes.length === 0) return false;
  return !method.prefixes.some((p) => national.startsWith(p));
}

export function formatNational(raw: string): string {
  const national = nationalDigits(raw);
  return national ? national.replace(/(\d{2})(?=\d)/g, '$1 ') : raw;
}

/** États d'une tentative (PaymentAttempt.status, spécification E.3). */
export type PaymentAttemptStatus =
  'created' | 'pending' | 'succeeded' | 'failed' | 'expired' | 'cancelled';

/** Forme attendue de la réponse future de /payments/initiate/ (Phase 2). */
export interface PaymentInitiation {
  attempt_id: string;
  provider: PaymentProvider;
  status: PaymentAttemptStatus;
  checkout_url: string | null;
  amount_xof: number;
}

/** Tonalité d'affichage du statut de paiement d'une commande — séparé du statut de commande (R03). */
export function paymentTone(
  status: PaymentStatus,
): 'badge-green' | 'badge-orange' | 'badge-red' | 'badge-grey' | 'badge-blue' {
  switch (status) {
    case 'paid':
      return 'badge-green';
    case 'pending':
      return 'badge-blue';
    case 'failed':
      return 'badge-red';
    case 'refunded':
      return 'badge-grey';
    default:
      return 'badge-orange';
  }
}
