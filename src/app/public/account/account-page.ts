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
import { Router, RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';
import { ApiError } from '../../core/api/api-error';
import {
  AFFILIATIONS,
  CIVILITIES,
  Civility,
  Customer,
  CustomerAffiliation,
  CustomerAuthService,
} from '../../core/customer/customer-auth';
import { AppConfigService } from '../../core/services/public-api.service';
import { FrDatePipe } from '../../shared/ui/format';
import { PhoneInput, intlPhoneValidator } from '../../shared/ui/phone-input';
import { AddressesPanel } from './addresses-panel';
import { AccountNav } from './history-pages';
import { ToastService } from '../../shared/ui/toast';

type Tab = 'profil' | 'adresses' | 'preferences' | 'securite' | 'donnees';
const TABS: { id: Tab; label: string }[] = [
  { id: 'profil', label: 'Profil' },
  { id: 'adresses', label: 'Adresses' },
  { id: 'preferences', label: 'Préférences' },
  { id: 'securite', label: 'Sécurité' },
  { id: 'donnees', label: 'Mes données' },
];

@Component({
  selector: 'app-account',
  imports: [
    ReactiveFormsModule,
    FormsModule,
    RouterLink,
    FrDatePipe,
    AccountNav,
    PhoneInput,
    AddressesPanel,
  ],
  template: `
    <div class="container page">
      @if (auth.customer(); as c) {
        <div class="row-between head">
          <div>
            <h1>Bonjour {{ c.first_name }}</h1>
            <p class="muted">
              {{ c.email }}
              @if (c.date_joined) {
                — client depuis le {{ c.date_joined | frDate: false }}
              }
            </p>
          </div>
        </div>

        <app-account-nav active="compte" />

        <div class="tabs" role="tablist" aria-label="Rubriques du compte">
          @for (t of tabs; track t.id) {
            <a
              role="tab"
              [routerLink]="[]"
              [queryParams]="{ onglet: t.id === 'profil' ? null : t.id }"
              [attr.aria-selected]="tab() === t.id"
              >{{ t.label }}</a
            >
          }
        </div>

        @switch (tab()) {
          @case ('profil') {
            <form class="panel section" [formGroup]="profile" (ngSubmit)="saveProfile()" novalidate>
              <h2>Coordonnées</h2>
              <p class="small muted">Elles sont préremplies lorsque vous passez une commande.</p>
              <div class="form-grid">
                <div class="field">
                  <label for="civ">Civilité</label>
                  <select id="civ" class="select" formControlName="civility">
                    <option value="">—</option>
                    @for (cv of civilities; track cv.id) {
                      <option [value]="cv.id">{{ cv.label }}</option>
                    }
                  </select>
                </div>
                <div class="field">
                  <label for="fn">Prénom</label>
                  <input
                    id="fn"
                    class="input"
                    formControlName="first_name"
                    autocomplete="given-name"
                    [attr.aria-invalid]="badP('first_name') || null"
                  />
                  @if (badP('first_name')) {
                    <p class="error">{{ server()['first_name'] || 'Indiquez votre prénom.' }}</p>
                  }
                </div>
                <div class="field">
                  <label for="ln">Nom</label>
                  <input
                    id="ln"
                    class="input"
                    formControlName="last_name"
                    autocomplete="family-name"
                    [attr.aria-invalid]="badP('last_name') || null"
                  />
                  @if (badP('last_name')) {
                    <p class="error">{{ server()['last_name'] || 'Indiquez votre nom.' }}</p>
                  }
                </div>
                <app-phone-input
                  inputId="ph"
                  [control]="profile.controls.phone"
                  [showErrors]="submitted()"
                  [serverError]="server()['phone']"
                  hint="Tous les pays sont acceptés."
                />
                <div class="field">
                  <label for="em">Adresse e-mail</label>
                  <input id="em" class="input" [value]="c.email" disabled />
                  <span class="hint">Pour changer d’adresse, contactez la Boutique.</span>
                </div>
              </div>
              <h2 class="mt">Votre lien avec l’INP-HB</h2>
              <p class="small muted">
                Étudiants et personnel peuvent se faire livrer sur le campus, jusqu’en chambre.
              </p>
              <div class="form-grid">
                <div class="field">
                  <label for="aff">Vous êtes</label>
                  <select id="aff" class="input" formControlName="affiliation">
                    @for (a of affiliations; track a.id) {
                      <option [value]="a.id">{{ a.label }}</option>
                    }
                  </select>
                </div>
                @if (profile.controls.affiliation.value !== 'external') {
                  <div class="field">
                    <label for="sn"
                      >Matricule / n° agent <span class="optional">(facultatif)</span></label
                    >
                    <input id="sn" class="input" formControlName="student_number" />
                  </div>
                  <div class="field">
                    <label for="room"
                      >Chambre / bureau habituel <span class="optional">(ex. G72)</span></label
                    >
                    <input
                      id="room"
                      class="input"
                      formControlName="default_room_code"
                      autocomplete="off"
                      [attr.aria-invalid]="!!server()['default_room_code'] || null"
                    />
                    <span class="hint">Proposé par défaut pour vos livraisons sur le campus.</span>
                    @if (server()['default_room_code']) {
                      <p class="error">{{ server()['default_room_code'] }}</p>
                    }
                  </div>
                }
              </div>
              <div class="row">
                <button
                  type="submit"
                  class="btn btn-primary"
                  [disabled]="saving() || profile.pristine"
                >
                  Enregistrer
                </button>
                @if (!profile.pristine) {
                  <button type="button" class="btn btn-ghost" (click)="resetProfile(c)">
                    Annuler
                  </button>
                }
              </div>
            </form>
          }

          @case ('adresses') {
            <app-addresses-panel />
          }
          @case ('preferences') {
            <section class="panel section" aria-labelledby="pref-t">
              <h2 id="pref-t">Retrait</h2>
              <div class="field narrow">
                <label for="pp">Point de retrait préféré</label>
                <select
                  id="pp"
                  class="select"
                  [ngModel]="c.default_pickup_point"
                  (ngModelChange)="savePrefs({ default_pickup_point: $event })"
                >
                  <option [ngValue]="null">Aucun</option>
                  @for (p of pickupPoints(); track p.id) {
                    <option [ngValue]="p.id">{{ p.name }}</option>
                  }
                </select>
              </div>

              <h2 class="mt">Notifications de commande</h2>
              <p class="small muted">
                Comment être prévenu quand votre commande est prête au retrait.
              </p>
              <div class="checks">
                <label class="check"
                  ><input
                    type="checkbox"
                    [ngModel]="c.notification_preferences.email"
                    (ngModelChange)="savePrefs({ notification_preferences: { email: $event } })"
                  />
                  Par e-mail</label
                >
                <label class="check"
                  ><input
                    type="checkbox"
                    [ngModel]="c.notification_preferences.sms"
                    (ngModelChange)="savePrefs({ notification_preferences: { sms: $event } })"
                  />
                  Par SMS</label
                >
                <label class="check"
                  ><input
                    type="checkbox"
                    [ngModel]="c.notification_preferences.whatsapp"
                    (ngModelChange)="savePrefs({ notification_preferences: { whatsapp: $event } })"
                  />
                  Par WhatsApp</label
                >
              </div>
              <p class="small muted">
                Les SMS et messages WhatsApp ne seront envoyés qu’une fois ces canaux mis en service
                par la Boutique.
              </p>

              <h2 class="mt">Informations commerciales</h2>
              <label class="check">
                <input
                  type="checkbox"
                  [ngModel]="c.marketing_consent"
                  (ngModelChange)="savePrefs({ marketing_consent: $event })"
                />
                <span>Recevoir les nouveautés et offres de la Boutique INP-HB</span>
              </label>
              @if (c.marketing_consent && c.marketing_consent_at) {
                <p class="small muted">
                  Accord donné le {{ c.marketing_consent_at | frDate }}. Vous pouvez le retirer à
                  tout moment.
                </p>
              }
            </section>
          }

          @case ('securite') {
            <section class="panel section" aria-labelledby="sec-t">
              <h2 id="sec-t">Mot de passe</h2>
              <p>
                Pour changer de mot de passe, nous vous envoyons un lien de réinitialisation à
                <strong>{{ c.email }}</strong
                >.
              </p>
              @if (resetSent()) {
                <div class="notice notice-success" role="status">
                  <p>{{ resetSent() }}</p>
                </div>
                @if (demoResetPath()) {
                  <p class="notice notice-warn">
                    Mode démonstration :
                    <a [href]="demoResetPath()">ouvrir le lien de réinitialisation</a>
                  </p>
                }
              } @else {
                <button
                  type="button"
                  class="btn btn-secondary"
                  (click)="sendReset(c.email)"
                  [disabled]="saving()"
                >
                  Recevoir le lien
                </button>
              }

              <h2 class="mt">Session</h2>
              <p class="small muted">
                Vous restez connecté sur ce navigateur jusqu’à la déconnexion.
              </p>
              <button type="button" class="btn" (click)="logout()">Se déconnecter</button>
            </section>
          }

          @case ('donnees') {
            <section class="panel section" aria-labelledby="data-t">
              <h2 id="data-t">Télécharger mes données</h2>
              <p>
                Un fichier contenant les informations de votre compte et l’historique de vos
                commandes.
              </p>
              <button
                type="button"
                class="btn btn-secondary"
                (click)="exportData()"
                [disabled]="saving()"
              >
                Télécharger mes données
              </button>
              @if (exportInfo()) {
                <p class="notice mt-s" role="status">{{ exportInfo() }}</p>
              }

              <h2 class="mt danger-t">Supprimer mon compte</h2>
              <p>
                Votre compte et vos préférences sont supprimés. Les commandes déjà passées restent
                connues de la Boutique pour leur gestion, sans être rattachées à un compte.
              </p>
              <button type="button" class="btn btn-danger" (click)="openDelete()">
                Supprimer mon compte
              </button>
              <p class="small muted mt-s">
                Voir aussi <a routerLink="/donnees-personnelles">Vos données sur ce site</a>.
              </p>
            </section>
          }
        }

        <dialog #delDlg class="modal" aria-labelledby="del-t">
          <form class="modal-body" (submit)="$event.preventDefault(); confirmDelete()">
            <h2 id="del-t" class="h2">Supprimer définitivement votre compte ?</h2>
            <p>Cette action est irréversible. Saisissez votre mot de passe pour confirmer.</p>
            <div class="field">
              <label for="delpw">Mot de passe</label>
              <input
                id="delpw"
                class="input"
                type="password"
                name="delpw"
                autocomplete="current-password"
                [(ngModel)]="deletePassword"
                required
              />
            </div>
            @if (deleteError(); as e) {
              <p class="notice notice-error mt-s">
                {{ e.fieldErrors()['password']?.[0] || e.message }}
              </p>
            }
            <div class="modal-actions">
              <button type="button" class="btn" (click)="delDlg.close()">Annuler</button>
              <button type="submit" class="btn btn-danger" [disabled]="!deletePassword || saving()">
                Supprimer mon compte
              </button>
            </div>
          </form>
        </dialog>
      }
    </div>
  `,
  styles: `
    .head {
      margin-bottom: 1rem;
      align-items: flex-end;
    }
    h1 {
      font-size: var(--fs-2xl);
      margin: 0;
    }
    .head p {
      margin: 0.25rem 0 0;
    }
    .tabs {
      display: flex;
      gap: 0.25rem;
      border-bottom: 1px solid var(--line);
      margin-bottom: 1.25rem;
      overflow-x: auto;
    }
    .tabs a {
      padding: 0.75rem 1rem;
      font-weight: 700;
      color: var(--muted);
      text-decoration: none;
      border-bottom: 3px solid transparent;
      margin-bottom: -1px;
      white-space: nowrap;
    }
    .tabs a[aria-selected='true'] {
      color: var(--green);
      border-bottom-color: var(--green);
    }
    .section {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 0.875rem;
      max-width: 760px;
    }
    h2 {
      font-size: var(--fs-lg);
      margin: 0;
    }
    .h2 {
      font-size: var(--fs-xl);
    }
    .mt {
      margin-top: 1rem;
    }
    .mt-s {
      margin-top: 0.5rem;
    }
    .narrow {
      max-width: 360px;
    }
    .checks {
      display: grid;
      gap: 0.5rem;
    }
    .error {
      color: var(--danger);
      font-size: var(--fs-sm);
      font-weight: 600;
      margin: 0;
    }
    .danger-t {
      color: var(--danger);
    }
    p {
      margin: 0;
    }
    @media (max-width: 640px) {
      .tabs {
        margin-inline: -1rem;
        padding-inline: 1rem;
        scrollbar-width: none;
      }
      .tabs a {
        padding-inline: 0.75rem;
      }
    }
  `,
})
export class AccountPage {
  readonly onglet = input<string>();
  protected auth = inject(CustomerAuthService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private fb = inject(FormBuilder);
  private config = inject(AppConfigService);
  private delDlg = viewChild<ElementRef<HTMLDialogElement>>('delDlg');

  protected tabs = TABS;
  protected tab = computed<Tab>(() =>
    TABS.some((t) => t.id === this.onglet()) ? (this.onglet() as Tab) : 'profil',
  );
  protected pickupPoints = computed(() => this.config.current()?.pickup_points ?? []);
  protected saving = signal(false);
  protected server = signal<Record<string, string>>({});
  protected resetSent = signal<string | null>(null);
  protected demoResetPath = signal<string | null>(null);
  protected exportInfo = signal<string | null>(null);
  protected deleteError = signal<ApiError | null>(null);
  protected deletePassword = '';
  protected submitted = signal(false);

  protected profile = this.fb.nonNullable.group({
    civility: ['' as Civility | ''],
    first_name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
    last_name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(80)]],
    phone: ['', [Validators.required, intlPhoneValidator()]],
    affiliation: ['external' as CustomerAffiliation],
    student_number: ['', Validators.maxLength(30)],
    default_room_code: ['', Validators.maxLength(12)],
  });
  protected affiliations = AFFILIATIONS;
  protected civilities = CIVILITIES;

  constructor() {
    this.config.load().subscribe({ error: () => undefined });
    // Le formulaire suit le profil serveur tant que le client ne l'a pas modifié.
    effect(() => {
      const c = this.auth.customer();
      if (c && this.profile.pristine) this.resetProfile(c);
    });
    this.profile.valueChanges.subscribe(() => this.server.set({}));
  }

  protected resetProfile(c: Customer): void {
    this.profile.reset({
      civility: c.civility ?? '',
      first_name: c.first_name,
      last_name: c.last_name,
      phone: c.phone,
      affiliation: c.affiliation ?? 'external',
      student_number: c.student_number ?? '',
      default_room_code: c.default_room_code ?? '',
    });
  }

  protected badP(n: 'first_name' | 'last_name' | 'phone'): boolean {
    const ctl = this.profile.controls[n];
    return !!this.server()[n] || (ctl.invalid && (ctl.touched || this.submitted()));
  }

  protected saveProfile(): void {
    this.submitted.set(true);
    if (this.profile.invalid) return;
    const v = this.profile.getRawValue();
    this.saving.set(true);
    this.auth
      .update({
        ...(v.civility ? { civility: v.civility } : {}),
        first_name: v.first_name.trim(),
        last_name: v.last_name.trim(),
        phone: v.phone.trim(),
        affiliation: v.affiliation,
        student_number: v.affiliation === 'external' ? '' : v.student_number.trim(),
        default_room_code:
          v.affiliation === 'external' ? '' : v.default_room_code.replace(/\s+/g, '').toUpperCase(),
      })
      .subscribe({
        next: (c) => {
          this.saving.set(false);
          this.resetProfile(c);
          this.toast.show('Coordonnées enregistrées.');
        },
        error: (e: ApiError) => {
          this.saving.set(false);
          const f = Object.fromEntries(
            Object.entries(e.fieldErrors()).map(([k, m]) => [k, m.join(' ')]),
          );
          this.server.set(f);
          if (!Object.keys(f).length) this.toast.show(e.message, 'error');
        },
      });
  }

  /** Préférences enregistrées à chaque changement ; en cas de refus, l'affichage revient à l'état serveur. */
  protected savePrefs(
    patch: Partial<Pick<Customer, 'default_pickup_point' | 'marketing_consent'>> & {
      notification_preferences?: Partial<Customer['notification_preferences']>;
    },
  ): void {
    const current = this.auth.customer();
    if (!current) return;
    const body = patch.notification_preferences
      ? {
          ...patch,
          notification_preferences: {
            ...current.notification_preferences,
            ...patch.notification_preferences,
          },
        }
      : patch;
    this.auth.update(body as Parameters<CustomerAuthService['update']>[0]).subscribe({
      next: () => this.toast.show('Préférence enregistrée.'),
      error: (e: ApiError) => {
        this.auth.customer.set({ ...current });
        this.toast.show(e.message, 'error');
      },
    });
  }

  protected sendReset(email: string): void {
    this.saving.set(true);
    this.auth.requestPasswordReset(email).subscribe({
      next: (r) => {
        this.saving.set(false);
        this.resetSent.set(
          `Un lien vous a été envoyé à ${email}. Il est valable pour une durée limitée.`,
        );
        this.demoResetPath.set(
          environment.demoData && r.demo_reset_path?.startsWith('/') ? r.demo_reset_path : null,
        );
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        this.toast.show(e.message, 'error');
      },
    });
  }

  protected logout(): void {
    this.auth.logout().subscribe({
      complete: () => {
        this.toast.show('Vous êtes déconnecté.');
        this.router.navigate(['/']);
      },
    });
  }

  protected exportData(): void {
    this.saving.set(true);
    this.exportInfo.set(null);
    this.auth.exportData().subscribe({
      next: (r) => {
        this.saving.set(false);
        if (r.export) {
          const blob = new Blob([JSON.stringify(r.export, null, 2)], { type: 'application/json' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `mes-donnees-boutique-inphb-${new Date().toISOString().slice(0, 10)}.json`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          this.exportInfo.set('Le fichier a été téléchargé.');
        } else {
          // Export préparé en différé par le serveur.
          this.exportInfo.set(
            r.detail || 'Votre demande est enregistrée : vous recevrez vos données par e-mail.',
          );
        }
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        this.toast.show(e.message, 'error');
      },
    });
  }

  protected openDelete(): void {
    this.deletePassword = '';
    this.deleteError.set(null);
    this.delDlg()?.nativeElement.showModal();
  }

  protected confirmDelete(): void {
    if (!this.deletePassword) return;
    this.saving.set(true);
    this.auth.deleteAccount(this.deletePassword).subscribe({
      next: () => {
        this.saving.set(false);
        this.delDlg()?.nativeElement.close();
        this.toast.show('Votre compte a été supprimé.');
        this.router.navigate(['/']);
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        this.deleteError.set(e);
      },
    });
  }
}
