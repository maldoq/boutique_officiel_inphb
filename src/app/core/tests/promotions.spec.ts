import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDemoDb, DemoDb } from '../../demo/demo-data';
import { discountFor, evaluatePromo, offersFor, purchaseHistory } from '../../demo/demo-promotions';
import { CustomerAuthService } from '../customer/customer-auth';
import { CartStore } from '../services/cart.store';
import { BASE, product, setup, variant } from './test-helpers';

/** Règles des codes promo (spécification exécutable de la démo, à reproduire côté Django). */
describe('Règles des codes promo', () => {
  let db: DemoDb;
  const CLIENT = 501; // compte de démonstration : 2 commandes retirées, RENTREE2026 déjà utilisé

  beforeEach(() => {
    db = createDemoDb(Date.parse('2026-10-25T10:00:00Z'));
  });
  const at = Date.parse('2026-10-25T12:00:00Z');

  it('un code « tout le monde » fonctionne sans compte', () => {
    const r = evaluatePromo(db, 'rentree2026', 20000, { at });
    expect(r.status).toBe('applied');
    expect(r.discount_xof).toBe(2000);
  });

  it('un code réservé aux membres est refusé à un invité, avec le motif « connexion »', () => {
    const r = evaluatePromo(db, 'MEMBRE1000', 20000, { at });
    expect(r.status).toBe('rejected');
    expect(r.reason).toBe('promo_login_required');
  });

  it('le même code est accepté pour un client connecté', () => {
    expect(evaluatePromo(db, 'MEMBRE1000', 20000, { customerId: CLIENT, at }).discount_xof).toBe(
      1000,
    );
  });

  it('le code de bienvenue est réservé à la première commande d’un compte', () => {
    expect(evaluatePromo(db, 'BIENVENUE10', 20000, { customerId: CLIENT, at }).reason).toBe(
      'promo_not_eligible',
    );
    db.customers.push({ ...db.customers[0], id: 999, email: 'nouveau@client.ci' });
    expect(evaluatePromo(db, 'BIENVENUE10', 20000, { customerId: 999, at }).status).toBe('applied');
  });

  it('le code fidélité indique le nombre de commandes retirées manquantes', () => {
    const r = evaluatePromo(db, 'FIDELE15', 20000, { customerId: CLIENT, at });
    expect(r.reason).toBe('promo_not_eligible');
    expect(r.message).toContain('Encore 1 commande');
  });

  it('la limite par client s’applique au compte, et au téléphone pour un invité', () => {
    expect(evaluatePromo(db, 'RENTREE2026', 20000, { customerId: CLIENT, at }).reason).toBe(
      'promo_already_used',
    );
    const phone = db.customers[0].phone;
    expect(evaluatePromo(db, 'RENTREE2026', 20000, { phone, at }).reason).toBe(
      'promo_already_used',
    );
  });

  it('refuse un code expiré, inconnu ou sous le minimum d’achat', () => {
    expect(evaluatePromo(db, 'VACANCES', 20000, { at }).reason).toBe('promo_expired');
    expect(evaluatePromo(db, 'NIMPORTEQUOI', 20000, { at }).reason).toBe('promo_invalid');
    expect(evaluatePromo(db, 'RENTREE2026', 5000, { at }).reason).toBe('promo_min_subtotal');
  });

  it('plafonne la remise et ne dépasse jamais le sous-total', () => {
    const p = db.promos.find((x) => x.code === 'RENTREE2026')!;
    expect(discountFor(p, 100000)).toBe(3000);
    expect(
      discountFor({ ...p, discount_type: 'fixed', value: 5000, max_discount_xof: null }, 2000),
    ).toBe(2000);
  });

  it('l’historique distingue montant commandé, retiré et économies', () => {
    const h = purchaseHistory(db, CLIENT);
    expect(h.orders_count).toBe(3);
    expect(h.collected_orders_count).toBe(2);
    expect(h.savings_xof).toBeGreaterThan(0);
    expect(h.monthly).toHaveLength(12);
    expect(h.loyalty.next_reward?.remaining).toBe(1);
  });

  it('les avantages du client listent les codes membres et leur état', () => {
    // offersFor lit l'horloge : on la fige au jour du scénario (sinon RENTREE2026 expire après 45 jours).
    vi.useFakeTimers({ toFake: ['Date'], now: at });
    let states: Record<string, string>;
    try {
      states = Object.fromEntries(offersFor(db, CLIENT).map((o) => [o.code, o.state]));
    } finally {
      vi.useRealTimers();
    }
    expect(states).toMatchObject({
      MEMBRE1000: 'available',
      FIDELE15: 'locked',
      RENTREE2026: 'used',
    });
    expect(states['VACANCES']).toBeUndefined();
  });
});

describe('Panier et code promo', () => {
  let cart: CartStore;
  let ctl: HttpTestingController;
  beforeEach(() => {
    setup();
    cart = TestBed.inject(CartStore);
    ctl = TestBed.inject(HttpTestingController);
  });

  it('envoie le code à la validation et ne retient pour la commande qu’un code accepté', () => {
    cart.add(product(), variant(), 1);
    ctl.match(`${BASE}/cart/validate/`).forEach((r) =>
      r.flush({
        items: [],
        subtotal_xof: 0,
        discount_xof: 0,
        fees_xof: 0,
        total_xof: 0,
        currency: 'XOF',
        is_valid: true,
      }),
    );
    cart.applyPromo(' membre1000 ');
    const req = ctl.expectOne(`${BASE}/cart/validate/`);
    expect(req.request.body.promo_code).toBe('MEMBRE1000');
    req.flush({
      items: [],
      subtotal_xof: 12000,
      discount_xof: 0,
      fees_xof: 0,
      total_xof: 12000,
      currency: 'XOF',
      is_valid: true,
      promo: {
        code: 'MEMBRE1000',
        status: 'rejected',
        label: null,
        discount_xof: 0,
        reason: 'promo_login_required',
        message: 'Réservé',
      },
    });
    expect(cart.promoCode()).toBe('MEMBRE1000'); // conservé : il pourra servir après connexion
    expect(cart.appliedPromoCode()).toBeNull();
  });

  it('joint le jeton du client connecté à la validation du panier', () => {
    const auth = TestBed.inject(CustomerAuthService);
    auth.login('a@b.ci', 'x').subscribe();
    ctl.expectOne(`${BASE}/auth/login/`).flush({
      access: 'C1',
      refresh: 'R1',
      access_expires_in: 1800,
      customer: {
        id: 7,
        email: 'a@b.ci',
        first_name: 'A',
        last_name: 'B',
        phone: '+2250700000000',
        default_pickup_point: null,
        marketing_consent: false,
        marketing_consent_at: null,
        notification_preferences: { email: true, sms: false, whatsapp: false },
      },
    });
    cart.add(product(), variant(), 1);
    const req = ctl.match(`${BASE}/cart/validate/`).pop()!;
    expect(req.request.headers.get('Authorization')).toBe('Bearer C1');
  });
});
