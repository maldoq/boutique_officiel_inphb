import { HttpErrorResponse } from '@angular/common/http';

/**
 * Erreur API normalisée. Le backend renvoie toujours
 * { "error": { "code", "message", "details" } } (spécification C.5).
 * Les erreurs réseau (status 0) et les réponses non conformes sont ramenées à ce format.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }

  get isNetwork(): boolean {
    return this.status === 0;
  }

  /** Erreurs de validation par champ : { champ: ["message", …] }. */
  fieldErrors(): Record<string, string[]> {
    if (this.code !== 'validation_error') return {};
    const out: Record<string, string[]> = {};
    flatten(this.details, '', out);
    return out;
  }
}

function flatten(value: unknown, prefix: string, out: Record<string, string[]>): void {
  if (Array.isArray(value)) {
    if (value.every((v) => typeof v === 'string')) {
      out[prefix || 'non_field_errors'] = value as string[];
    } else {
      value.forEach((v, i) => flatten(v, `${prefix}[${i}]`, out));
    }
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
  } else if (typeof value === 'string') {
    out[prefix || 'non_field_errors'] = [value];
  }
}

/** Messages de repli quand le serveur ne fournit pas de message exploitable. */
const FALLBACK: Record<number, string> = {
  0: 'Connexion au serveur impossible. Vérifiez votre réseau puis réessayez.',
  400: 'Certaines données sont invalides.',
  401: 'Votre session a expiré. Reconnectez-vous.',
  403: "Vous n'avez pas les droits nécessaires pour cette action.",
  404: 'Élément introuvable.',
  409: "L'opération n'est pas possible dans l'état actuel.",
  410: "Cet élément n'est plus disponible.",
  429: 'Trop de requêtes. Patientez quelques instants puis réessayez.',
  503: 'Service momentanément indisponible.',
};

export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (err instanceof HttpErrorResponse) {
    const body = err.error as {
      error?: { code?: string; message?: string; details?: Record<string, unknown> };
    } | null;
    const e = body && typeof body === 'object' ? body.error : undefined;
    const status = err.status;
    const message =
      e?.message ||
      FALLBACK[status] ||
      (status >= 500 ? 'Erreur du serveur. Réessayez plus tard.' : 'Une erreur est survenue.');
    const code = e?.code || (status === 0 ? 'network_error' : `http_${status}`);
    return new ApiError(status, code, message, e?.details ?? {});
  }
  return new ApiError(-1, 'client_error', 'Une erreur inattendue est survenue.');
}
