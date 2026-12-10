import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AdminApiService } from '../core/admin/admin-api.service';
import { ApiError } from '../core/api/api-error';
import {
  AdminPromo,
  AdminPromoInput,
  PromoAudience,
  PromoUsage,
} from '../core/models/admin.models';
import { ConfirmService } from '../shared/ui/confirm';
import { FrDatePipe, XofPipe, formatXof } from '../shared/ui/format';
import { StateView } from '../shared/ui/state-view';
import { ToastService } from '../shared/ui/toast';

const AUDIENCES: { value: PromoAudience; label: string; hint: string }[] = [
  {
    value: 'all',
    label: 'Tout le monde',
    hint: 'Utilisable avec ou sans compte (limite par client contrôlée sur le téléphone pour un invité).',
  },
  {
    value: 'customers',
    label: 'Clients connectés',
    hint: 'Réservé aux clients connectés à leur compte.',
  },
  {
    value: 'new_customers',
    label: 'Première commande',
    hint: 'Réservé à la première commande d’un compte client.',
  },
  {
    value: 'loyal_customers',
    label: 'Clients fidèles',
    hint: 'Réservé aux comptes ayant retiré un nombre minimal de commandes.',
  },
];

/** Date ISO ↔ champ « datetime-local » (heure de Côte d'Ivoire = UTC). */
const toLocal = (iso: string | null) => (iso ? iso.slice(0, 16) : '');
const fromLocal = (v: string) => (v ? new Date(`${v}:00Z`).toISOString() : null);

function datesOrder(g: AbstractControl): ValidationErrors | null {
  const a = g.get('valid_from')?.value;
  const b = g.get('valid_until')?.value;
  return a && b && a > b ? { dates: true } : null;
}

@Component({
  selector: 'app-admin-promotions',
  imports: [ReactiveFormsModule, RouterLink, XofPipe, FrDatePipe, StateView],
  template: `
    <div class="row-between head">
      <div>
        <h1 class="h1">Codes promo</h1>
        <p class="small muted">
          Les codes « Membres » ne fonctionnent qu’avec un compte client : c’est l’avantage des
          clients connectés sur l’achat sans compte.
        </p>
      </div>
      <button type="button" class="btn btn-primary" (click)="openForm(null)">Nouveau code</button>
    </div>

    <div class="filters">
      <div class="field grow">
        <label for="ps">Recherche</label>
        <input
          id="ps"
          class="input"
          type="search"
          placeholder="Code ou description"
          (input)="search.set($any($event.target).value)"
        />
      </div>
      <div class="field">
        <label for="pa">Public</label>
        <select id="pa" class="select" (change)="audience.set($any($event.target).value)">
          <option value="">Tous</option>
          @for (a of audiences; track a.value) {
            <option [value]="a.value">{{ a.label }}</option>
          }
        </select>
      </div>
    </div>

    <app-state
      [loading]="loading()"
      [error]="error()"
      [empty]="filtered().length === 0"
      emptyText="Aucun code promo."
      (retry)="load()"
    >
      <div class="table-wrap">
        <table class="table fiches">
          <thead>
            <tr>
              <th>Code</th>
              <th>Offre</th>
              <th>Public</th>
              <th>Remise</th>
              <th>Validité</th>
              <th class="r">Utilisations</th>
              <th>État</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (p of filtered(); track p.id) {
              <tr>
                <td data-label="Code">
                  <strong class="num">{{ p.code }}</strong>
                </td>
                <td data-label="Offre">{{ p.label }}</td>
                <td data-label="Public">
                  @if (p.audience === 'all') {
                    <span class="badge badge-grey">Tout le monde</span>
                  } @else {
                    <span class="badge badge-green">Membres</span>
                    <span class="small muted">{{ audienceLabel(p) }}</span>
                  }
                </td>
                <td class="nowrap" data-label="Remise">
                  {{ describe(p) }}
                  @if (p.min_subtotal_xof) {
                    <br /><span class="small muted">dès {{ p.min_subtotal_xof | xof }}</span>
                  }
                </td>
                <td class="small" data-label="Validité">{{ validity(p) }}</td>
                <td class="r num" data-label="Utilisations">
                  {{ p.usage_count }}
                  @if (p.usage_limit) {
                    / {{ p.usage_limit }}
                  }
                </td>
                <td data-label="État">
                  @switch (status(p)) {
                    @case ('active') {
                      <span class="badge badge-green">Actif</span>
                    }
                    @case ('scheduled') {
                      <span class="badge badge-blue">Programmé</span>
                    }
                    @case ('expired') {
                      <span class="badge badge-grey">Terminé</span>
                    }
                    @case ('exhausted') {
                      <span class="badge badge-orange">Épuisé</span>
                    }
                    @default {
                      <span class="badge badge-grey">Désactivé</span>
                    }
                  }
                </td>
                <td class="act r nowrap">
                  <button type="button" class="btn btn-sm btn-ghost" (click)="openUsage(p)">
                    Utilisations
                  </button>
                  <button type="button" class="btn btn-sm btn-ghost" (click)="openForm(p)">
                    Modifier
                  </button>
                  <button type="button" class="btn btn-sm" (click)="toggle(p)">
                    {{ p.is_active ? 'Désactiver' : 'Activer' }}
                  </button>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </app-state>

    <dialog #formDlg class="modal wide" aria-labelledby="pf-t" (close)="editing.set(undefined)">
      @if (editing() !== undefined) {
        <form class="modal-body" [formGroup]="form" (ngSubmit)="save()" novalidate>
          <h2 id="pf-t" class="h2">
            {{ editing() ? 'Modifier le code ' + editing()!.code : 'Nouveau code promo' }}
          </h2>
          <div class="form-grid">
            <div class="field">
              <label for="f-code">Code</label>
              <input
                id="f-code"
                class="input num"
                formControlName="code"
                autocapitalize="characters"
                placeholder="RENTREE2026"
                [attr.aria-invalid]="bad('code') || null"
              />
              <span class="hint">Lettres majuscules et chiffres, sans espace.</span>
              @if (bad('code')) {
                <p class="error">{{ server()['code'] || '3 à 30 lettres ou chiffres.' }}</p>
              }
            </div>
            <div class="field">
              <label for="f-label">Description visible par le client</label>
              <input
                id="f-label"
                class="input"
                formControlName="label"
                maxlength="120"
                placeholder="-10 % sur votre première commande"
                [attr.aria-invalid]="bad('label') || null"
              />
              @if (bad('label')) {
                <p class="error">{{ server()['label'] || 'Décrivez l’offre.' }}</p>
              }
            </div>
          </div>

          <fieldset class="field set">
            <legend class="field-label">Public</legend>
            @for (a of audiences; track a.value) {
              <label class="check"
                ><input type="radio" formControlName="audience" [value]="a.value" />
                <span
                  ><strong>{{ a.label }}</strong>
                  <span class="small muted">— {{ a.hint }}</span></span
                ></label
              >
            }
          </fieldset>
          @if (form.value.audience === 'loyal_customers') {
            <div class="field narrow">
              <label for="f-loy">Commandes retirées exigées</label>
              <input
                id="f-loy"
                class="input num"
                type="number"
                min="1"
                formControlName="loyalty_min_orders"
                [attr.aria-invalid]="bad('loyalty_min_orders') || null"
              />
              @if (bad('loyalty_min_orders')) {
                <p class="error">{{ server()['loyalty_min_orders'] || 'Au moins 1.' }}</p>
              }
            </div>
          }

          <div class="form-grid">
            <div class="field">
              <label for="f-type">Type de remise</label>
              <select id="f-type" class="select" formControlName="discount_type">
                <option value="percent">Pourcentage</option>
                <option value="fixed">Montant fixe (F CFA)</option>
              </select>
            </div>
            <div class="field">
              <label for="f-val">{{
                form.value.discount_type === 'percent' ? 'Pourcentage' : 'Montant (F CFA)'
              }}</label>
              <input
                id="f-val"
                class="input num"
                type="number"
                min="1"
                [max]="form.value.discount_type === 'percent' ? 100 : null"
                formControlName="value"
                [attr.aria-invalid]="bad('value') || null"
              />
              @if (bad('value')) {
                <p class="error">
                  {{
                    server()['value'] ||
                      (form.value.discount_type === 'percent'
                        ? 'Entre 1 et 100.'
                        : 'Supérieur à 0.')
                  }}
                </p>
              }
            </div>
            @if (form.value.discount_type === 'percent') {
              <div class="field">
                <label for="f-max"
                  >Remise maximale <span class="optional">(F CFA, facultatif)</span></label
                >
                <input
                  id="f-max"
                  class="input num"
                  type="number"
                  min="1"
                  formControlName="max_discount_xof"
                />
              </div>
            }
            <div class="field">
              <label for="f-min"
                >Achat minimum <span class="optional">(F CFA, facultatif)</span></label
              >
              <input
                id="f-min"
                class="input num"
                type="number"
                min="1"
                formControlName="min_subtotal_xof"
              />
            </div>
          </div>

          <div class="form-grid">
            <div class="field">
              <label for="f-from">Début <span class="optional">(facultatif)</span></label>
              <input id="f-from" class="input" type="datetime-local" formControlName="valid_from" />
            </div>
            <div class="field">
              <label for="f-until">Fin <span class="optional">(facultatif)</span></label>
              <input
                id="f-until"
                class="input"
                type="datetime-local"
                formControlName="valid_until"
                [attr.aria-invalid]="form.hasError('dates') || null"
              />
              @if (form.hasError('dates') || server()['valid_until']) {
                <p class="error">{{ server()['valid_until'] || 'La fin doit suivre le début.' }}</p>
              }
            </div>
            <div class="field">
              <label for="f-lim"
                >Utilisations au total <span class="optional">(facultatif)</span></label
              >
              <input
                id="f-lim"
                class="input num"
                type="number"
                min="1"
                formControlName="usage_limit"
              />
            </div>
            <div class="field">
              <label for="f-pc">Par client <span class="optional">(facultatif)</span></label>
              <input
                id="f-pc"
                class="input num"
                type="number"
                min="1"
                formControlName="per_customer_limit"
              />
            </div>
          </div>
          <label class="check"
            ><input type="checkbox" formControlName="is_active" /> Code actif</label
          >

          @if (preview()) {
            <p class="notice notice-info small">Aperçu : {{ preview() }}</p>
          }
          @if (formError(); as e) {
            @if (!hasServerFields()) {
              <p class="notice notice-error">{{ e.message }}</p>
            }
          }
          <div class="modal-actions">
            <button type="button" class="btn" (click)="formDlg.close()">Annuler</button>
            <button type="submit" class="btn btn-primary" [disabled]="saving()">
              {{ editing() ? 'Enregistrer' : 'Créer le code' }}
            </button>
          </div>
        </form>
      }
    </dialog>

    <dialog #usageDlg class="modal wide" aria-labelledby="pu-t">
      <div class="modal-body">
        <h2 id="pu-t" class="h2">
          Utilisations
          @if (usage()) {
            de {{ usage()!.promo.code }}
          }
        </h2>
        @if (usageError()) {
          <p class="notice notice-error">{{ usageError()!.message }}</p>
        }
        @if (usage(); as u) {
          <div class="kpis">
            <div>
              <span class="small muted">Commandes</span
              ><strong class="num">{{ u.totals.orders }}</strong>
            </div>
            <div>
              <span class="small muted">Remises accordées</span
              ><strong class="num">{{ u.totals.discount_xof | xof }}</strong>
            </div>
            <div>
              <span class="small muted">Valeur des commandes</span
              ><strong class="num">{{ u.totals.order_value_xof | xof }}</strong>
            </div>
            <div>
              <span class="small muted">Avec compte / sans compte</span
              ><strong class="num"
                >{{ u.totals.customer_orders }} / {{ u.totals.guest_orders }}</strong
              >
            </div>
          </div>
          @if (u.results.length) {
            <div class="table-wrap">
              <table class="table fiches">
                <thead>
                  <tr>
                    <th>Commande</th>
                    <th>Date</th>
                    <th>Client</th>
                    <th>Statut</th>
                    <th class="r">Remise</th>
                    <th class="r">Total</th>
                  </tr>
                </thead>
                <tbody>
                  @for (r of u.results; track r.order_id) {
                    <tr>
                      <td data-label="Commande">
                        <a
                          [routerLink]="['/admin/orders', r.order_id]"
                          class="num"
                          (click)="usageDlg.close()"
                          >{{ r.public_reference }}</a
                        >
                      </td>
                      <td class="nowrap" data-label="Date">{{ r.created_at | frDate }}</td>
                      <td data-label="Client">
                        @if (r.customer_id) {
                          <a
                            [routerLink]="['/admin/clients', r.customer_id]"
                            (click)="usageDlg.close()"
                            >{{ r.customer_name }}</a
                          >
                        } @else {
                          {{ r.customer_name }} <span class="badge badge-grey">invité</span>
                        }
                      </td>
                      <td data-label="Statut">{{ r.status_label }}</td>
                      <td class="r num" data-label="Remise">− {{ r.discount_xof | xof }}</td>
                      <td class="r num" data-label="Total">{{ r.total_xof | xof }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          } @else {
            <p class="muted">Ce code n’a pas encore été utilisé.</p>
          }
        } @else if (!usageError()) {
          <p class="row muted"><span class="spinner"></span> Chargement…</p>
        }
        <div class="modal-actions">
          <button type="button" class="btn" (click)="usageDlg.close()">Fermer</button>
        </div>
      </div>
    </dialog>
  `,
  styles: `
    .head {
      margin-bottom: 1rem;
      align-items: flex-end;
    }
    .h1 {
      font-size: var(--fs-2xl);
      margin: 0;
    }
    .head p {
      margin: 0.25rem 0 0;
      max-width: 70ch;
    }
    .h2 {
      font-size: var(--fs-xl);
    }
    .filters {
      display: flex;
      gap: 0.75rem;
      flex-wrap: wrap;
      align-items: flex-end;
      margin-bottom: 1rem;
    }
    .grow {
      flex: 1;
      min-width: 220px;
    }
    .filters .input,
    .filters .select {
      min-height: 40px;
    }
    dialog.wide {
      width: min(820px, calc(100vw - 2rem));
    }
    .modal-body {
      display: grid;
      gap: 1rem;
    }
    .set {
      border: 0;
      padding: 0;
      margin: 0;
      display: grid;
      gap: 0.5rem;
    }
    .narrow {
      max-width: 260px;
    }
    .error {
      color: var(--danger);
      font-size: var(--fs-sm);
      font-weight: 600;
      margin: 0;
    }
    .kpis {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 0.75rem;
    }
    .kpis div {
      display: grid;
      padding: 0.75rem;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
    }
    .kpis strong {
      font-size: var(--fs-lg);
      font-weight: 600;
    }
  `,
})
export class PromotionsPage {
  private api = inject(AdminApiService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);
  private fb = inject(FormBuilder);
  private formDlg = viewChild<ElementRef<HTMLDialogElement>>('formDlg');
  private usageDlg = viewChild<ElementRef<HTMLDialogElement>>('usageDlg');

  protected audiences = AUDIENCES;
  protected promos = signal<AdminPromo[]>([]);
  protected loading = signal(true);
  protected error = signal<ApiError | null>(null);
  protected search = signal('');
  protected audience = signal('');
  protected filtered = computed(() => {
    const s = this.search().trim().toUpperCase();
    return this.promos().filter(
      (p) =>
        (!s || p.code.includes(s) || p.label.toUpperCase().includes(s)) &&
        (!this.audience() || p.audience === this.audience()),
    );
  });

  protected editing = signal<AdminPromo | null | undefined>(undefined);
  protected saving = signal(false);
  protected formError = signal<ApiError | null>(null);
  protected server = signal<Record<string, string>>({});
  protected hasServerFields = computed(() => Object.keys(this.server()).length > 0);
  private submitted = signal(false);
  protected usage = signal<PromoUsage | null>(null);
  protected usageError = signal<ApiError | null>(null);

  protected form = this.fb.group(
    {
      code: this.fb.nonNullable.control('', [
        Validators.required,
        Validators.pattern(/^[A-Z0-9]{3,30}$/),
      ]),
      label: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(120)]),
      audience: this.fb.nonNullable.control<PromoAudience>('all'),
      loyalty_min_orders: this.fb.control<number | null>(3),
      discount_type: this.fb.nonNullable.control<'percent' | 'fixed'>('percent'),
      value: this.fb.control<number | null>(10, [Validators.required, Validators.min(1)]),
      max_discount_xof: this.fb.control<number | null>(null, Validators.min(1)),
      min_subtotal_xof: this.fb.control<number | null>(null, Validators.min(1)),
      valid_from: this.fb.nonNullable.control(''),
      valid_until: this.fb.nonNullable.control(''),
      usage_limit: this.fb.control<number | null>(null, Validators.min(1)),
      per_customer_limit: this.fb.control<number | null>(1, Validators.min(1)),
      is_active: this.fb.nonNullable.control(true),
    },
    { validators: datesOrder },
  );

  /** Aperçu en clair de la règle, pour relire avant d'enregistrer. */
  protected preview = signal('');

  constructor() {
    this.load();
    this.form.controls.code.valueChanges.subscribe((v) => {
      const up = v.toUpperCase().replace(/\s+/g, '');
      if (up !== v) this.form.controls.code.setValue(up, { emitEvent: false });
    });
    this.form.valueChanges.subscribe(() => {
      this.server.set({});
      this.preview.set(this.describeForm());
    });
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.promoCodes({ page_size: 100 }).subscribe({
      next: (r) => {
        this.promos.set(r.results);
        this.loading.set(false);
      },
      error: (e: ApiError) => {
        this.error.set(e);
        this.loading.set(false);
      },
    });
  }

  protected audienceLabel(p: AdminPromo): string {
    if (p.audience === 'loyal_customers') return `${p.loyalty_min_orders} commandes retirées`;
    return AUDIENCES.find((a) => a.value === p.audience)?.label ?? p.audience;
  }

  protected describe(p: Pick<AdminPromo, 'discount_type' | 'value' | 'max_discount_xof'>): string {
    if (p.discount_type === 'fixed') return `− ${formatXof(p.value)}`;
    return `− ${p.value} %${p.max_discount_xof ? ` (max. ${formatXof(p.max_discount_xof)})` : ''}`;
  }

  protected validity(p: AdminPromo): string {
    const fmt = (iso: string) =>
      new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'Africa/Abidjan' }).format(
        new Date(iso),
      );
    if (p.valid_from && p.valid_until) return `du ${fmt(p.valid_from)} au ${fmt(p.valid_until)}`;
    if (p.valid_until) return `jusqu’au ${fmt(p.valid_until)}`;
    if (p.valid_from) return `à partir du ${fmt(p.valid_from)}`;
    return 'sans limite de date';
  }

  protected status(p: AdminPromo): 'active' | 'inactive' | 'scheduled' | 'expired' | 'exhausted' {
    const now = Date.now();
    if (!p.is_active) return 'inactive';
    if (p.valid_until && Date.parse(p.valid_until) < now) return 'expired';
    if (p.valid_from && Date.parse(p.valid_from) > now) return 'scheduled';
    if (p.usage_limit !== null && p.usage_count >= p.usage_limit) return 'exhausted';
    return 'active';
  }

  private describeForm(): string {
    const v = this.form.getRawValue();
    if (!v.value) return '';
    const who =
      v.audience === 'all'
        ? 'tout le monde'
        : v.audience === 'customers'
          ? 'les clients connectés'
          : v.audience === 'new_customers'
            ? 'la première commande d’un compte'
            : `les comptes ayant retiré ${v.loyalty_min_orders ?? '?'} commandes`;
    const what = this.describe({
      discount_type: v.discount_type,
      value: Number(v.value),
      max_discount_xof: v.max_discount_xof ? Number(v.max_discount_xof) : null,
    });
    const min = v.min_subtotal_xof ? `, dès ${formatXof(Number(v.min_subtotal_xof))} d’achats` : '';
    const per = v.per_customer_limit ? `, ${v.per_customer_limit} fois par client` : '';
    return `${what} pour ${who}${min}${per}.`;
  }

  protected bad(n: keyof typeof this.form.controls): boolean {
    const c = this.form.controls[n];
    return !!this.server()[n] || (c.invalid && (c.touched || this.submitted()));
  }

  protected openForm(p: AdminPromo | null): void {
    this.formError.set(null);
    this.server.set({});
    this.submitted.set(false);
    this.form.reset({
      code: p?.code ?? '',
      label: p?.label ?? '',
      audience: p?.audience ?? 'all',
      loyalty_min_orders: p?.loyalty_min_orders ?? 3,
      discount_type: p?.discount_type ?? 'percent',
      value: p?.value ?? 10,
      max_discount_xof: p?.max_discount_xof ?? null,
      min_subtotal_xof: p?.min_subtotal_xof ?? null,
      valid_from: toLocal(p?.valid_from ?? null),
      valid_until: toLocal(p?.valid_until ?? null),
      usage_limit: p?.usage_limit ?? null,
      per_customer_limit: p ? p.per_customer_limit : 1,
      is_active: p?.is_active ?? true,
    });
    // Un code déjà utilisé figure sur des commandes : il n'est plus renommable.
    if (p && p.usage_count > 0) this.form.controls.code.disable();
    else this.form.controls.code.enable();
    this.editing.set(p);
    queueMicrotask(() => this.formDlg()?.nativeElement.showModal());
  }

  protected save(): void {
    this.submitted.set(true);
    this.formError.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const num = (x: unknown) => (x === null || x === '' || x === undefined ? null : Number(x));
    const body: AdminPromoInput = {
      code: v.code,
      label: v.label.trim(),
      audience: v.audience,
      loyalty_min_orders: v.audience === 'loyal_customers' ? num(v.loyalty_min_orders) : null,
      discount_type: v.discount_type,
      value: Number(v.value),
      max_discount_xof: v.discount_type === 'percent' ? num(v.max_discount_xof) : null,
      min_subtotal_xof: num(v.min_subtotal_xof),
      valid_from: fromLocal(v.valid_from),
      valid_until: fromLocal(v.valid_until),
      usage_limit: num(v.usage_limit),
      per_customer_limit: num(v.per_customer_limit),
      is_active: v.is_active,
    };
    const target = this.editing();
    this.saving.set(true);
    (target ? this.api.updatePromo(target.id, body) : this.api.createPromo(body)).subscribe({
      next: (p) => {
        this.saving.set(false);
        this.promos.update((list) =>
          target ? list.map((x) => (x.id === p.id ? p : x)) : [p, ...list],
        );
        this.formDlg()?.nativeElement.close();
        this.toast.show(target ? `Code ${p.code} modifié.` : `Code ${p.code} créé.`);
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        this.formError.set(e);
        this.server.set(
          Object.fromEntries(Object.entries(e.fieldErrors()).map(([k, m]) => [k, m.join(' ')])),
        );
      },
    });
  }

  protected async toggle(p: AdminPromo): Promise<void> {
    if (
      p.is_active &&
      !(await this.confirm.ask(
        `Désactiver ${p.code} ?`,
        'Le code sera refusé dans les paniers. Les commandes déjà passées gardent leur remise.',
        'Désactiver',
        true,
      ))
    )
      return;
    this.api.updatePromo(p.id, { is_active: !p.is_active }).subscribe({
      next: (u) => {
        this.promos.update((list) => list.map((x) => (x.id === u.id ? u : x)));
        this.toast.show(u.is_active ? 'Code activé.' : 'Code désactivé.');
      },
      error: (e: ApiError) => this.toast.show(e.message, 'error'),
    });
  }

  protected openUsage(p: AdminPromo): void {
    this.usage.set(null);
    this.usageError.set(null);
    this.usageDlg()?.nativeElement.showModal();
    this.api.promoUsage(p.id).subscribe({
      next: (u) => this.usage.set(u),
      error: (e: ApiError) => this.usageError.set(e),
    });
  }
}
