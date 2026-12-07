import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { AdminApiService } from '../admin/admin-api.service';
import { ApiError } from '../api/api-error';
import { BASE, setup } from './test-helpers';

describe('AdminApiService.exportCsv', () => {
  let api: AdminApiService;
  let ctl: HttpTestingController;

  beforeEach(() => {
    setup();
    api = TestBed.inject(AdminApiService);
    ctl = TestBed.inject(HttpTestingController);
  });

  it('télécharge le CSV en Blob avec les filtres et reprend le nom de fichier du serveur', async () => {
    const pending = firstValueFrom(api.exportCsv('orders', { status: 'pending', search: null }));
    const req = ctl.expectOne((r) => r.url === `${BASE}/admin/exports/orders.csv`);
    expect(req.request.responseType).toBe('blob');
    expect(req.request.params.get('status')).toBe('pending');
    expect(req.request.params.has('search')).toBe(false);
    req.flush(new Blob(['﻿Référence;Total\r\n'], { type: 'text/csv' }), {
      headers: { 'Content-Disposition': 'attachment; filename="commandes-20261117-1200.csv"' },
    });
    const file = await pending;
    expect(file.filename).toBe('commandes-20261117-1200.csv');
    expect(file.blob.size).toBeGreaterThan(0);
  });

  it('relit le message d’erreur JSON arrivé en Blob', async () => {
    const pending = firstValueFrom(api.exportCsv('stock-movements'));
    const body = {
      error: { code: 'permission_denied', message: 'Droits insuffisants.', details: {} },
    };
    ctl
      .expectOne(`${BASE}/admin/exports/stock-movements.csv`)
      .flush(new Blob([JSON.stringify(body)], { type: 'application/json' }), {
        status: 403,
        statusText: 'Forbidden',
      });
    const error = await pending.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe('permission_denied');
    expect((error as ApiError).message).toBe('Droits insuffisants.');
  });
});
