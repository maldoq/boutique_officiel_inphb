import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { presetPeriod } from '../../admin/admin-shared';
import { appLink } from '../../public/qr-landing';
import { AttributionStore } from '../services/cart.store';
import { setup } from './test-helpers';

const scan = (source_qr_code: string, source_product_id: number | null) => ({
  source_qr_code,
  source_box_code: 'BOX-CENTRE-01',
  source_product_id,
  scanned_at: '2026-12-08T10:00:00Z',
});

describe('QR de box et QR d’article', () => {
  beforeEach(() => {
    sessionStorage.clear();
    setup();
  });

  it('attribue tout article à la box scannée, sauf un article scanné lui-même', () => {
    const store = TestBed.inject(AttributionStore);
    expect(store.codeFor(3)).toBeUndefined();
    store.remember(scan('QRBOX00001', null), 'Hall Centre');
    store.remember(scan('QRPOLO0001', 3), 'Hall Centre');
    expect(store.codeFor(3)).toBe('QRPOLO0001');
    expect(store.codeFor(4)).toBe('QRBOX00001');
    expect(store.codeFor(4, 'qrsource01')).toBe('QRSOURCE01');
    expect(store.provenanceFor(4)?.box_label).toBe('Hall Centre');
  });

  it('n’essaie l’application que dans un vrai navigateur Android, avec retour au site', () => {
    const page = 'https://boutique.exemple.ci/q/ABCDEFGH23';
    const chrome =
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
    const link = appLink('ABCDEFGH23', page, chrome);
    expect(link).toContain('intent://q/ABCDEFGH23#Intent;scheme=inphb;');
    expect(link).toContain(encodeURIComponent(`${page}?web=1`));
    const firefox = 'Mozilla/5.0 (Android 14; Mobile; rv:130.0) Gecko/130.0 Firefox/130.0';
    expect(appLink('ABCDEFGH23', page, firefox)).not.toBeNull();
    const webview = chrome.replace('Pixel 8)', 'Pixel 8; wv)');
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1';
    expect(appLink('ABCDEFGH23', page, webview)).toBeNull();
    expect(appLink('ABCDEFGH23', page, iphone)).toBeNull();
  });
});

describe('Périodes du tableau de bord', () => {
  const on = (iso: string) => new Date(`${iso}T09:00:00Z`);

  it('1 semaine, 1 mois et 1 année glissants, jour même inclus', () => {
    const today = on('2026-12-08');
    expect(presetPeriod('week', today)).toEqual({ date_from: '2026-12-02', date_to: '2026-12-08' });
    expect(presetPeriod('month', today)).toEqual({
      date_from: '2026-11-09',
      date_to: '2026-12-08',
    });
    expect(presetPeriod('year', today)).toEqual({ date_from: '2025-12-09', date_to: '2026-12-08' });
  });

  it('ne déborde pas en fin de mois', () => {
    expect(presetPeriod('month', on('2026-03-31')).date_from).toBe('2026-03-01');
    expect(presetPeriod('year', on('2028-02-29')).date_from).toBe('2027-03-01');
  });
});
