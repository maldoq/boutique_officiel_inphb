import { Component, ElementRef, computed, inject, input, signal, viewChild } from '@angular/core';
import {
  AbstractControl,
  FormArray,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AdminApiService } from '../core/admin/admin-api.service';
import { AdminAuthService } from '../core/admin/admin-auth';
import { ApiError } from '../core/api/api-error';
import {
  AdminCategory,
  AdminImage,
  AdminProduct,
  AdminProductInput,
  AdminVariant,
  StockAdjustment,
} from '../core/models/admin.models';
import { ConfirmService } from '../shared/ui/confirm';
import { XofPipe } from '../shared/ui/format';
import { StateView } from '../shared/ui/state-view';
import { Thumb } from '../shared/ui/thumb';
import { ToastService } from '../shared/ui/toast';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Prix barré strictement supérieur au prix (règle serveur, rappelée ici pour l'ergonomie). */
function compareAtValidator(group: AbstractControl): ValidationErrors | null {
  const price = Number(group.get('price_xof')?.value);
  const raw = group.get('compare_at_price_xof')?.value;
  if (raw === null || raw === '' || raw === undefined) return null;
  return Number(raw) > price ? null : { compareAt: true };
}

@Component({
  selector: 'app-admin-product-edit',
  imports: [ReactiveFormsModule, RouterLink, XofPipe, StateView, Thumb],
  template: `
    <p class="small"><a routerLink="/admin/products">← Catalogue</a></p>
    <app-state [loading]="loading()" [error]="loadError()" (retry)="load()">
      <form [formGroup]="form" (ngSubmit)="save()" novalidate>
        <div class="row-between head">
          <div class="title">
            @if (!isNew()) {
              <app-thumb
                [src]="mainImage()?.thumbnail_url || mainImage()?.url"
                [alt]="form.value.name || 'Produit'"
                [size]="64"
              />
            }
            <div>
              <h1 class="h1">{{ isNew() ? 'Nouveau produit' : form.value.name || 'Produit' }}</h1>
              @if (product(); as p) {
                <span class="small muted num">{{ p.reference }}</span>
              }
            </div>
          </div>
          @if (canManage()) {
            <div class="row">
              @if (!isNew()) {
                <button type="button" class="btn" (click)="toggleActive()" [disabled]="saving()">
                  {{ product()?.is_active ? 'Désactiver' : 'Activer' }}
                </button>
              }
              <button type="submit" class="btn btn-primary" [disabled]="saving()">
                @if (saving()) {
                  <span class="spinner" aria-hidden="true"></span> Enregistrement…
                } @else {
                  {{ isNew() ? 'Créer le produit' : 'Enregistrer' }}
                }
              </button>
            </div>
          }
        </div>
        @if (!canManage()) {
          <p class="notice">
            Consultation seule : votre rôle ne permet pas de modifier le catalogue.
          </p>
        }
        @if (saveError(); as e) {
          <div class="notice notice-error" role="alert">
            <strong>Enregistrement refusé.</strong> {{ e.message }}
          </div>
        }

        <section class="panel">
          <h2 class="h2">Informations</h2>
          <div class="form-grid">
            <div class="field">
              <label for="ref">Référence</label>
              <input
                id="ref"
                class="input"
                formControlName="reference"
                placeholder="INP-TEX-001"
                [attr.aria-invalid]="bad('reference')"
              />
              @if (bad('reference')) {
                <p class="error">{{ fieldError('reference') || 'Référence obligatoire.' }}</p>
              }
            </div>
            <div class="field">
              <label for="nm">Nom</label>
              <input
                id="nm"
                class="input"
                formControlName="name"
                [attr.aria-invalid]="bad('name')"
              />
              @if (bad('name')) {
                <p class="error">{{ fieldError('name') || 'Nom obligatoire.' }}</p>
              }
            </div>
            <div class="field">
              <label for="ct">Catégorie</label>
              <select
                id="ct"
                class="select"
                formControlName="category"
                [attr.aria-invalid]="bad('category')"
              >
                <option [ngValue]="null" disabled>Choisir…</option>
                @for (c of categories(); track c.id) {
                  <option [ngValue]="c.id">
                    {{ c.parent ? '— ' : '' }}{{ c.name }}{{ c.is_active ? '' : ' (masquée)' }}
                  </option>
                }
              </select>
              @if (bad('category')) {
                <p class="error">
                  {{ fieldError('category') || 'Choisissez une catégorie active.' }}
                </p>
              }
            </div>
            <div class="field">
              <label for="sl"
                >Adresse de la fiche <span class="optional">(générée si vide)</span></label
              >
              <input id="sl" class="input" formControlName="slug" placeholder="polo-inp-hb-vert" />
              @if (fieldError('slug')) {
                <p class="error">{{ fieldError('slug') }}</p>
              }
            </div>
          </div>
          <div class="field mt">
            <label for="sd">Description courte</label>
            <input id="sd" class="input" formControlName="short_description" maxlength="255" />
            <span class="hint"
              >Affichée dans les listes ({{ form.value.short_description?.length ?? 0 }}/255).</span
            >
          </div>
          <div class="field mt">
            <label for="ds">Description détaillée</label>
            <textarea id="ds" class="textarea" rows="6" formControlName="description"></textarea>
          </div>
        </section>

        <section class="panel">
          <h2 class="h2">Prix et mise en avant</h2>
          <div class="form-grid">
            <div class="field">
              <label for="pr">Prix (F CFA)</label>
              <input
                id="pr"
                class="input num"
                type="number"
                min="1"
                step="1"
                formControlName="price_xof"
                [attr.aria-invalid]="bad('price_xof')"
              />
              @if (bad('price_xof')) {
                <p class="error">
                  {{ fieldError('price_xof') || 'Prix supérieur à 0 obligatoire.' }}
                </p>
              }
            </div>
            <div class="field">
              <label for="cp">Prix barré <span class="optional">(promotion)</span></label>
              <input
                id="cp"
                class="input num"
                type="number"
                min="1"
                step="1"
                formControlName="compare_at_price_xof"
                [attr.aria-invalid]="form.hasError('compareAt')"
              />
              @if (form.hasError('compareAt')) {
                <p class="error">Le prix barré doit être supérieur au prix.</p>
              }
              @if (fieldError('compare_at_price_xof')) {
                <p class="error">{{ fieldError('compare_at_price_xof') }}</p>
              }
            </div>
          </div>
          <div class="checks">
            <label class="check"
              ><input type="checkbox" formControlName="is_active" /> Visible dans la boutique</label
            >
            <label class="check"
              ><input type="checkbox" formControlName="is_featured" /> Mis en avant sur
              l’accueil</label
            >
            <label class="check"
              ><input type="checkbox" formControlName="is_coming_soon" /> Bientôt disponible (non
              commandable)</label
            >
          </div>
        </section>

        @if (isNew()) {
          <section class="panel" formArrayName="variants">
            <div class="row-between">
              <h2 class="h2">Variantes et stock initial</h2>
              <button type="button" class="btn btn-sm" (click)="addVariantRow()">
                Ajouter une variante
              </button>
            </div>
            <p class="small muted">
              Au moins une variante est obligatoire (« Standard » si le produit n’a pas d’options).
            </p>
            @for (v of variantRows.controls; track $index; let i = $index) {
              <fieldset class="vrow" [formGroupName]="i">
                <legend class="sr-only">Variante {{ i + 1 }}</legend>
                <div class="field">
                  <label [for]="'sku' + i">SKU</label
                  ><input [id]="'sku' + i" class="input" formControlName="sku" />
                </div>
                <div class="field">
                  <label [for]="'sz' + i">Taille</label
                  ><input [id]="'sz' + i" class="input" formControlName="size" />
                </div>
                <div class="field">
                  <label [for]="'co' + i">Couleur</label
                  ><input [id]="'co' + i" class="input" formControlName="color" />
                </div>
                <div class="field">
                  <label [for]="'mo' + i">Modèle</label
                  ><input [id]="'mo' + i" class="input" formControlName="model" />
                </div>
                <div class="field">
                  <label [for]="'st' + i">Stock initial</label
                  ><input
                    [id]="'st' + i"
                    class="input num"
                    type="number"
                    min="0"
                    formControlName="initial_stock"
                  />
                </div>
                <div class="field">
                  <label [for]="'th' + i">Seuil d’alerte</label
                  ><input
                    [id]="'th' + i"
                    class="input num"
                    type="number"
                    min="0"
                    formControlName="low_stock_threshold"
                    placeholder="défaut"
                  />
                </div>
                @if (variantRows.length > 1) {
                  <button
                    type="button"
                    class="btn btn-sm btn-danger rm"
                    (click)="variantRows.removeAt(i)"
                  >
                    Retirer
                  </button>
                }
              </fieldset>
            }
            @if (fieldError('variants')) {
              <p class="error">{{ fieldError('variants') }}</p>
            }
          </section>
        }
      </form>

      @if (!isNew() && product(); as p) {
        <section class="panel">
          <div class="row-between">
            <div class="title">
              <app-thumb
                [src]="mainImage()?.thumbnail_url || mainImage()?.url"
                [alt]="p.name"
                [size]="40"
              />
              <h2 class="h2">Variantes et stock</h2>
            </div>
            @if (canManage()) {
              <button type="button" class="btn btn-sm" (click)="openVariant(null)">
                Ajouter une variante
              </button>
            }
          </div>
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>Variante</th>
                  <th>SKU</th>
                  <th class="r">Prix</th>
                  <th class="r">Stock</th>
                  <th class="r">Seuil</th>
                  <th>État</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (v of variants(); track v.id) {
                  <tr>
                    <td>
                      <strong>{{ v.label }}</strong>
                    </td>
                    <td class="num">{{ v.sku }}</td>
                    <td class="r num">
                      {{ v.effective_price_xof ?? v.price_xof ?? p.price_xof | xof }}
                    </td>
                    <td class="r num">
                      <strong [class.low]="isLow(v)">{{ v.stock_quantity }}</strong>
                    </td>
                    <td class="r num">{{ v.low_stock_threshold ?? 'défaut' }}</td>
                    <td>
                      @if (v.is_active) {
                        <span class="badge badge-green">Active</span>
                      } @else {
                        <span class="badge badge-grey">Inactive</span>
                      }
                    </td>
                    <td class="r nowrap">
                      @if (auth.can('stock.manage')) {
                        <button type="button" class="btn btn-sm" (click)="openStock(v)">
                          Ajuster le stock
                        </button>
                      }
                      @if (canManage()) {
                        <button type="button" class="btn btn-sm btn-ghost" (click)="openVariant(v)">
                          Modifier
                        </button>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="7" class="muted">Aucune variante.</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>

        <section class="panel">
          <h2 class="h2">Photos</h2>
          <div class="images">
            @for (img of images(); track img.id) {
              <figure class="img" [class.main]="img.is_main">
                <img [src]="img.thumbnail_url || img.url" [alt]="img.alt_text || ''" />
                <figcaption class="small">
                  @if (img.is_main) {
                    <span class="badge badge-green">Principale</span>
                  }
                  @if (canManage()) {
                    <span class="row">
                      @if (!img.is_main) {
                        <button type="button" class="link-btn" (click)="setMain(img)">
                          Principale
                        </button>
                      }
                      <button type="button" class="link-btn danger" (click)="deleteImage(img)">
                        Supprimer
                      </button>
                    </span>
                  }
                </figcaption>
              </figure>
            } @empty {
              <p class="muted small">Aucune photo. Le site affiche un emplacement neutre.</p>
            }
          </div>
          @if (canManage()) {
            <form class="upload" (submit)="$event.preventDefault(); upload(file, alt.value)">
              <div class="field">
                <label for="file">Ajouter une photo</label
                ><input #file id="file" type="file" accept="image/jpeg,image/png,image/webp" />
              </div>
              <div class="field grow">
                <label for="alt">Description de la photo (accessibilité)</label
                ><input #alt id="alt" class="input" maxlength="160" />
              </div>
              <button type="submit" class="btn btn-secondary btn-sm" [disabled]="uploading()">
                @if (uploading()) {
                  Envoi…
                } @else {
                  Téléverser
                }
              </button>
            </form>
            <p class="hint small muted">JPEG, PNG ou WebP, 5 Mo maximum.</p>
          }
        </section>
      }
    </app-state>

    <dialog #stockDlg class="modal" aria-labelledby="stk-t" (close)="stockTarget.set(null)">
      @if (stockTarget(); as v) {
        <form class="modal-body" [formGroup]="stockForm" (ngSubmit)="submitStock(v)">
          <h2 id="stk-t" class="h2">Ajuster le stock — {{ v.label }}</h2>
          <p class="small muted">
            Stock actuel : <strong>{{ v.stock_quantity }}</strong
            >. Chaque ajustement est historisé et journalisé.
          </p>
          <div class="seg" role="radiogroup" aria-label="Type d’ajustement">
            <label class="check"
              ><input type="radio" formControlName="mode" value="set" /> Nouvelle quantité</label
            >
            <label class="check"
              ><input type="radio" formControlName="mode" value="delta" /> Entrée / sortie
              (±)</label
            >
          </div>
          <div class="form-grid mt">
            <div class="field">
              <label for="sq">{{
                stockForm.value.mode === 'set' ? 'Quantité en stock' : 'Variation (ex. 10 ou -2)'
              }}</label>
              <input
                id="sq"
                class="input num"
                type="number"
                formControlName="amount"
                [min]="stockForm.value.mode === 'set' ? 0 : null"
              />
            </div>
            <div class="field">
              <label for="sr">Motif</label>
              <select id="sr" class="select" formControlName="reason">
                <option value="restock">Réassort</option>
                <option value="manual_adjustment">Ajustement manuel</option>
                <option value="inventory_correction">Correction d’inventaire</option>
                <option value="return">Retour client</option>
              </select>
            </div>
          </div>
          <div class="field mt">
            <label for="sn">Note <span class="optional">(facultatif)</span></label
            ><input id="sn" class="input" formControlName="note" maxlength="255" />
          </div>
          @if (stockError()) {
            <p class="notice notice-error mt">{{ stockError()!.message }}</p>
          }
          <div class="modal-actions">
            <button type="button" class="btn" (click)="stockDlg.close()">Annuler</button>
            <button
              type="submit"
              class="btn btn-primary"
              [disabled]="stockForm.invalid || saving()"
            >
              Enregistrer l’ajustement
            </button>
          </div>
        </form>
      }
    </dialog>

    <dialog #variantDlg class="modal" aria-labelledby="var-t" (close)="variantOpen.set(false)">
      @if (variantOpen()) {
        <form class="modal-body" [formGroup]="variantForm" (ngSubmit)="submitVariant()">
          <h2 id="var-t" class="h2">
            {{ variantTarget() ? 'Modifier la variante' : 'Nouvelle variante' }}
          </h2>
          <div class="form-grid">
            <div class="field">
              <label for="vsku">SKU</label><input id="vsku" class="input" formControlName="sku" />
            </div>
            <div class="field">
              <label for="vsz">Taille</label><input id="vsz" class="input" formControlName="size" />
            </div>
            <div class="field">
              <label for="vco">Couleur</label
              ><input id="vco" class="input" formControlName="color" />
            </div>
            <div class="field">
              <label for="vmo">Modèle</label
              ><input id="vmo" class="input" formControlName="model" />
            </div>
            <div class="field">
              <label for="vpr"
                >Prix spécifique <span class="optional">(sinon prix produit)</span></label
              ><input
                id="vpr"
                class="input num"
                type="number"
                min="1"
                formControlName="price_xof"
              />
            </div>
            <div class="field">
              <label for="vth">Seuil d’alerte</label
              ><input
                id="vth"
                class="input num"
                type="number"
                min="0"
                formControlName="low_stock_threshold"
                placeholder="défaut"
              />
            </div>
            @if (!variantTarget()) {
              <div class="field">
                <label for="vst">Stock initial</label
                ><input
                  id="vst"
                  class="input num"
                  type="number"
                  min="0"
                  formControlName="initial_stock"
                />
              </div>
            }
          </div>
          <label class="check mt"
            ><input type="checkbox" formControlName="is_active" /> Variante commandable</label
          >
          @if (variantError()) {
            <p class="notice notice-error mt">{{ variantError()!.message }}</p>
          }
          <div class="modal-actions">
            <button type="button" class="btn" (click)="variantDlg.close()">Annuler</button>
            <button
              type="submit"
              class="btn btn-primary"
              [disabled]="variantForm.invalid || saving()"
            >
              Enregistrer
            </button>
          </div>
        </form>
      }
    </dialog>
  `,
  styles: `
    .head {
      margin-bottom: 1rem;
    }
    .h1 {
      font-size: var(--fs-2xl);
      margin: 0;
    }
    .title {
      display: flex;
      gap: 0.875rem;
      align-items: center;
    }
    .h2 {
      font-size: var(--fs-lg);
      margin-bottom: 0.75rem;
    }
    .panel {
      margin-bottom: 1.25rem;
    }
    .mt {
      margin-top: 1rem;
    }
    .checks {
      display: flex;
      flex-wrap: wrap;
      gap: 1.5rem;
      margin-top: 1rem;
    }
    .error {
      color: var(--danger);
      font-size: var(--fs-sm);
      font-weight: 600;
      margin: 0;
    }
    .vrow {
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      padding: 0.875rem;
      margin: 0.75rem 0 0;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
      gap: 0.75rem;
      align-items: end;
    }
    .rm {
      justify-self: start;
    }
    .low {
      color: var(--danger);
    }
    .images {
      display: flex;
      flex-wrap: wrap;
      gap: 1rem;
      margin-bottom: 1rem;
    }
    .img {
      margin: 0;
      width: 140px;
      display: grid;
      gap: 0.375rem;
    }
    .img img {
      width: 140px;
      height: 140px;
      object-fit: cover;
      border-radius: var(--r-sm);
      border: 2px solid var(--line);
    }
    .img.main img {
      border-color: var(--green);
    }
    .danger {
      color: var(--danger);
    }
    .upload {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
      align-items: flex-end;
    }
    .upload .grow {
      flex: 1;
      min-width: 200px;
    }
    .seg {
      display: flex;
      gap: 1.5rem;
      flex-wrap: wrap;
    }
  `,
})
export class ProductEditPage {
  readonly id = input<string>();
  private api = inject(AdminApiService);
  protected auth = inject(AdminAuthService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);
  private fb = inject(FormBuilder);

  private stockDlg = viewChild<ElementRef<HTMLDialogElement>>('stockDlg');
  private variantDlg = viewChild<ElementRef<HTMLDialogElement>>('variantDlg');

  protected isNew = computed(() => !this.id() || this.id() === 'new');
  protected canManage = computed(() => this.auth.can('catalog.manage'));
  protected loading = signal(true);
  protected loadError = signal<ApiError | null>(null);
  protected saving = signal(false);
  protected saveError = signal<ApiError | null>(null);
  protected serverErrors = signal<Record<string, string>>({});
  protected categories = signal<AdminCategory[]>([]);
  protected product = signal<AdminProduct | null>(null);
  protected variants = signal<AdminVariant[]>([]);
  protected images = signal<AdminImage[]>([]);
  /** Photo principale (ou la première) : repère visuel en tête de fiche et du stock. */
  protected mainImage = computed(() => {
    const list = this.images();
    return list.find((i) => i.is_main) ?? list[0] ?? null;
  });
  protected uploading = signal(false);
  private submitted = signal(false);
  private saved = false;

  protected form = this.fb.group(
    {
      reference: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(40)]),
      name: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(160)]),
      slug: this.fb.nonNullable.control(''),
      category: this.fb.control<number | null>(null, Validators.required),
      short_description: this.fb.nonNullable.control('', Validators.maxLength(255)),
      description: this.fb.nonNullable.control(''),
      price_xof: this.fb.control<number | null>(null, [Validators.required, Validators.min(1)]),
      compare_at_price_xof: this.fb.control<number | null>(null),
      is_active: this.fb.nonNullable.control(true),
      is_featured: this.fb.nonNullable.control(false),
      is_coming_soon: this.fb.nonNullable.control(false),
      variants: this.fb.array([this.variantGroup()]),
    },
    { validators: compareAtValidator },
  );
  protected get variantRows(): FormArray {
    return this.form.controls.variants;
  }

  protected stockTarget = signal<AdminVariant | null>(null);
  protected stockError = signal<ApiError | null>(null);
  protected stockForm = this.fb.nonNullable.group({
    mode: ['set' as 'set' | 'delta'],
    amount: [0, Validators.required],
    reason: ['restock' as StockAdjustment['reason']],
    note: [''],
  });

  protected variantOpen = signal(false);
  protected variantTarget = signal<AdminVariant | null>(null);
  protected variantError = signal<ApiError | null>(null);
  protected variantForm = this.fb.group({
    sku: this.fb.nonNullable.control('', Validators.required),
    size: this.fb.nonNullable.control(''),
    color: this.fb.nonNullable.control(''),
    model: this.fb.nonNullable.control(''),
    price_xof: this.fb.control<number | null>(null, Validators.min(1)),
    low_stock_threshold: this.fb.control<number | null>(null, Validators.min(0)),
    initial_stock: this.fb.control<number | null>(0, Validators.min(0)),
    is_active: this.fb.nonNullable.control(true),
  });

  ngOnInit(): void {
    this.load();
  }

  private variantGroup() {
    return this.fb.group({
      sku: this.fb.nonNullable.control('', Validators.required),
      size: this.fb.nonNullable.control(''),
      color: this.fb.nonNullable.control(''),
      model: this.fb.nonNullable.control(''),
      initial_stock: this.fb.control<number | null>(0, [Validators.required, Validators.min(0)]),
      low_stock_threshold: this.fb.control<number | null>(null, Validators.min(0)),
    });
  }

  protected addVariantRow(): void {
    this.variantRows.push(this.variantGroup());
  }

  hasUnsavedChanges(): boolean {
    return this.form.dirty && !this.saved && this.canManage();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.api.categories().subscribe({
      next: (c) => this.categories.set(c),
      error: () => this.categories.set([]),
    });
    if (this.isNew()) {
      this.loading.set(false);
      if (!this.canManage()) this.form.disable();
      return;
    }
    const id = Number(this.id());
    this.api.product(id).subscribe({
      next: (p) => {
        this.product.set(p);
        this.images.set(p.images ?? []);
        this.form.controls.variants.clear();
        this.form.patchValue({
          reference: p.reference,
          name: p.name,
          slug: p.slug,
          category: typeof p.category === 'object' ? p.category.id : p.category,
          short_description: p.short_description ?? '',
          description: p.description ?? '',
          price_xof: p.price_xof,
          compare_at_price_xof: p.compare_at_price_xof,
          is_active: p.is_active,
          is_featured: p.is_featured,
          is_coming_soon: p.is_coming_soon,
        });
        this.form.markAsPristine();
        if (!this.canManage()) this.form.disable();
        if (p.variants) {
          this.variants.set(p.variants);
          this.loading.set(false);
        } else {
          this.loadVariants();
        }
      },
      error: (e: ApiError) => {
        this.loadError.set(e);
        this.loading.set(false);
      },
    });
  }

  private loadVariants(): void {
    const p = this.product();
    if (!p) return;
    this.api.variants(p.id).subscribe({
      next: (v) => {
        this.variants.set(v);
        this.loading.set(false);
      },
      error: (e: ApiError) => {
        this.loadError.set(e);
        this.loading.set(false);
      },
    });
  }

  protected bad(name: string): boolean {
    const c = this.form.get(name);
    return !!this.serverErrors()[name] || (!!c && c.invalid && (c.touched || this.submitted()));
  }

  protected fieldError(name: string): string | undefined {
    return this.serverErrors()[name];
  }

  protected isLow(v: AdminVariant): boolean {
    return (
      v.availability === 'out_of_stock' || v.availability === 'low_stock' || v.stock_quantity === 0
    );
  }

  protected save(): void {
    this.submitted.set(true);
    this.saveError.set(null);
    this.serverErrors.set({});
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const body: AdminProductInput = {
      reference: v.reference.trim(),
      name: v.name.trim(),
      ...(v.slug.trim() ? { slug: v.slug.trim() } : {}),
      category: v.category!,
      short_description: v.short_description.trim(),
      description: v.description,
      price_xof: Number(v.price_xof),
      compare_at_price_xof: v.compare_at_price_xof ? Number(v.compare_at_price_xof) : null,
      is_active: v.is_active,
      is_featured: v.is_featured,
      is_coming_soon: v.is_coming_soon,
    };
    this.saving.set(true);
    const req = this.isNew()
      ? this.api.createProduct({
          ...body,
          variants: v.variants.map((r) => ({
            sku: r.sku.trim(),
            size: r.size.trim(),
            color: r.color.trim(),
            model: r.model.trim(),
            initial_stock: Number(r.initial_stock ?? 0),
            low_stock_threshold:
              r.low_stock_threshold === null || (r.low_stock_threshold as unknown) === ''
                ? null
                : Number(r.low_stock_threshold),
          })),
        })
      : this.api.updateProduct(this.product()!.id, body);
    req.subscribe({
      next: (p) => {
        this.saving.set(false);
        this.form.markAsPristine();
        this.toast.show(this.isNew() ? 'Produit créé.' : 'Modifications enregistrées.');
        if (this.isNew()) {
          this.saved = true;
          this.router.navigate(['/admin/products', p.id], { replaceUrl: true });
        } else {
          this.product.set({ ...this.product()!, ...p });
        }
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        this.saveError.set(e);
        this.serverErrors.set(
          Object.fromEntries(
            Object.entries(e.fieldErrors()).map(([k, m]) => [k.split('[')[0], m[0]]),
          ),
        );
      },
    });
  }

  protected async toggleActive(): Promise<void> {
    const p = this.product();
    if (!p) return;
    if (p.is_active) {
      const ok = await this.confirm.ask(
        'Désactiver ce produit ?',
        'Il ne sera plus visible ni commandable dans la boutique. Les commandes existantes ne sont pas modifiées.',
        'Désactiver',
        true,
      );
      if (!ok) return;
    }
    this.api.updateProduct(p.id, { is_active: !p.is_active }).subscribe({
      next: (u) => {
        this.product.set({ ...p, ...u });
        this.form.controls.is_active.setValue(u.is_active);
        this.form.controls.is_active.markAsPristine();
        this.toast.show(u.is_active ? 'Produit activé.' : 'Produit désactivé.');
      },
      error: (e: ApiError) => this.toast.show(e.message, 'error'),
    });
  }

  // ---- Stock ---------------------------------------------------------------
  protected openStock(v: AdminVariant): void {
    this.stockError.set(null);
    this.stockForm.reset({ mode: 'set', amount: v.stock_quantity, reason: 'restock', note: '' });
    this.stockTarget.set(v);
    queueMicrotask(() => this.stockDlg()?.nativeElement.showModal());
  }

  protected submitStock(v: AdminVariant): void {
    const f = this.stockForm.getRawValue();
    const amount = Math.trunc(Number(f.amount));
    if (f.mode === 'set' && amount < 0) {
      this.stockError.set(
        new ApiError(400, 'validation_error', 'Le stock ne peut pas être négatif.'),
      );
      return;
    }
    if (f.mode === 'delta' && amount === 0) {
      this.stockError.set(
        new ApiError(400, 'validation_error', 'Indiquez une variation différente de 0.'),
      );
      return;
    }
    const body: StockAdjustment = {
      reason: f.reason,
      note: f.note.trim() || undefined,
      ...(f.mode === 'set' ? { new_quantity: amount } : { delta: amount }),
    };
    this.saving.set(true);
    this.api.adjustStock(v.id, body).subscribe({
      next: () => {
        this.saving.set(false);
        this.stockDlg()?.nativeElement.close();
        this.toast.show('Stock mis à jour.');
        this.loadVariants();
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        this.stockError.set(e);
      },
    });
  }

  // ---- Variantes -------------------------------------------------------------
  protected openVariant(v: AdminVariant | null): void {
    this.variantError.set(null);
    this.variantTarget.set(v);
    this.variantForm.reset({
      sku: v?.sku ?? '',
      size: v?.size ?? '',
      color: v?.color ?? '',
      model: v?.model ?? '',
      price_xof: v?.price_xof ?? null,
      low_stock_threshold: v?.low_stock_threshold ?? null,
      initial_stock: 0,
      is_active: v?.is_active ?? true,
    });
    this.variantOpen.set(true);
    queueMicrotask(() => this.variantDlg()?.nativeElement.showModal());
  }

  protected submitVariant(): void {
    const p = this.product();
    if (!p || this.variantForm.invalid) return;
    const f = this.variantForm.getRawValue();
    const num = (x: unknown) => (x === null || x === '' || x === undefined ? null : Number(x));
    const body = {
      sku: f.sku.trim(),
      size: f.size.trim(),
      color: f.color.trim(),
      model: f.model.trim(),
      price_xof: num(f.price_xof),
      low_stock_threshold: num(f.low_stock_threshold),
      is_active: f.is_active,
    };
    const target = this.variantTarget();
    this.saving.set(true);
    const req = target
      ? this.api.updateVariant(target.id, body)
      : this.api.createVariant(p.id, { ...body, initial_stock: num(f.initial_stock) ?? 0 });
    req.subscribe({
      next: () => {
        this.saving.set(false);
        this.variantDlg()?.nativeElement.close();
        this.toast.show(target ? 'Variante modifiée.' : 'Variante ajoutée.');
        this.loadVariants();
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        this.variantError.set(e);
      },
    });
  }

  // ---- Photos ----------------------------------------------------------------
  protected upload(input: HTMLInputElement, alt: string): void {
    const p = this.product();
    const file = input.files?.[0];
    if (!p || !file) {
      this.toast.show('Choisissez une image.', 'info');
      return;
    }
    if (!IMAGE_TYPES.includes(file.type)) {
      this.toast.show('Format accepté : JPEG, PNG ou WebP.', 'error');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      this.toast.show('Image trop lourde (5 Mo maximum).', 'error');
      return;
    }
    this.uploading.set(true);
    this.api.uploadImage(p.id, file, alt.trim(), this.images().length === 0).subscribe({
      next: (img) => {
        this.uploading.set(false);
        input.value = '';
        this.images.update((list) => [
          ...list.map((i) => (img.is_main ? { ...i, is_main: false } : i)),
          img,
        ]);
        this.toast.show('Photo ajoutée.');
      },
      error: (e: ApiError) => {
        this.uploading.set(false);
        this.toast.show(e.message, 'error');
      },
    });
  }

  protected setMain(img: AdminImage): void {
    this.api.updateImage(img.id, { is_main: true }).subscribe({
      next: () =>
        this.images.update((list) => list.map((i) => ({ ...i, is_main: i.id === img.id }))),
      error: (e: ApiError) => this.toast.show(e.message, 'error'),
    });
  }

  protected async deleteImage(img: AdminImage): Promise<void> {
    if (
      !(await this.confirm.ask(
        'Supprimer cette photo ?',
        'La photo sera retirée de la fiche produit.',
        'Supprimer',
        true,
      ))
    )
      return;
    this.api.deleteImage(img.id).subscribe({
      next: () => {
        this.images.update((list) => list.filter((i) => i.id !== img.id));
        this.toast.show('Photo supprimée.');
      },
      error: (e: ApiError) => this.toast.show(e.message, 'error'),
    });
  }
}
