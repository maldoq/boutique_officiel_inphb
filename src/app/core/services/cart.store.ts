import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Subject, switchMap, catchError, of, map } from 'rxjs';
import { ApiError, toApiError } from '../api/api-error';
import { CartValidation, ProductDetail, ProductVariant, QrAttribution } from '../models/api.models';
import { readJson, readString, removeKey, writeJson, writeString } from '../util/storage';
import { CustomerAuthService } from '../customer/customer-auth';
import { OrderService, TrackingService } from './public-api.service';

const ATTRIBUTION_KEY = 'inphb.qr_attribution.v1';
const CART_KEY = 'inphb.cart.v1';
const PROMO_KEY = 'inphb.cart.promo.v1';
/** Limite par défaut si /app/config/ n'a pas encore répondu (MAX_QTY_PER_LINE côté serveur). */
const DEFAULT_MAX_QTY = 10;

export type StoredAttribution = QrAttribution & { box_label?: string };

/**
 * Source QR par produit, conservée pendant la visite (sessionStorage).
 * Règle du contrat (G.4) : associer l'attribution à chaque ligne ajoutée au panier
 * pour CE produit, et n'envoyer que source_qr_code (jamais un box_code seul).
 */
@Injectable({ providedIn: 'root' })
export class AttributionStore {
  private map = signal<Record<number, StoredAttribution>>(
    readJson(ATTRIBUTION_KEY, 'session') ?? {},
  );

  remember(a: QrAttribution, boxLabel?: string): void {
    this.map.update((m) => ({ ...m, [a.source_product_id]: { ...a, box_label: boxLabel } }));
    writeJson(ATTRIBUTION_KEY, this.map(), 'session');
  }

  /**
   * Code QR à associer au produit. Le paramètre ?src= de l'URL est pris en compte
   * quand aucune résolution n'a été mémorisée : le serveur le revalide (R06) et
   * l'ignore s'il ne correspond pas au produit.
   */
  codeFor(productId: number, srcParam?: string | null): string | undefined {
    const stored = this.map()[productId];
    if (stored) return stored.source_qr_code;
    const src = srcParam?.trim().toUpperCase();
    return src && /^[A-Z0-9]{4,32}$/.test(src) ? src : undefined;
  }

  /** Provenance affichable (box scannée) pour la fiche produit. */
  provenanceFor(productId: number): StoredAttribution | undefined {
    return this.map()[productId];
  }
}

/** Ligne de panier stockée localement : uniquement des identifiants et des libellés d'affichage. */
export interface CartLine {
  key: string;
  variant_id: number;
  product_id: number;
  product_slug: string;
  product_name: string;
  variant_label: string;
  image_url: string | null;
  /** Prix vu sur la fiche — indicatif, jamais utilisé comme total définitif. */
  seen_unit_price_xof: number;
  quantity: number;
  source_qr_code?: string;
  source_box_code?: string;
}

export const lineKey = (variantId: number, qr?: string) => `${variantId}|${qr ?? ''}`;

@Injectable({ providedIn: 'root' })
export class CartStore {
  private orders = inject(OrderService);
  private tracking = inject(TrackingService);

  readonly lines = signal<CartLine[]>(readJson<CartLine[]>(CART_KEY) ?? []);
  readonly validation = signal<CartValidation | null>(null);
  readonly validating = signal(false);
  readonly validationError = signal<ApiError | null>(null);
  readonly maxQtyPerLine = signal(DEFAULT_MAX_QTY);

  /** Code promo saisi (conservé même s'il est refusé : il peut devenir valable après connexion). */
  readonly promoCode = signal<string | null>(readString(PROMO_KEY));
  /** Verdict du serveur sur ce code, à jour de la dernière validation. */
  readonly promo = computed(() => this.validation()?.promo ?? null);
  /** Code à transmettre à la commande : seulement s'il est accepté par le serveur. */
  readonly appliedPromoCode = computed(() =>
    this.promo()?.status === 'applied' ? this.promo()!.code : null,
  );
  private customer = inject(CustomerAuthService);

  readonly count = computed(() => this.lines().reduce((n, l) => n + l.quantity, 0));
  readonly isEmpty = computed(() => this.lines().length === 0);

  /** Résultat serveur aligné sur chaque ligne (null si non validé ou désynchronisé). */
  readonly validatedLines = computed(() => {
    const v = this.validation();
    const lines = this.lines();
    if (!v || v.items.length !== lines.length) return null;
    return lines.map((l, i) => ({
      line: l,
      server: v.items[i].variant_id === l.variant_id ? v.items[i] : null,
    }));
  });

  private validate$ = new Subject<void>();

  constructor() {
    // switchMap : une nouvelle validation annule la précédente, ce qui évite
    // d'afficher le résultat d'un état de panier déjà modifié.
    this.validate$
      .pipe(
        switchMap(() => {
          const lines = this.lines();
          if (!lines.length) return of({ ok: true as const, v: null });
          this.validating.set(true);
          // Attendre la restauration éventuelle de la session client (rechargement de page) :
          // sinon un code réservé aux comptes serait d'abord jugé pour un invité.
          return this.customer.restore().pipe(
            switchMap(() =>
              this.orders.validateCart(
                lines.map((l) => ({
                  variant_id: l.variant_id,
                  quantity: l.quantity,
                  source_qr_code: l.source_qr_code,
                  expected_unit_price_xof: l.seen_unit_price_xof,
                })),
                this.promoCode(),
              ),
            ),
            map((v) => ({ ok: true as const, v })),
            catchError((e) => of({ ok: false as const, e: toApiError(e) })),
          );
        }),
      )
      .subscribe((r) => {
        this.validating.set(false);
        if (r.ok) {
          this.validation.set(r.v);
          this.validationError.set(null);
        } else {
          this.validation.set(null);
          this.validationError.set(r.e);
        }
      });

    // Connexion ou déconnexion : l'éligibilité d'un code réservé aux comptes change, on revalide.
    let previous: number | null | undefined;
    effect(() => {
      const id = this.customer.customer()?.id ?? null;
      untracked(() => {
        if (previous !== undefined && id !== previous && this.lines().length) this.revalidate();
        previous = id;
      });
    });
  }

  applyPromo(raw: string): void {
    const code = raw.trim().toUpperCase().replace(/\s+/g, '');
    if (!code) return;
    this.promoCode.set(code);
    writeString(PROMO_KEY, code);
    this.revalidate();
  }

  removePromo(): void {
    this.promoCode.set(null);
    removeKey(PROMO_KEY);
    this.revalidate();
  }

  setLimit(max: number | undefined): void {
    if (max && max > 0) this.maxQtyPerLine.set(max);
  }

  /** Quantité maximale autorisée pour une variante (disponibilité serveur et limite par ligne). */
  maxFor(variant: Pick<ProductVariant, 'max_orderable_quantity'>): number {
    return Math.max(0, Math.min(variant.max_orderable_quantity, this.maxQtyPerLine()));
  }

  quantityInCart(variantId: number): number {
    return this.lines()
      .filter((l) => l.variant_id === variantId)
      .reduce((n, l) => n + l.quantity, 0);
  }

  /**
   * Ajoute une variante. Retourne la quantité réellement ajoutée (peut être réduite
   * par la disponibilité connue). Le serveur revérifie tout à la commande.
   */
  add(
    product: ProductDetail,
    variant: ProductVariant,
    quantity: number,
    sourceQr?: string,
    sourceBox?: string,
  ): number {
    const room = this.maxFor(variant) - this.quantityInCart(variant.id);
    const qty = Math.min(Math.max(0, Math.floor(quantity)), room);
    if (qty <= 0) return 0;
    const key = lineKey(variant.id, sourceQr);
    // Photo de la couleur choisie si sa description la mentionne, sinon la photo principale.
    const color = variant.color.toLowerCase();
    const main =
      (color && product.images.find((i) => (i.alt ?? '').toLowerCase().includes(color))) ||
      product.images.find((i) => i.is_main) ||
      product.images[0];
    this.lines.update((lines) => {
      const existing = lines.find((l) => l.key === key);
      if (existing)
        return lines.map((l) => (l.key === key ? { ...l, quantity: l.quantity + qty } : l));
      return [
        ...lines,
        {
          key,
          variant_id: variant.id,
          product_id: product.id,
          product_slug: product.slug,
          product_name: product.name,
          variant_label: variant.label,
          image_url: main?.thumbnail_url ?? main?.url ?? null,
          seen_unit_price_xof: variant.price_xof,
          quantity: qty,
          source_qr_code: sourceQr,
          source_box_code: sourceBox,
        },
      ];
    });
    this.persist();
    this.tracking
      .send({
        event_type: 'add_to_cart',
        product_id: product.id,
        variant_id: variant.id,
        quantity: qty,
        source_qr_code: sourceQr,
        metadata: { screen: 'product_detail' },
      })
      .subscribe();
    return qty;
  }

  setQuantity(key: string, quantity: number): void {
    const q = Math.floor(quantity);
    if (!Number.isFinite(q) || q < 1) return;
    const capped = Math.min(q, this.maxQtyPerLine());
    this.lines.update((lines) =>
      lines.map((l) => (l.key === key ? { ...l, quantity: capped } : l)),
    );
    this.persist();
  }

  remove(key: string): void {
    const line = this.lines().find((l) => l.key === key);
    if (!line) return;
    this.lines.update((lines) => lines.filter((l) => l.key !== key));
    this.persist();
    this.tracking
      .send({
        event_type: 'remove_from_cart',
        product_id: line.product_id,
        variant_id: line.variant_id,
        quantity: line.quantity,
        source_qr_code: line.source_qr_code,
        metadata: { screen: 'cart' },
      })
      .subscribe();
  }

  clear(): void {
    this.lines.set([]);
    this.validation.set(null);
    this.promoCode.set(null);
    removeKey(PROMO_KEY);
    this.persist();
  }

  revalidate(): void {
    this.validation.set(null);
    this.validate$.next();
  }

  private persist(): void {
    writeJson(CART_KEY, this.lines());
    this.revalidate();
  }
}
