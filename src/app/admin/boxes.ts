import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import { AdminApiService } from '../core/admin/admin-api.service';
import { AdminAuthService } from '../core/admin/admin-auth';
import { ApiError } from '../core/api/api-error';
import { AdminBox, AdminQrCode } from '../core/models/admin.models';
import { ConfirmService } from '../shared/ui/confirm';
import { StateView } from '../shared/ui/state-view';
import { ThumbStrip } from '../shared/ui/thumb';
import { ToastService } from '../shared/ui/toast';

export const BOX_CODE = /^BOX-[A-Z0-9]+(-[A-Z0-9]+)*$/;

@Component({
  selector: 'app-admin-boxes',
  imports: [RouterLink, ReactiveFormsModule, StateView, ThumbStrip],
  template: `
    <div class="row-between head">
      <div>
        <h1 class="h1">Boxes vitrées & QR codes</h1>
        <p class="small muted">
          Chaque box a son QR code, qui ouvre la boutique, et chaque article exposé a le sien, qui
          ouvre sa fiche. Les scans et les commandes sont ainsi attribués à la bonne vitrine.
        </p>
      </div>
    </div>

    <div class="layout">
      <div>
        <app-state
          [loading]="loading()"
          [error]="error()"
          [empty]="boxes().length === 0"
          emptyText="Aucune box enregistrée. Créez la première vitrine."
          (retry)="load()"
        >
          <div class="table-wrap">
            <table class="table fiches">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Libellé</th>
                  <th>Site / emplacement</th>
                  <th class="r">Articles</th>
                  <th class="r">Scans</th>
                  <th>Produits exposés</th>
                  <th>État</th>
                  @if (auth.can('boxes.manage')) {
                    <th></th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (b of boxes(); track b.id) {
                  <tr>
                    <td data-label="Code">
                      <a [routerLink]="['/admin/boxes', b.id]" class="num"
                        ><strong>{{ b.code }}</strong></a
                      >
                    </td>
                    <td data-label="Libellé">{{ b.label }}</td>
                    <td data-label="Site / emplacement">
                      {{ b.site }}
                      @if (b.location_details) {
                        <br /><span class="small muted">{{ b.location_details }}</span>
                      }
                    </td>
                    <td class="r num" data-label="Articles">{{ b.active_qr_count ?? '—' }}</td>
                    <td class="r num" data-label="Scans">{{ b.scans_count ?? '—' }}</td>
                    <td class="small large" data-label="Produits exposés">
                      <app-thumb-strip [items]="productThumbs(b)" [max]="4" [size]="32" />
                      <div>{{ productsOf(b) }}</div>
                    </td>
                    <td data-label="État">
                      @if (b.is_active) {
                        <span class="badge badge-green">Active</span>
                      } @else {
                        <span class="badge badge-grey">Inactive</span>
                      }
                    </td>
                    @if (auth.can('boxes.manage')) {
                      <td class="act r">
                        <button type="button" class="btn btn-sm" (click)="toggle(b)">
                          {{ b.is_active ? 'Désactiver' : 'Activer' }}
                        </button>
                      </td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </app-state>

        <section class="panel multi">
          <h2 class="h2">Produits exposés dans plusieurs boxes</h2>
          @if (multiError()) {
            <p class="small muted">Information indisponible : {{ multiError()!.message }}</p>
          } @else if (multi().length === 0) {
            <p class="small muted">Aucun produit n’a de QR actif dans plus d’une box.</p>
          } @else {
            <ul>
              @for (m of multi(); track m.product) {
                <li>
                  <strong>{{ m.product }}</strong> — {{ m.boxes.join(', ') }}
                  <span class="muted small">({{ m.boxes.length }} QR distincts)</span>
                </li>
              }
            </ul>
          }
        </section>
      </div>

      @if (auth.can('boxes.manage')) {
        <form class="panel create" [formGroup]="form" (ngSubmit)="create()" novalidate>
          <h2 class="h2">Nouvelle box</h2>
          <div class="field">
            <label for="bc">Code unique</label>
            <input
              id="bc"
              class="input num"
              formControlName="code"
              placeholder="BOX-CENTRE-01"
              autocapitalize="characters"
              [attr.aria-invalid]="bad('code')"
            />
            <span class="hint">Format BOX-SITE-NN, en majuscules.</span>
            @if (bad('code')) {
              <p class="error">{{ serverErrors()['code'] || 'Format attendu : BOX-CENTRE-01.' }}</p>
            }
          </div>
          <div class="field">
            <label for="bl">Libellé</label>
            <input
              id="bl"
              class="input"
              formControlName="label"
              placeholder="Box Hall Centre"
              [attr.aria-invalid]="bad('label')"
            />
            @if (bad('label')) {
              <p class="error">{{ serverErrors()['label'] || 'Libellé obligatoire.' }}</p>
            }
          </div>
          <div class="field">
            <label for="bs">Site</label>
            <input id="bs" class="input" formControlName="site" placeholder="Centre, ESA, ESTP…" />
          </div>
          <div class="field">
            <label for="bd">Emplacement précis</label>
            <input id="bd" class="input" formControlName="location_details" />
          </div>
          <label class="check"
            ><input type="checkbox" formControlName="is_active" /> Active dès sa création</label
          >
          @if (createError()) {
            <p class="notice notice-error">{{ createError()!.message }}</p>
          }
          <button type="submit" class="btn btn-primary" [disabled]="saving()">Créer la box</button>
        </form>
      }
    </div>
  `,
  styles: `
    .head {
      margin-bottom: 1.25rem;
    }
    .h1 {
      font-size: var(--fs-2xl);
      margin: 0;
    }
    .head p {
      margin: 0.25rem 0 0;
    }
    .h2 {
      font-size: var(--fs-lg);
    }
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 300px;
      gap: 1.5rem;
      align-items: start;
    }
    .create {
      display: grid;
      gap: 1rem;
    }
    .multi {
      margin-top: 1.25rem;
    }
    .multi ul {
      margin: 0;
      padding-left: 1.25rem;
      display: grid;
      gap: 0.375rem;
    }
    .error {
      color: var(--danger);
      font-size: var(--fs-sm);
      font-weight: 600;
      margin: 0;
    }
    @media (max-width: 1500px) {
      .layout {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class BoxesPage {
  private api = inject(AdminApiService);
  protected auth = inject(AdminAuthService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);
  private fb = inject(FormBuilder);

  protected boxes = signal<AdminBox[]>([]);
  protected loading = signal(true);
  protected error = signal<ApiError | null>(null);
  protected saving = signal(false);
  protected createError = signal<ApiError | null>(null);
  protected serverErrors = signal<Record<string, string>>({});
  private submitted = signal(false);
  private activeQrs = signal<AdminQrCode[]>([]);
  protected multiError = signal<ApiError | null>(null);

  protected form = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.pattern(BOX_CODE)]],
    label: ['', [Validators.required, Validators.maxLength(120)]],
    site: ['', Validators.maxLength(80)],
    location_details: ['', Validators.maxLength(255)],
    is_active: [true],
  });

  /** Produits ayant un QR actif dans au moins deux boxes (calculé sur les QR renvoyés par l'API). */
  protected multi = computed(() => {
    const byProduct = new Map<string, Set<string>>();
    for (const q of this.activeQrs()) {
      if (!q.product) continue;
      const set = byProduct.get(q.product.name) ?? new Set<string>();
      set.add(q.box.code);
      byProduct.set(q.product.name, set);
    }
    return [...byProduct.entries()]
      .filter(([, b]) => b.size > 1)
      .map(([product, b]) => ({ product, boxes: [...b].sort() }));
  });

  constructor() {
    this.load();
    this.form.controls.code.valueChanges.subscribe((v) => {
      const up = v.toUpperCase();
      if (up !== v) this.form.controls.code.setValue(up, { emitEvent: false });
    });
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.boxes().subscribe({
      next: (b) => {
        this.boxes.set(b);
        this.loading.set(false);
      },
      error: (e: ApiError) => {
        this.error.set(e);
        this.loading.set(false);
      },
    });
    this.api
      .qrCodes({ is_active: true, page_size: 100 })
      .pipe(catchError((e: ApiError) => (this.multiError.set(e), of(null))))
      .subscribe((r) => r && this.activeQrs.set(r.results));
  }

  /** Produits exposés en vignettes (repère visuel de la box). */
  protected productThumbs(b: AdminBox) {
    return (b.products ?? []).map((p) => ({ product_name: p.name, image_url: p.thumbnail_url }));
  }

  protected productsOf(b: AdminBox): string {
    return b.products?.length ? b.products.map((p) => p.name).join(', ') : '—';
  }

  protected bad(n: 'code' | 'label'): boolean {
    const c = this.form.controls[n];
    return !!this.serverErrors()[n] || (c.invalid && (c.touched || this.submitted()));
  }

  protected create(): void {
    this.submitted.set(true);
    this.createError.set(null);
    this.serverErrors.set({});
    if (this.form.invalid) return;
    this.saving.set(true);
    this.api.createBox(this.form.getRawValue()).subscribe({
      next: (b) => {
        this.saving.set(false);
        this.boxes.update((list) => [...list, b]);
        this.form.reset({ code: '', label: '', site: '', location_details: '', is_active: true });
        this.submitted.set(false);
        this.toast.show(`Box ${b.code} créée avec son QR code.`);
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        this.createError.set(e);
        this.serverErrors.set(
          Object.fromEntries(Object.entries(e.fieldErrors()).map(([k, v]) => [k, v[0]])),
        );
      },
    });
  }

  protected async toggle(b: AdminBox): Promise<void> {
    if (
      b.is_active &&
      !(await this.confirm.ask(
        `Désactiver ${b.code} ?`,
        'Ni son QR code ni ceux de ses articles ne s’ouvriront tant que la box restera inactive.',
        'Désactiver',
        true,
      ))
    )
      return;
    this.api.updateBox(b.id, { is_active: !b.is_active }).subscribe({
      next: (u) => {
        this.boxes.update((list) => list.map((x) => (x.id === u.id ? { ...x, ...u } : x)));
        this.toast.show(u.is_active ? 'Box activée.' : 'Box désactivée.');
      },
      error: (e: ApiError) => this.toast.show(e.message, 'error'),
    });
  }
}
