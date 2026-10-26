import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { AttributionStore, CartStore } from '../services/cart.store';
import { BASE, product, setup, variant } from './test-helpers';

describe('CartStore', () => {
  let cart: CartStore;
  let http: HttpTestingController;

  beforeEach(() => {
    setup();
    cart = TestBed.inject(CartStore);
    http = TestBed.inject(HttpTestingController);
  });

  /** Ignore les appels de validation et de traçabilité déclenchés en arrière-plan. */
  const flushBackground = () => http.match(() => true).forEach((r) => !r.cancelled && r.flush({}));

  it('ne dépasse jamais la disponibilité connue', () => {
    const added = cart.add(product(), variant({ max_orderable_quantity: 3 }), 5);
    expect(added).toBe(3);
    expect(cart.add(product(), variant({ max_orderable_quantity: 3 }), 1)).toBe(0);
    expect(cart.count()).toBe(3);
    flushBackground();
  });

  it('refuse une quantité nulle ou négative', () => {
    expect(cart.add(product(), variant(), 0)).toBe(0);
    expect(cart.add(product(), variant(), -2)).toBe(0);
    expect(cart.isEmpty()).toBe(true);
  });

  it('fusionne la même variante et la même source, sépare deux sources QR', () => {
    cart.add(product(), variant({ max_orderable_quantity: 10 }), 1, 'QRCENTRE');
    cart.add(product(), variant({ max_orderable_quantity: 10 }), 1, 'QRCENTRE');
    cart.add(product(), variant({ max_orderable_quantity: 10 }), 1, 'QRESA');
    expect(cart.lines().length).toBe(2);
    expect(cart.lines().map((l) => [l.source_qr_code, l.quantity])).toEqual([
      ['QRCENTRE', 2],
      ['QRESA', 1],
    ]);
    flushBackground();
  });

  it('envoie add_to_cart avec le code QR source, jamais une box seule', () => {
    cart.add(product(), variant(), 1, 'QRCENTRE', 'BOX-CENTRE-01');
    const ev = http.expectOne(`${BASE}/tracking/events/`);
    expect(ev.request.body).toMatchObject({
      event_type: 'add_to_cart',
      product_id: 3,
      variant_id: 12,
      quantity: 1,
      source_qr_code: 'QRCENTRE',
    });
    expect(ev.request.body.box_code).toBeUndefined();
    ev.flush({ recorded: true });
    flushBackground();
  });

  it('valide auprès du serveur sans envoyer de total calculé côté client', () => {
    cart.add(product(), variant(), 2, 'QRCENTRE');
    http.match(`${BASE}/tracking/events/`).forEach((r) => r.flush({ recorded: true }));
    const v = http.expectOne(`${BASE}/cart/validate/`);
    expect(v.request.body).toEqual({
      items: [
        { variant_id: 12, quantity: 2, source_qr_code: 'QRCENTRE', expected_unit_price_xof: 12000 },
      ],
    });
    expect(JSON.stringify(v.request.body)).not.toContain('total');
    v.flush({
      items: [
        {
          variant_id: 12,
          product_name: 'Polo',
          variant_label: 'M / Vert',
          unit_price_xof: 12000,
          quantity: 2,
          line_total_xof: 24000,
          availability: 'in_stock',
          max_orderable_quantity: 3,
          issues: [],
        },
      ],
      subtotal_xof: 24000,
      discount_xof: 0,
      fees_xof: 0,
      total_xof: 24000,
      currency: 'XOF',
      is_valid: true,
    });
    expect(cart.validation()?.total_xof).toBe(24000);
  });

  it('ignore la réponse d’une validation devenue obsolète', () => {
    cart.add(product(), variant({ max_orderable_quantity: 10 }), 1);
    http.match(`${BASE}/tracking/events/`).forEach((r) => r.flush({ recorded: true }));
    const first = http.expectOne(`${BASE}/cart/validate/`);
    cart.setQuantity(cart.lines()[0].key, 4);
    expect(first.cancelled).toBe(true);
    http
      .expectOne(`${BASE}/cart/validate/`)
      .flush({
        items: [],
        subtotal_xof: 48000,
        discount_xof: 0,
        fees_xof: 0,
        total_xof: 48000,
        currency: 'XOF',
        is_valid: true,
      });
    expect(cart.validation()?.total_xof).toBe(48000);
  });

  it('conserve le panier dans le navigateur sans prix définitif', () => {
    cart.add(product(), variant(), 1);
    const stored = JSON.parse(localStorage.getItem('inphb.cart.v1')!);
    expect(stored[0]).toMatchObject({ variant_id: 12, quantity: 1 });
    expect(Object.keys(stored[0])).not.toContain('total_xof');
    flushBackground();
  });
});

describe('AttributionStore', () => {
  beforeEach(setup);

  it('privilégie l’attribution renvoyée par la résolution du QR', () => {
    const store = TestBed.inject(AttributionStore);
    store.remember(
      {
        source_qr_code: 'QRCENTRE',
        source_box_code: 'BOX-CENTRE-01',
        source_product_id: 3,
        scanned_at: '2026-10-24T10:00:00Z',
      },
      'Box Hall Centre',
    );
    expect(store.codeFor(3, 'AUTRE')).toBe('QRCENTRE');
    expect(store.provenanceFor(3)?.box_label).toBe('Box Hall Centre');
  });

  it('accepte ?src= seulement s’il a la forme d’un code, le serveur le revalide', () => {
    const store = TestBed.inject(AttributionStore);
    expect(store.codeFor(9, 'abc123')).toBe('ABC123');
    expect(store.codeFor(9, '<script>')).toBeUndefined();
    expect(store.codeFor(9, null)).toBeUndefined();
  });
});
