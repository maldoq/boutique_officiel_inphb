/**
 * Socle Mobile Money — PRÉPARATION UNIQUEMENT (décision D05).
 *
 * Aucun opérateur n'est connecté : aucune requête vers Wave, Orange Money,
 * MTN MoMo ou Trésor Money n'est émise par le frontend, aucune référence de
 * transaction n'est fabriquée et aucun écran ne présente une commande comme payée.
 * Le paiement réel passera par le serveur (POST /api/v1/payments/initiate/,
 * aujourd'hui 503 payment_not_configured) puis par la page de l'opérateur.
 */
import { PaymentStatus } from '../models/api.models';

export type PaymentProvider = 'wave' | 'orange_money' | 'mtn_momo' | 'tresor_money';

export const PAYMENT_PROVIDERS: { id: PaymentProvider; label: string }[] = [
  { id: 'wave', label: 'Wave' },
  { id: 'orange_money', label: 'Orange Money' },
  { id: 'mtn_momo', label: 'MTN Mobile Money' },
  { id: 'tresor_money', label: 'Trésor Money' },
];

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
