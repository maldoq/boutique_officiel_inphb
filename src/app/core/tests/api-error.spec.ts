import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';
import { ApiError, toApiError } from '../api/api-error';

describe('toApiError', () => {
  it('reprend le format standard du serveur (C.5)', () => {
    const e = toApiError(
      new HttpErrorResponse({
        status: 409,
        error: {
          error: {
            code: 'insufficient_stock',
            message: 'Stock insuffisant.',
            details: { items: [{ variant_id: 12 }] },
          },
        },
      }),
    );
    expect(e).toBeInstanceOf(ApiError);
    expect(e.status).toBe(409);
    expect(e.code).toBe('insufficient_stock');
    expect(e.message).toBe('Stock insuffisant.');
  });

  it('traduit une coupure réseau en message compréhensible', () => {
    const e = toApiError(new HttpErrorResponse({ status: 0 }));
    expect(e.isNetwork).toBe(true);
    expect(e.code).toBe('network_error');
    expect(e.message).toContain('réseau');
  });

  it('fournit un message de repli quand le corps n’est pas conforme', () => {
    const e = toApiError(new HttpErrorResponse({ status: 503, error: '<html>' }));
    expect(e.message).toBe('Service momentanément indisponible.');
  });

  it('aplatit les erreurs de validation imbriquées par champ', () => {
    const e = new ApiError(400, 'validation_error', 'Invalide', {
      customer: { phone: ['Numéro invalide.'] },
      items: [{ quantity: ['Trop grand.'] }],
    });
    expect(e.fieldErrors()).toEqual({
      'customer.phone': ['Numéro invalide.'],
      'items[0].quantity': ['Trop grand.'],
    });
  });

  it('ne renvoie aucune erreur de champ hors validation', () => {
    expect(new ApiError(409, 'qr_conflict', 'x', { a: ['b'] }).fieldErrors()).toEqual({});
  });
});
