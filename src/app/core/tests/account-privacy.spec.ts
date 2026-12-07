import { HttpClient } from '@angular/common/http';
import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { safeNext } from '../../public/account/auth-pages';
import { passwordRules } from '../../shared/ui/password-input';
import { CustomerAuthService } from '../customer/customer-auth';
import { PrivacyService } from '../services/privacy.service';
import { TrackingService } from '../services/public-api.service';
import { BASE, setup } from './test-helpers';

const CUSTOMER = {
  id: 7,
  email: 'awa@exemple.ci',
  first_name: 'Awa',
  last_name: 'Koné',
  phone: '+2250700000000',
  default_pickup_point: 1,
  marketing_consent: false,
  marketing_consent_at: null,
  notification_preferences: { email: true, sms: false, whatsapp: false },
};

describe('Confidentialité', () => {
  beforeEach(setup);

  it('n’envoie ni identifiant de visite ni événement quand la mesure est désactivée', () => {
    TestBed.inject(PrivacyService).setMeasurement(false);
    const http = TestBed.inject(HttpClient);
    const ctl = TestBed.inject(HttpTestingController);
    let recorded: boolean | undefined;
    TestBed.inject(TrackingService)
      .send({ event_type: 'product_view', product_id: 3 })
      .subscribe((r) => (recorded = r));
    ctl.expectNone(`${BASE}/tracking/events/`);
    expect(recorded).toBe(false);
    http.get(`${BASE}/products/`).subscribe();
    const req = ctl.expectOne(`${BASE}/products/`);
    expect(req.request.headers.has('X-Visitor-Id')).toBe(false);
    expect(req.request.headers.get('X-Client-Platform')).toBe('web');
    expect(localStorage.getItem('inphb.privacy.v1')).toContain('"measurement":false');
  });

  it('envoie l’identifiant quand la mesure est active (choix par défaut)', () => {
    TestBed.inject(HttpClient).get(`${BASE}/products/`).subscribe();
    expect(
      TestBed.inject(HttpTestingController)
        .expectOne(`${BASE}/products/`)
        .request.headers.has('X-Visitor-Id'),
    ).toBe(true);
  });
});

describe('Compte client', () => {
  let http: HttpClient;
  let ctl: HttpTestingController;
  let auth: CustomerAuthService;

  beforeEach(() => {
    setup();
    http = TestBed.inject(HttpClient);
    ctl = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(CustomerAuthService);
    auth.login('awa@exemple.ci', 'secret-123').subscribe();
    ctl
      .expectOne(`${BASE}/auth/login/`)
      .flush({ access: 'C1', refresh: 'CR1', access_expires_in: 1800, customer: CUSTOMER });
  });

  it('joint le jeton client à /me/ et à la création de commande seulement', () => {
    http.get(`${BASE}/me/orders/`).subscribe();
    http.post(`${BASE}/orders/`, {}).subscribe();
    http.get(`${BASE}/products/`).subscribe();
    http.get(`${BASE}/admin/orders/`).subscribe();
    expect(ctl.expectOne(`${BASE}/me/orders/`).request.headers.get('Authorization')).toBe(
      'Bearer C1',
    );
    expect(ctl.expectOne(`${BASE}/orders/`).request.headers.get('Authorization')).toBe('Bearer C1');
    expect(ctl.expectOne(`${BASE}/products/`).request.headers.has('Authorization')).toBe(false);
    // Aucun jeton admin n'existe ici : la requête admin ne doit porter aucun jeton, surtout pas celui du client.
    expect(ctl.expectOne(`${BASE}/admin/orders/`).request.headers.has('Authorization')).toBe(false);
  });

  it('renouvelle le jeton une fois sur 401 pour /me/ puis rejoue la requête', () => {
    let body: unknown;
    http.get(`${BASE}/me/`).subscribe((r) => (body = r));
    ctl.expectOne(`${BASE}/me/`).flush({}, { status: 401, statusText: 'Unauthorized' });
    const refresh = ctl.expectOne(`${BASE}/auth/refresh/`);
    expect(refresh.request.body).toEqual({ refresh: 'CR1' });
    refresh.flush({ access: 'C2', refresh: 'CR2' });
    const retry = ctl.expectOne(`${BASE}/me/`);
    expect(retry.request.headers.get('Authorization')).toBe('Bearer C2');
    retry.flush(CUSTOMER);
    expect(body).toEqual(CUSTOMER);
    expect(localStorage.getItem('inphb.customer.refresh')).toBe('CR2');
  });

  it('la déconnexion révoque le jeton et efface la session', () => {
    auth.logout().subscribe();
    const req = ctl.expectOne(`${BASE}/auth/logout/`);
    expect(req.request.body).toEqual({ refresh: 'CR1' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(auth.isAuthenticated()).toBe(false);
    expect(localStorage.getItem('inphb.customer.refresh')).toBeNull();
  });
});

describe('Redirection après connexion', () => {
  it('n’accepte qu’une page publique interne', () => {
    expect(safeNext('/commande')).toBe('/commande');
    expect(safeNext('https://autre.example/piege')).toBe('/compte');
    expect(safeNext('//autre.example')).toBe('/compte');
    expect(safeNext('/admin/orders')).toBe('/compte');
    expect(safeNext(undefined)).toBe('/compte');
  });
});

describe('Règles du mot de passe', () => {
  it('reprend les validateurs Django par défaut', () => {
    const ok = (v: string, email = '') => passwordRules(v, email).every((r) => r.ok);
    expect(ok('court')).toBe(false);
    expect(ok('12345678901')).toBe(false);
    expect(ok('awakone2026', 'awakone@exemple.ci')).toBe(false);
    expect(ok('vitrine-verte-42', 'awa@exemple.ci')).toBe(true);
  });
});

describe('Refus de la mesure', () => {
  beforeEach(setup);

  it('efface l’identifiant de visite déjà enregistré', () => {
    localStorage.setItem('inphb.visitor_id', 'c0a8f1e2-5b7d-4c11-9e0a-2f6d3b8a9c10');
    TestBed.inject(PrivacyService).setMeasurement(false);
    expect(localStorage.getItem('inphb.visitor_id')).toBeNull();
  });
});
