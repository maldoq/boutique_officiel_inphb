import { HttpClient } from '@angular/common/http';
import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { AdminAuthService } from '../admin/admin-auth';
import { VisitorIdService } from '../services/visitor-id.service';
import { BASE, setup } from './test-helpers';

describe('clientHeadersInterceptor', () => {
  beforeEach(setup);

  it('ajoute X-Visitor-Id et X-Client-Platform aux appels de notre API uniquement', () => {
    const http = TestBed.inject(HttpClient);
    const ctl = TestBed.inject(HttpTestingController);
    http.get(`${BASE}/products/`).subscribe();
    http.get('https://autre-domaine.example/x').subscribe();
    const own = ctl.expectOne(`${BASE}/products/`);
    expect(own.request.headers.get('X-Client-Platform')).toBe('web');
    expect(own.request.headers.get('X-Visitor-Id')).toMatch(/^[0-9a-f-]{36}$/);
    const other = ctl.expectOne('https://autre-domaine.example/x');
    expect(other.request.headers.has('X-Visitor-Id')).toBe(false);
  });

  it('adopte l’identifiant de visite renvoyé par le serveur', () => {
    const http = TestBed.inject(HttpClient);
    const ctl = TestBed.inject(HttpTestingController);
    const server = 'c0a8f1e2-5b7d-4c11-9e0a-2f6d3b8a9c10';
    http.get(`${BASE}/health/`).subscribe();
    ctl.expectOne(`${BASE}/health/`).flush({}, { headers: { 'X-Visitor-Id': server } });
    expect(TestBed.inject(VisitorIdService).id).toBe(server);
  });
});

describe('adminAuthInterceptor', () => {
  let http: HttpClient;
  let ctl: HttpTestingController;
  let auth: AdminAuthService;

  beforeEach(() => {
    setup();
    http = TestBed.inject(HttpClient);
    ctl = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AdminAuthService);
  });

  function login(): void {
    auth.login('demo@exemple.ci', 'x').subscribe();
    const req = ctl.expectOne(`${BASE}/admin/auth/login/`);
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({
      access: 'A1',
      refresh: 'R1',
      access_expires_in: 1800,
      user: {
        id: 1,
        email: 'demo@exemple.ci',
        first_name: 'D',
        last_name: 'M',
        roles: [],
        capabilities: ['orders.view'],
        must_change_password: false,
      },
    });
  }

  it('changement de mot de passe : envoie les champs attendus et garde la nouvelle session', () => {
    login();
    auth.changePassword('Provisoire-2026', 'Mon-Mot-2026!').subscribe();
    const req = ctl.expectOne(`${BASE}/admin/auth/change-password/`);
    expect(req.request.body).toEqual({
      current_password: 'Provisoire-2026',
      new_password: 'Mon-Mot-2026!',
    });
    req.flush({
      access: 'A2',
      refresh: 'R2',
      user: { ...auth.user()!, must_change_password: false },
    });
    expect(auth.accessToken).toBe('A2');
    expect(auth.mustChangePassword()).toBe(false);
    auth.refresh().subscribe();
    expect(ctl.expectOne(`${BASE}/admin/auth/refresh/`).request.body).toEqual({ refresh: 'R2' });
  });

  it('ajoute le jeton Bearer aux routes admin et jamais aux routes publiques', () => {
    login();
    http.get(`${BASE}/admin/orders/`).subscribe();
    http.get(`${BASE}/products/`).subscribe();
    expect(ctl.expectOne(`${BASE}/admin/orders/`).request.headers.get('Authorization')).toBe(
      'Bearer A1',
    );
    expect(ctl.expectOne(`${BASE}/products/`).request.headers.has('Authorization')).toBe(false);
  });

  it('renouvelle le jeton une seule fois sur 401 puis rejoue la requête', () => {
    login();
    let result: unknown;
    http.get(`${BASE}/admin/orders/`).subscribe((r) => (result = r));
    ctl
      .expectOne(`${BASE}/admin/orders/`)
      .flush({ error: { code: 'not_authenticated' } }, { status: 401, statusText: 'Unauthorized' });
    const refresh = ctl.expectOne(`${BASE}/admin/auth/refresh/`);
    expect(refresh.request.body).toEqual({ refresh: 'R1' });
    refresh.flush({ access: 'A2', refresh: 'R2' });
    const retry = ctl.expectOne(`${BASE}/admin/orders/`);
    expect(retry.request.headers.get('Authorization')).toBe('Bearer A2');
    retry.flush({ ok: true });
    expect(result).toEqual({ ok: true });
    expect(sessionStorage.getItem('inphb.admin.refresh')).toBe('R2');
  });

  it('ferme la session si le renouvellement échoue', () => {
    login();
    let failed = false;
    http.get(`${BASE}/admin/orders/`).subscribe({ error: () => (failed = true) });
    ctl.expectOne(`${BASE}/admin/orders/`).flush({}, { status: 401, statusText: 'Unauthorized' });
    ctl
      .expectOne(`${BASE}/admin/auth/refresh/`)
      .flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(failed).toBe(true);
    expect(auth.isAuthenticated()).toBe(false);
    expect(sessionStorage.getItem('inphb.admin.refresh')).toBeNull();
  });

  it('ne tente aucun renouvellement sur 403 : le refus est affiché', () => {
    login();
    let status = 0;
    http.get(`${BASE}/admin/users/`).subscribe({ error: (e) => (status = e.status) });
    ctl.expectOne(`${BASE}/admin/users/`).flush({}, { status: 403, statusText: 'Forbidden' });
    ctl.expectNone(`${BASE}/admin/auth/refresh/`);
    expect(status).toBe(403);
    expect(auth.isAuthenticated()).toBe(true);
  });
});
