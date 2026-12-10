import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AdminApiService } from '../core/admin/admin-api.service';
import { AdminAuthService } from '../core/admin/admin-auth';
import { ApiError } from '../core/api/api-error';
import { AdminBox, AdminProduct, AdminQrCode, QrHistoryEntry } from '../core/models/admin.models';
import { ConfirmService } from '../shared/ui/confirm';
import { FrDatePipe } from '../shared/ui/format';
import { StateView } from '../shared/ui/state-view';
import { Thumb } from '../shared/ui/thumb';
import { ToastService } from '../shared/ui/toast';

const HISTORY_LABELS: Record<string, string> = {
  'qr.create': 'Création',
  'qr.deactivate': 'Désactivation',
  'qr.activate': 'Réactivation',
  'qr.regenerate': 'Régénération',
  'qr.reassign': 'Réaffectation',
};

@Component({
  selector: 'app-admin-box-detail',
  imports: [RouterLink, ReactiveFormsModule, FormsModule, StateView, FrDatePipe, Thumb],
  template: `
    <p class="small"><a routerLink="/admin/boxes">← Boxes & QR</a></p>
    <app-state [loading]="loading()" [error]="error()" (retry)="load()">
      @if (box(); as b) {
        <div class="row-between head">
          <div>
            <h1 class="h1 num">{{ b.code }}</h1>
            <p class="muted">{{ b.label }} — {{ b.site }}</p>
          </div>
          @if (b.is_active) {
            <span class="badge badge-green">Active</span>
          } @else {
            <span class="badge badge-grey">Inactive : ses QR ne s’ouvrent plus</span>
          }
        </div>

        <section class="panel own" aria-labelledby="own-t">
          @if (boxQr(); as q) {
            <div class="own-img" [class.off]="!q.is_active || !b.is_active">
              @if (boxQrUrl()) {
                <img [src]="boxQrUrl()" [alt]="'QR code de la box ' + b.code" />
              } @else if (q.is_active) {
                <span class="spinner" aria-hidden="true"></span>
              } @else {
                <span class="small muted">QR désactivé</span>
              }
            </div>
            <div class="own-info">
              <div class="row">
                <h2 id="own-t" class="h2">QR code de la box</h2>
                @if (q.is_active && b.is_active) {
                  <span class="badge badge-green">Actif</span>
                } @else {
                  <span class="badge badge-grey">Inactif</span>
                }
              </div>
              <p class="small">
                À poser sur la vitrine. Une fois scanné, il ouvre la boutique, dans l’application si
                elle est installée, sinon sur le site. Chaque scan est compté pour cette box.
              </p>
              <p class="scans">
                <strong class="num">{{ q.scans_count }}</strong>
                {{ q.scans_count > 1 ? 'scans' : 'scan' }}
              </p>
              <p class="small muted addr">
                {{ q.public_url }}
                <button type="button" class="link-btn small" (click)="copy(q.public_url)">
                  Copier
                </button>
              </p>
              <div class="own-actions">
                @if (q.is_active) {
                  <button type="button" class="btn btn-primary btn-sm" (click)="download(q, 'png')">
                    Télécharger PNG
                  </button>
                  <button
                    type="button"
                    class="btn btn-secondary btn-sm"
                    (click)="download(q, 'svg')"
                  >
                    Télécharger SVG
                  </button>
                }
                <button type="button" class="btn btn-ghost btn-sm" (click)="showHistory(q)">
                  Historique
                </button>
                @if (auth.can('boxes.manage')) {
                  @if (q.is_active) {
                    <button type="button" class="btn btn-ghost btn-sm" (click)="regenerate(q)">
                      Régénérer
                    </button>
                    <button type="button" class="btn btn-danger btn-sm" (click)="deactivate(q)">
                      Désactiver
                    </button>
                  } @else {
                    <button type="button" class="btn btn-sm" (click)="activate(q)">
                      Réactiver
                    </button>
                  }
                }
              </div>
            </div>
          } @else if (!qrLoading() && !qrError()) {
            <div class="own-info">
              <h2 id="own-t" class="h2">QR code de la box</h2>
              <p class="small">Cette box n’a pas encore son propre QR code.</p>
              @if (auth.can('boxes.manage')) {
                <button
                  type="button"
                  class="btn btn-primary btn-sm"
                  [disabled]="busy()"
                  (click)="createBoxQr()"
                >
                  Créer le QR de la box
                </button>
              }
            </div>
          } @else {
            <p class="small muted">Chargement du QR de la box…</p>
          }
        </section>

        <div class="layout">
          <section class="panel">
            <div class="row-between">
              <h2 class="h2">QR codes des articles exposés</h2>
            </div>
            <app-state
              [loading]="qrLoading()"
              [error]="qrError()"
              [empty]="articleQrs().length === 0"
              emptyText="Aucun article exposé dans cette box. Associez un produit pour en créer un."
              (retry)="loadQrs()"
            >
              <div class="table-wrap">
                <table class="table fiches">
                  <thead>
                    <tr>
                      <th>Produit</th>
                      <th>Code</th>
                      <th>Adresse du QR</th>
                      <th class="r">Scans</th>
                      <th>État</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (q of articleQrs(); track q.id) {
                      <tr [class.inactive]="!q.is_active">
                        <td data-label="Produit">
                          <span class="prod">
                            <app-thumb
                              [src]="q.product?.thumbnail_url"
                              [alt]="targetName(q)"
                              [size]="44"
                            />
                            <strong>{{ targetName(q) }}</strong>
                          </span>
                        </td>
                        <td class="num" data-label="Code">{{ q.code }}</td>
                        <td class="url large" data-label="Adresse du QR">
                          <span class="small">{{ q.public_url }}</span>
                          <button type="button" class="link-btn small" (click)="copy(q.public_url)">
                            Copier
                          </button>
                        </td>
                        <td class="r num" data-label="Scans">{{ q.scans_count }}</td>
                        <td data-label="État">
                          @if (q.is_active) {
                            <span class="badge badge-green">Actif</span>
                          } @else if (q.replaced_by) {
                            <span class="badge badge-grey">Remplacé</span>
                          } @else {
                            <span class="badge badge-grey">Désactivé</span>
                          }
                        </td>
                        <td class="act r nowrap">
                          <button type="button" class="btn btn-sm" (click)="showImage(q)">
                            Voir le QR
                          </button>
                          <button
                            type="button"
                            class="btn btn-sm btn-ghost"
                            (click)="showHistory(q)"
                          >
                            Historique
                          </button>
                          @if (auth.can('boxes.manage')) {
                            @if (q.is_active) {
                              @if (q.product) {
                                <button
                                  type="button"
                                  class="btn btn-sm btn-ghost"
                                  (click)="openReassign(q)"
                                >
                                  Réaffecter
                                </button>
                              }
                              <button
                                type="button"
                                class="btn btn-sm btn-ghost"
                                (click)="regenerate(q)"
                              >
                                Régénérer
                              </button>
                              <button
                                type="button"
                                class="btn btn-sm btn-danger"
                                (click)="deactivate(q)"
                              >
                                Désactiver
                              </button>
                            } @else if (!q.replaced_by) {
                              <button type="button" class="btn btn-sm" (click)="activate(q)">
                                Réactiver
                              </button>
                            }
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </app-state>

            @if (auth.can('boxes.manage')) {
              <form class="add" (submit)="$event.preventDefault(); createQr()">
                <div class="field grow">
                  <label for="np">Exposer un produit dans cette box</label>
                  <select id="np" class="select" name="np" [(ngModel)]="newProductId">
                    <option [ngValue]="null">Choisir un produit…</option>
                    @for (p of products(); track p.id) {
                      <option [ngValue]="p.id">{{ p.name }} ({{ p.reference }})</option>
                    }
                  </select>
                </div>
                <div class="field grow">
                  <label for="nn"
                    >Note <span class="optional">(emplacement dans la vitrine)</span></label
                  >
                  <input id="nn" class="input" name="nn" [(ngModel)]="newNote" maxlength="255" />
                </div>
                <button type="submit" class="btn btn-primary" [disabled]="!newProductId || busy()">
                  Créer le QR
                </button>
              </form>
              @if (createError(); as e) {
                <p class="notice notice-error">
                  {{
                    e.code === 'qr_conflict'
                      ? 'Ce produit a déjà un QR actif dans cette box.'
                      : e.message
                  }}
                </p>
              }
            }
          </section>

          <form class="panel edit" [formGroup]="form" (ngSubmit)="saveBox()">
            <h2 class="h2">Informations</h2>
            <div class="field">
              <label for="el">Libellé</label><input id="el" class="input" formControlName="label" />
            </div>
            <div class="field">
              <label for="es">Site</label><input id="es" class="input" formControlName="site" />
            </div>
            <div class="field">
              <label for="ed">Emplacement précis</label
              ><input id="ed" class="input" formControlName="location_details" />
            </div>
            <div class="field">
              <label for="en">Notes internes</label
              ><textarea id="en" class="textarea" rows="3" formControlName="notes"></textarea>
            </div>
            @if (auth.can('boxes.manage')) {
              <button
                type="submit"
                class="btn btn-secondary"
                [disabled]="form.pristine || form.invalid || busy()"
              >
                Enregistrer
              </button>
            }
          </form>
        </div>
      }
    </app-state>

    <dialog #imgDlg class="modal" aria-labelledby="qi" (close)="closeImage()">
      @if (imageQr(); as q) {
        <div class="modal-body center">
          <h2 id="qi" class="h2">{{ targetName(q) }} — {{ q.box.code }}</h2>
          @if (imageUrl()) {
            <img [src]="imageUrl()" [alt]="'QR code ' + q.code" class="qr" />
          } @else if (imageError()) {
            <p class="notice notice-error">{{ imageError()!.message }}</p>
          } @else {
            <p class="row muted">
              <span class="spinner"></span> Génération de l’image par le serveur…
            </p>
          }
          <p class="small num">{{ q.public_url }}</p>
          <p class="small muted">
            Image générée par l’API : elle encode l’adresse ci-dessus, reconnue par le système.
          </p>
          <div class="modal-actions">
            <button type="button" class="btn" (click)="imgDlg.close()">Fermer</button>
            <button type="button" class="btn btn-secondary" (click)="download(q, 'svg')">
              Télécharger SVG
            </button>
            <button type="button" class="btn btn-primary" (click)="download(q, 'png')">
              Télécharger PNG
            </button>
          </div>
        </div>
      }
    </dialog>

    <dialog #histDlg class="modal" aria-labelledby="qh">
      <div class="modal-body">
        <h2 id="qh" class="h2">Historique du QR</h2>
        @if (historyError()) {
          <p class="notice notice-error">{{ historyError()!.message }}</p>
        }
        <ol class="hist">
          @for (h of history(); track $index) {
            <li>
              <strong>{{ historyLabel(h.action) }}</strong>
              <span class="small muted"
                >{{ h.created_at | frDate }}
                @if (h.actor_email) {
                  — {{ h.actor_email }}
                }
              </span>
            </li>
          } @empty {
            @if (!historyError()) {
              <li class="muted small">Aucune opération enregistrée.</li>
            }
          }
        </ol>
        <div class="modal-actions">
          <button type="button" class="btn" (click)="histDlg.close()">Fermer</button>
        </div>
      </div>
    </dialog>

    <dialog #reDlg class="modal" aria-labelledby="qr-re">
      @if (reassignQr(); as q) {
        <form class="modal-body" (submit)="$event.preventDefault(); submitReassign(q)">
          <h2 id="qr-re" class="h2">Réaffecter le QR {{ q.code }}</h2>
          <p class="small">
            Le code imprimé ne change pas : seule sa destination change. Les scans passés restent
            attribués à l’ancienne destination.
          </p>
          <div class="field">
            <label for="rb">Box</label>
            <select id="rb" class="select" name="rb" [(ngModel)]="reBoxId">
              @for (b of allBoxes(); track b.id) {
                <option [ngValue]="b.id">{{ b.code }} — {{ b.label }}</option>
              }
            </select>
          </div>
          <div class="field mt">
            <label for="rp">Produit</label>
            <select id="rp" class="select" name="rp" [(ngModel)]="reProductId">
              @for (p of products(); track p.id) {
                <option [ngValue]="p.id">{{ p.name }}</option>
              }
            </select>
          </div>
          @if (reError(); as e) {
            <p class="notice notice-error mt">
              {{
                e.code === 'qr_conflict'
                  ? 'Un QR actif existe déjà pour ce couple box–produit.'
                  : e.message
              }}
            </p>
          }
          <div class="modal-actions">
            <button type="button" class="btn" (click)="reDlg.close()">Annuler</button>
            <button type="submit" class="btn btn-primary" [disabled]="busy()">Réaffecter</button>
          </div>
        </form>
      }
    </dialog>
  `,
  styles: `
    .prod {
      display: flex;
      gap: 0.625rem;
      align-items: center;
    }
    .head {
      margin-bottom: 1rem;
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
    .own {
      display: flex;
      flex-wrap: wrap;
      gap: 1.5rem;
      align-items: center;
      margin-bottom: 1.25rem;
    }
    .own-img {
      flex: none;
      display: grid;
      place-items: center;
      width: 180px;
      height: 180px;
      padding: 0.5rem;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--white);
    }
    .own-img img {
      width: 100%;
      image-rendering: pixelated;
    }
    .own-img.off img {
      opacity: 0.3;
    }
    .own-info {
      flex: 1;
      min-width: min(100%, 280px);
      display: grid;
      gap: 0.5rem;
      justify-items: start;
    }
    .own-info .h2,
    .own-info p {
      margin: 0;
    }
    .scans strong {
      font-size: var(--fs-xl);
    }
    .addr {
      overflow-wrap: anywhere;
    }
    .own-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 280px;
      gap: 1.25rem;
      align-items: start;
    }
    .edit {
      display: grid;
      gap: 0.875rem;
    }
    .url {
      max-width: 260px;
    }
    .url .small {
      display: block;
      overflow-wrap: anywhere;
    }
    tr.inactive td {
      color: var(--muted);
    }
    .add {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
      align-items: flex-end;
      margin-top: 1rem;
    }
    .grow {
      flex: 1;
      min-width: 200px;
    }
    .center {
      text-align: center;
    }
    .qr {
      width: min(320px, 100%);
      margin: 1rem auto;
      image-rendering: pixelated;
      border: 1px solid var(--line);
    }
    .hist {
      list-style: none;
      padding: 0;
      margin: 0;
      display: grid;
      gap: 0.5rem;
    }
    .hist li {
      padding-left: 0.75rem;
      border-left: 2px solid var(--green);
    }
    .mt {
      margin-top: 1rem;
    }
    @media (max-width: 1500px) {
      .layout {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class BoxDetailPage {
  readonly id = input.required<string>();
  private api = inject(AdminApiService);
  protected auth = inject(AdminAuthService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);
  private fb = inject(FormBuilder);
  private imgDlg = viewChild<ElementRef<HTMLDialogElement>>('imgDlg');
  private histDlg = viewChild<ElementRef<HTMLDialogElement>>('histDlg');
  private reDlg = viewChild<ElementRef<HTMLDialogElement>>('reDlg');

  protected box = signal<AdminBox | null>(null);
  protected loading = signal(true);
  protected error = signal<ApiError | null>(null);
  protected qrs = signal<AdminQrCode[]>([]);
  /** QR propre à la box (actif en priorité) ; les anciens, remplacés, restent dans le tableau. */
  protected boxQr = computed(
    () => this.qrs().find((q) => q.kind === 'box' && !q.replaced_by) ?? null,
  );
  protected articleQrs = computed(() => this.qrs().filter((q) => q.id !== this.boxQr()?.id));
  protected boxQrUrl = signal<string | null>(null);
  protected qrLoading = signal(true);
  protected qrError = signal<ApiError | null>(null);
  protected products = signal<AdminProduct[]>([]);
  protected allBoxes = signal<AdminBox[]>([]);
  protected busy = signal(false);
  protected createError = signal<ApiError | null>(null);
  protected newProductId: number | null = null;
  protected newNote = '';

  protected imageQr = signal<AdminQrCode | null>(null);
  protected imageUrl = signal<string | null>(null);
  protected imageError = signal<ApiError | null>(null);
  protected history = signal<QrHistoryEntry[]>([]);
  protected historyError = signal<ApiError | null>(null);
  protected reassignQr = signal<AdminQrCode | null>(null);
  protected reError = signal<ApiError | null>(null);
  protected reBoxId: number | null = null;
  protected reProductId: number | null = null;

  protected form = this.fb.nonNullable.group({
    label: ['', [Validators.required, Validators.maxLength(120)]],
    site: ['', Validators.maxLength(80)],
    location_details: ['', Validators.maxLength(255)],
    notes: [''],
  });

  constructor() {
    // Le serveur refuse l'image d'un QR désactivé : elle ne doit pas être imprimée.
    const image = computed(() => (this.boxQr()?.is_active ? this.boxQr()!.image_png_url : null));
    effect((onCleanup) => {
      const src = image();
      if (!src) return;
      let url: string | null = null;
      const sub = this.api.qrImage(src).subscribe({
        next: (blob) => this.boxQrUrl.set((url = URL.createObjectURL(blob))),
        error: (e: ApiError) => this.toast.show(e.message, 'error'),
      });
      onCleanup(() => {
        sub.unsubscribe();
        this.boxQrUrl.set(null);
        if (url) URL.revokeObjectURL(url);
      });
    });
  }

  protected targetName(q: AdminQrCode): string {
    return q.product?.name ?? 'QR de la box';
  }

  ngOnInit(): void {
    this.load();
    this.api
      .products({ is_active: true, page_size: 100, ordering: 'name' })
      .subscribe({ next: (r) => this.products.set(r.results), error: () => this.products.set([]) });
    this.api
      .boxes()
      .subscribe({ next: (b) => this.allBoxes.set(b), error: () => this.allBoxes.set([]) });
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.box(Number(this.id())).subscribe({
      next: (b) => {
        this.box.set(b);
        this.form.reset({
          label: b.label,
          site: b.site,
          location_details: b.location_details,
          notes: b.notes ?? '',
        });
        if (!this.auth.can('boxes.manage')) this.form.disable();
        this.loading.set(false);
        this.loadQrs();
      },
      error: (e: ApiError) => {
        this.error.set(e);
        this.loading.set(false);
      },
    });
  }

  loadQrs(): void {
    this.qrLoading.set(true);
    this.qrError.set(null);
    this.api.boxQrCodes(Number(this.id())).subscribe({
      next: (q) => {
        this.qrs.set(q.sort((a, b) => Number(b.is_active) - Number(a.is_active)));
        this.qrLoading.set(false);
      },
      error: (e: ApiError) => {
        this.qrError.set(e);
        this.qrLoading.set(false);
      },
    });
  }

  protected saveBox(): void {
    const b = this.box();
    if (!b) return;
    this.busy.set(true);
    this.api.updateBox(b.id, this.form.getRawValue()).subscribe({
      next: (u) => {
        this.busy.set(false);
        this.box.set({ ...b, ...u });
        this.form.markAsPristine();
        this.toast.show('Box mise à jour.');
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        this.toast.show(e.message, 'error');
      },
    });
  }

  protected createQr(): void {
    const b = this.box();
    if (!b || !this.newProductId) return;
    this.busy.set(true);
    this.createError.set(null);
    this.api
      .createQr({
        box_id: b.id,
        product_id: this.newProductId,
        note: this.newNote.trim() || undefined,
      })
      .subscribe({
        next: (q) => {
          this.busy.set(false);
          this.newProductId = null;
          this.newNote = '';
          this.qrs.update((list) => [q, ...list]);
          this.toast.show(`QR ${q.code} créé.`);
        },
        error: (e: ApiError) => {
          this.busy.set(false);
          this.createError.set(e);
        },
      });
  }

  protected createBoxQr(): void {
    const b = this.box();
    if (!b) return;
    this.busy.set(true);
    this.api.createQr({ box_id: b.id }).subscribe({
      next: (q) => {
        this.busy.set(false);
        this.qrs.update((list) => [q, ...list]);
        this.toast.show('QR de la box créé.');
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        this.toast.show(e.message, 'error');
      },
    });
  }

  private replace(updated: AdminQrCode): void {
    this.qrs.update((list) => list.map((q) => (q.id === updated.id ? updated : q)));
  }

  protected async deactivate(q: AdminQrCode): Promise<void> {
    if (
      !(await this.confirm.ask(
        'Désactiver ce QR ?',
        'Le scanner affichera « QR code inactif ». Vous pourrez le réactiver plus tard.',
        'Désactiver',
        true,
      ))
    )
      return;
    this.api.qrAction(q.id, 'deactivate').subscribe({
      next: (u) => (this.replace(u), this.toast.show('QR désactivé.')),
      error: (e: ApiError) => this.toast.show(e.message, 'error'),
    });
  }

  protected activate(q: AdminQrCode): void {
    this.api.qrAction(q.id, 'activate').subscribe({
      next: (u) => (this.replace(u), this.toast.show('QR réactivé.')),
      error: (e: ApiError) =>
        this.toast.show(
          e.code === 'qr_conflict'
            ? 'Un autre QR équivalent est déjà actif dans cette box.'
            : e.message,
          'error',
        ),
    });
  }

  protected async regenerate(q: AdminQrCode): Promise<void> {
    if (
      !(await this.confirm.ask(
        'Régénérer ce QR ?',
        'Un nouveau code sera créé et l’étiquette actuelle ne fonctionnera plus : il faudra imprimer et poser la nouvelle.',
        'Régénérer',
        true,
      ))
    )
      return;
    this.api.qrAction(q.id, 'regenerate').subscribe({
      next: (u) => {
        this.toast.show(`Nouveau code : ${u.code}. Pensez à imprimer la nouvelle étiquette.`);
        this.loadQrs();
      },
      error: (e: ApiError) => this.toast.show(e.message, 'error'),
    });
  }

  protected openReassign(q: AdminQrCode): void {
    this.reError.set(null);
    this.reBoxId = q.box.id;
    this.reProductId = q.product?.id ?? null;
    this.reassignQr.set(q);
    queueMicrotask(() => this.reDlg()?.nativeElement.showModal());
  }

  protected submitReassign(q: AdminQrCode): void {
    const body: { box_id?: number; product_id?: number } = {};
    if (this.reBoxId && this.reBoxId !== q.box.id) body.box_id = this.reBoxId;
    if (this.reProductId && this.reProductId !== q.product?.id) body.product_id = this.reProductId;
    if (!Object.keys(body).length) {
      this.reDlg()?.nativeElement.close();
      return;
    }
    this.busy.set(true);
    this.api.reassignQr(q.id, body).subscribe({
      next: () => {
        this.busy.set(false);
        this.reDlg()?.nativeElement.close();
        this.toast.show('QR réaffecté.');
        this.loadQrs();
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        this.reError.set(e);
      },
    });
  }

  protected showImage(q: AdminQrCode): void {
    this.closeImage();
    this.imageQr.set(q);
    this.imgDlg()?.nativeElement.showModal();
    this.api.qrImage(q.image_png_url).subscribe({
      next: (blob) => this.imageUrl.set(URL.createObjectURL(blob)),
      error: (e: ApiError) => this.imageError.set(e),
    });
  }

  protected closeImage(): void {
    const url = this.imageUrl();
    if (url) URL.revokeObjectURL(url);
    this.imageUrl.set(null);
    this.imageError.set(null);
  }

  protected download(q: AdminQrCode, format: 'png' | 'svg'): void {
    this.api
      .qrImage(
        format === 'png'
          ? `${q.image_png_url}${q.image_png_url.includes('?') ? '&' : '?'}caption=1`
          : q.image_svg_url,
      )
      .subscribe({
        next: (blob) => {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `QR-${q.box.code}-${q.product?.slug ?? 'boutique'}.${format}`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        },
        error: (e: ApiError) => this.toast.show(e.message, 'error'),
      });
  }

  protected showHistory(q: AdminQrCode): void {
    this.history.set([]);
    this.historyError.set(null);
    this.histDlg()?.nativeElement.showModal();
    this.api.qrHistory(q.id).subscribe({
      next: (h) => this.history.set(h),
      error: (e: ApiError) => this.historyError.set(e),
    });
  }

  protected historyLabel(action: string): string {
    return HISTORY_LABELS[action] ?? action;
  }

  protected copy(text: string): void {
    navigator.clipboard?.writeText(text).then(
      () => this.toast.show('Adresse copiée.'),
      () => this.toast.show('Copie impossible : sélectionnez l’adresse manuellement.', 'error'),
    );
  }
}
