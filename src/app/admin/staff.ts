import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AdminApiService } from '../core/admin/admin-api.service';
import { AdminAuthService } from '../core/admin/admin-auth';
import { ApiError } from '../core/api/api-error';
import { StaffInput, StaffRole, StaffRow } from '../core/models/admin.models';
import { ConfirmService } from '../shared/ui/confirm';
import { FrDatePipe } from '../shared/ui/format';
import { StateView } from '../shared/ui/state-view';
import { ToastService } from '../shared/ui/toast';

type StaffForm = StaffInput & { id?: number; email: string };

/**
 * Personnel & rôles : administrateurs et agents de la Boutique (capacité users.manage).
 * Les livreurs se gèrent dans Livraisons › Livreurs.
 */
@Component({
  selector: 'app-staff-page',
  imports: [FormsModule, RouterLink, StateView, FrDatePipe],
  template: `
    <div class="row-between head">
      <div>
        <h1 class="h1">Personnel & rôles</h1>
        <p class="small muted">
          Administrateurs et agents de la Boutique. Chacun ne voit que les modules de ses rôles. Les
          livreurs se gèrent dans <a routerLink="/admin/livraisons">Livraisons › Livreurs</a>.
        </p>
      </div>
      @if (!editing()) {
        <button type="button" class="btn btn-primary btn-sm" (click)="startCreate()">
          + Ajouter un membre
        </button>
      }
    </div>

    @if (password(); as p) {
      <div class="notice notice-success" role="status">
        <strong>Mot de passe temporaire de {{ p.name }} :</strong>
        <code class="pw">{{ p.value }}</code>
        <p class="small">
          Communiquez-le à la personne : elle le changera à sa première connexion sur
          <strong>/admin</strong>. Il ne sera plus affiché.
        </p>
        <button type="button" class="btn btn-sm" (click)="password.set(null)">J’ai noté</button>
      </div>
    }

    @if (editing(); as f) {
      <form class="panel form" (ngSubmit)="save()">
        <h2 class="h2">
          {{ f.id ? 'Modifier ' + f.first_name + ' ' + f.last_name : 'Nouveau membre' }}
        </h2>
        <div class="form-grid">
          <div class="field">
            <label for="s-fn">Prénom</label>
            <input id="s-fn" class="input" name="fn" [(ngModel)]="f.first_name" required />
          </div>
          <div class="field">
            <label for="s-ln">Nom</label>
            <input id="s-ln" class="input" name="ln" [(ngModel)]="f.last_name" required />
          </div>
          <div class="field">
            <label for="s-em">E-mail (identifiant de connexion)</label>
            <input
              id="s-em"
              class="input"
              type="email"
              name="em"
              [(ngModel)]="f.email"
              [disabled]="!!f.id"
              required
            />
          </div>
          <div class="field">
            <label for="s-ph">Téléphone <span class="optional">(facultatif)</span></label>
            <input id="s-ph" class="input" type="tel" name="ph" [(ngModel)]="f.phone" />
          </div>
        </div>
        <fieldset class="roles">
          <legend>Rôles</legend>
          @for (r of roles(); track r.code) {
            <label class="role" [class.on]="f.roles.includes(r.code)">
              <input
                type="checkbox"
                [name]="'r-' + r.code"
                [checked]="f.roles.includes(r.code)"
                (change)="toggleRole(f, r.code)"
              />
              <span>
                <strong>{{ r.label }}</strong>
                <span class="small muted d">{{ r.description }}</span>
              </span>
            </label>
          }
        </fieldset>
        @if (preview(f).length) {
          <p class="small"><strong>Il pourra :</strong> {{ preview(f).join(' · ') }}</p>
        }
        @if (formError(); as e) {
          <div class="notice notice-error" role="alert">
            <p>{{ e.message }}</p>
            @for (m of fieldMessages(e); track m) {
              <p class="small">{{ m }}</p>
            }
          </div>
        }
        <div class="row">
          <button type="submit" class="btn btn-primary" [disabled]="busy() || !f.roles.length">
            Enregistrer
          </button>
          <button type="button" class="btn btn-ghost" (click)="editing.set(null)">Annuler</button>
        </div>
      </form>
    }

    <app-state
      [loading]="!rows() && loading()"
      [error]="rows() ? null : error()"
      [empty]="rows()?.length === 0"
      emptyText="Aucun membre du personnel."
      (retry)="load()"
    >
      <div class="table-wrap">
        <table class="table fiches">
          <thead>
            <tr>
              <th>Membre</th>
              <th>Rôles</th>
              <th>État</th>
              <th>Dernière connexion</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (r of rows() ?? []; track r.id) {
              <tr [class.dim]="!r.is_active">
                <td data-label="Membre">
                  <strong>{{ r.first_name }} {{ r.last_name }}</strong>
                  @if (r.id === me()) {
                    <span class="badge">Vous</span>
                  }
                  <span class="small muted d"
                    >{{ r.email }}{{ r.phone ? ' · ' + r.phone : '' }}</span
                  >
                </td>
                <td class="small large" data-label="Rôles">
                  @if (r.is_superuser) {
                    <span class="badge badge-green">Super-utilisateur</span>
                  }
                  {{ r.role_labels.join(', ') || (r.is_superuser ? '' : 'Aucun rôle') }}
                </td>
                <td data-label="État">
                  <span
                    class="badge"
                    [class.badge-green]="r.is_active"
                    [class.badge-red]="!r.is_active"
                  >
                    {{ r.is_active ? 'Actif' : 'Désactivé' }}
                  </span>
                  @if (r.must_change_password && r.is_active) {
                    <span class="small muted d">Mot de passe temporaire</span>
                  }
                </td>
                <td class="small nowrap" data-label="Dernière connexion">
                  {{ r.last_login ? (r.last_login | frDate) : 'Jamais' }}
                </td>
                <td class="act nowrap r">
                  @if (editable(r)) {
                    <button type="button" class="link-btn small" (click)="startEdit(r)">
                      Modifier
                    </button>
                    @if (r.id !== me()) {
                      ·
                      <button type="button" class="link-btn small" (click)="toggleActive(r)">
                        {{ r.is_active ? 'Désactiver' : 'Réactiver' }}
                      </button>
                      ·
                      <button type="button" class="link-btn small" (click)="resetPassword(r)">
                        Mot de passe
                      </button>
                    }
                  } @else {
                    <span class="small muted">Protégé</span>
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </app-state>

    <section class="panel matrix" aria-labelledby="m-t">
      <h2 id="m-t" class="h2">Ce que chaque rôle permet</h2>
      <div class="cards">
        @for (r of roles(); track r.code) {
          <article class="card">
            <h3>{{ r.label }}</h3>
            <p class="small muted">{{ r.description }}</p>
            <ul class="small">
              @for (c of r.capabilities; track c.code) {
                <li>{{ c.label }}</li>
              }
            </ul>
          </article>
        }
        <article class="card">
          <h3>Livreur</h3>
          <p class="small muted">
            Voit uniquement « Mes livraisons » : file d’attente de ses zones, prise en charge et
            remise avec le code du client. Se crée dans Livraisons › Livreurs.
          </p>
        </article>
      </div>
    </section>
  `,
  styles: `
    .head {
      align-items: flex-start;
      gap: 1rem;
      margin-bottom: 1rem;
    }
    .h1 {
      font-size: var(--fs-2xl);
      margin: 0;
    }
    .h2 {
      font-size: var(--fs-lg);
      margin: 0 0 0.75rem;
    }
    .form {
      margin-bottom: 1rem;
    }
    .roles {
      border: 0;
      padding: 0;
      margin: 0.75rem 0;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr));
      gap: 0.5rem;
    }
    .roles legend {
      font-weight: 700;
      margin-bottom: 0.5rem;
    }
    .role {
      display: flex;
      gap: 0.5rem;
      align-items: flex-start;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      padding: 0.625rem 0.75rem;
      cursor: pointer;
      background: var(--white);
    }
    .role.on {
      border-color: var(--green);
      background: #f1f8f3;
    }
    .role input {
      margin-top: 0.2rem;
    }
    .d {
      display: block;
    }
    .pw {
      font-size: var(--fs-lg);
      font-weight: 600;
      margin: 0 0.5rem;
      user-select: all;
    }
    .dim {
      opacity: 0.6;
    }
    .r {
      text-align: right;
    }
    .nowrap {
      white-space: nowrap;
    }
    .matrix {
      margin-top: 1.5rem;
    }
    .cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr));
      gap: 0.75rem;
    }
    .card {
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      padding: 0.75rem;
      background: var(--white);
    }
    .card h3 {
      font-size: var(--fs-md);
      margin: 0 0 0.25rem;
    }
    .card ul {
      margin: 0.5rem 0 0;
      padding-left: 1.1rem;
    }
  `,
})
export class StaffPage {
  private api = inject(AdminApiService);
  private auth = inject(AdminAuthService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);

  protected rows = signal<StaffRow[] | null>(null);
  protected roles = signal<StaffRole[]>([]);
  protected loading = signal(false);
  protected error = signal<ApiError | null>(null);
  protected busy = signal(false);
  protected editing = signal<StaffForm | null>(null);
  protected formError = signal<ApiError | null>(null);
  protected password = signal<{ name: string; value: string } | null>(null);
  protected me = computed(() => this.auth.user()?.id);
  private isRoot = computed(() => this.auth.user()?.is_superuser === true);

  constructor() {
    this.load();
    this.api.staffRoles().subscribe({ next: (r) => this.roles.set(r) });
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.staff().subscribe({
      next: (rows) => {
        this.rows.set(rows);
        this.loading.set(false);
      },
      error: (e: ApiError) => {
        this.error.set(e);
        this.loading.set(false);
      },
    });
  }

  protected editable(r: StaffRow): boolean {
    return !r.is_superuser || this.isRoot();
  }

  protected preview(f: StaffForm): string[] {
    const labels = new Map<string, string>();
    for (const role of this.roles())
      if (f.roles.includes(role.code))
        for (const c of role.capabilities) labels.set(c.code, c.label);
    return [...labels.values()];
  }

  protected toggleRole(f: StaffForm, code: string): void {
    const roles = f.roles.includes(code) ? f.roles.filter((r) => r !== code) : [...f.roles, code];
    this.editing.set({ ...f, roles });
  }

  protected startCreate(): void {
    this.formError.set(null);
    this.editing.set({ email: '', first_name: '', last_name: '', phone: '', roles: [] });
  }

  protected startEdit(r: StaffRow): void {
    this.formError.set(null);
    this.editing.set({
      id: r.id,
      email: r.email,
      first_name: r.first_name,
      last_name: r.last_name,
      phone: r.phone,
      roles: [...r.roles],
    });
  }

  protected fieldMessages(e: ApiError): string[] {
    return Object.values(e.fieldErrors()).flat();
  }

  protected save(): void {
    const f = this.editing();
    if (!f) return;
    this.busy.set(true);
    this.formError.set(null);
    const { id, email, ...body } = f;
    const request = id ? this.api.updateStaff(id, body) : this.api.createStaff({ ...body, email });
    request.subscribe({
      next: (r) => {
        this.busy.set(false);
        this.editing.set(null);
        if (r.temporary_password)
          this.password.set({
            name: `${r.first_name} ${r.last_name}`,
            value: r.temporary_password,
          });
        this.toast.show(id ? 'Membre mis à jour.' : 'Membre ajouté.');
        this.load();
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        this.formError.set(e);
      },
    });
  }

  protected async toggleActive(r: StaffRow): Promise<void> {
    const name = `${r.first_name} ${r.last_name}`;
    if (r.is_active) {
      const ok = await this.confirm.ask(
        `Désactiver ${name} ?`,
        'Ses sessions ouvertes sont fermées et il ne pourra plus se connecter. Vous pourrez le réactiver.',
        'Désactiver',
        true,
      );
      if (!ok) return;
    }
    this.api.updateStaff(r.id, { is_active: !r.is_active }).subscribe({
      next: () => {
        this.toast.show(r.is_active ? 'Compte désactivé.' : 'Compte réactivé.');
        this.load();
      },
      error: (e: ApiError) => this.toast.show(e.message, 'error'),
    });
  }

  protected async resetPassword(r: StaffRow): Promise<void> {
    const name = `${r.first_name} ${r.last_name}`;
    const ok = await this.confirm.ask(
      'Nouveau mot de passe temporaire ?',
      `L’ancien mot de passe de ${name} ne fonctionnera plus et ses sessions seront fermées.`,
      'Générer',
    );
    if (!ok) return;
    this.api.resetStaffPassword(r.id).subscribe({
      next: (row) => this.password.set({ name, value: row.temporary_password ?? '' }),
      error: (e: ApiError) => this.toast.show(e.message, 'error'),
    });
  }
}
