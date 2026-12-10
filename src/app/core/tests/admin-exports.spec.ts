import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { AdminApiService } from '../admin/admin-api.service';
import { ApiError } from '../api/api-error';
import { BASE, setup } from './test-helpers';

describe('AdminApiService.exportFile', () => {
  let api: AdminApiService;
  let ctl: HttpTestingController;

  beforeEach(() => {
    setup();
    api = TestBed.inject(AdminApiService);
    ctl = TestBed.inject(HttpTestingController);
  });

  it('télécharge le classeur Excel par défaut', async () => {
    const pending = firstValueFrom(
      api.exportFile('products', undefined, { date_from: '2026-12-01' }),
    );
    const req = ctl.expectOne((r) => r.url === `${BASE}/admin/exports/products.xlsx`);
    expect(req.request.responseType).toBe('blob');
    expect(req.request.params.get('date_from')).toBe('2026-12-01');
    req.flush(
      new Blob(['PK'], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
      {
        headers: {
          'Content-Disposition': 'attachment; filename="produits-20261201-20261210.xlsx"',
        },
      },
    );
    expect((await pending).filename).toBe('produits-20261201-20261210.xlsx');
  });

  it('télécharge le CSV en Blob avec les filtres et reprend le nom de fichier du serveur', async () => {
    const pending = firstValueFrom(
      api.exportFile('orders', 'csv', { status: 'pending', search: null }),
    );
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
    const pending = firstValueFrom(api.exportFile('stock-movements', 'csv'));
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
