import { Component, computed, inject, signal } from '@angular/core';
import { ApiError } from '../../core/api/api-error';
import {
  AddressInput,
  CustomerAddress,
  CustomerAuthService,
} from '../../core/customer/customer-auth';
import { AddressForm } from '../../shared/ui/address-form';
import { ConfirmService } from '../../shared/ui/confirm';
import { StateView } from '../../shared/ui/state-view';
import { ToastService } from '../../shared/ui/toast';

const MAX = 10;

/** « Mes adresses » : plusieurs adresses précises, une principale, ajoutables à tout moment. */
@Component({
  selector: 'app-addresses-panel',
  imports: [AddressForm, StateView],
  template: `
    <section class="panel section" aria-labelledby="addr-t">
      <div class="head">
        <div>
          <h2 id="addr-t">Mes adresses</h2>
          <p class="small muted">
            Campus, maison, travail… L’adresse principale est proposée en premier à la commande.
          </p>
        </div>
        @if (editing() === null && (list()?.length ?? 0) < max) {
          <button type="button" class="btn btn-primary btn-sm" (click)="editing.set(0)">
            ＋ Ajouter une adresse
          </button>
        }
      </div>

      @if (editing() === 0) {
        <div class="box">
          <h3 class="h4">Nouvelle adresse</h3>
          <app-address-form
            [allowCampus]="inphb()"
            [busy]="busy()"
            [serverErrors]="server()"
            submitLabel="Ajouter l’adresse"
            (saved)="create($event)"
            (cancelled)="close()"
          />
        </div>
      }

      <app-state
        [loading]="loading()"
        [error]="error()"
        [empty]="!!list() && list()!.length === 0 && editing() === null"
        emptyText="Aucune adresse enregistrée pour l’instant."
        (retry)="load()"
      >
        <button
          empty-action
          type="button"
          class="btn btn-secondary btn-sm"
          (click)="editing.set(0)"
        >
          Ajouter ma première adresse
        </button>
        <ul class="list">
          @for (a of list() ?? []; track a.id) {
            <li class="card" [class.main]="a.is_default">
              @if (editing() === a.id) {
                <h3 class="h4">Modifier « {{ a.label }} »</h3>
                <app-address-form
                  [allowCampus]="inphb() || a.kind === 'campus'"
                  [initial]="a"
                  [busy]="busy()"
                  [serverErrors]="server()"
                  submitLabel="Enregistrer"
                  (saved)="update(a, $event)"
                  (cancelled)="close()"
                />
              } @else {
                <span class="ico" aria-hidden="true">{{ a.kind === 'campus' ? '🎓' : '🏠' }}</span>
                <div class="txt">
                  <strong class="label"
                    >{{ a.label }}
                    @if (a.is_default) {
                      <span class="badge badge-plain badge-green">Principale</span>
                    }
                  </strong>
                  <span>{{ a.summary }}</span>
                  @if (a.recipient_name || a.recipient_phone) {
                    <span class="small muted"
                      >Pour {{ a.recipient_name || 'vous' }}
                      @if (a.recipient_phone) {
                        · <span class="num">{{ a.recipient_phone }}</span>
                      }
                    </span>
                  }
                  @if (a.instructions) {
                    <span class="small muted">« {{ a.instructions }} »</span>
                  }
                </div>
                <div class="act">
                  @if (!a.is_default) {
                    <button
                      type="button"
                      class="link-btn small"
                      [disabled]="busy()"
                      (click)="makeDefault(a)"
                    >
                      Définir principale
                    </button>
                  }
                  <button type="button" class="link-btn small" (click)="editing.set(a.id)">
                    Modifier
                  </button>
                  <button
                    type="button"
                    class="link-btn small danger"
                    [disabled]="busy()"
                    (click)="remove(a)"
                  >
                    Supprimer
                  </button>
                </div>
              }
            </li>
          }
        </ul>
        @if ((list()?.length ?? 0) >= max) {
          <p class="small muted">
            {{ max }} adresses au maximum : supprimez-en une pour en ajouter.
          </p>
        }
      </app-state>
    </section>
  `,
  styles: `
    .head {
      display: flex;
      justify-content: space-between;
      gap: 1rem;
      align-items: flex-start;
      flex-wrap: wrap;
      margin-bottom: 1rem;
    }
    h2 {
      margin: 0 0 0.25rem;
    }
    .box {
      border: 1.5px solid var(--green);
      border-radius: var(--r-md);
      padding: 1rem;
      margin-bottom: 1rem;
      display: grid;
      gap: 0.75rem;
    }
    .list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 0.75rem;
    }
    .card {
      display: flex;
      gap: 0.875rem;
      align-items: flex-start;
      flex-wrap: wrap;
      padding: 1rem;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
    }
    .card:has(app-address-form) {
      display: grid;
      border-color: var(--green);
    }
    .card.main {
      border-color: var(--green);
      background: var(--green-soft);
    }
    .ico {
      font-size: 1.5rem;
      line-height: 1;
    }
    .txt {
      flex: 1;
      min-width: 12rem;
      display: grid;
      gap: 0.125rem;
    }
    .label {
      display: flex;
      gap: 0.5rem;
      align-items: center;
      flex-wrap: wrap;
    }
    .act {
      display: flex;
      gap: 0.875rem;
      flex-wrap: wrap;
    }
    .danger {
      color: var(--danger);
    }
  `,
})
export class AddressesPanel {
  private auth = inject(CustomerAuthService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);

  protected readonly max = MAX;
  protected list = signal<CustomerAddress[] | null>(null);
  protected loading = signal(true);
  protected error = signal<ApiError | null>(null);
  protected busy = signal(false);
  protected server = signal<Record<string, string>>({});
  /** null : rien en cours ; 0 : nouvelle adresse ; id : modification. */
  protected editing = signal<number | null>(null);
  protected inphb = computed(() => {
    const aff = this.auth.customer()?.affiliation;
    return aff === 'student' || aff === 'staff';
  });

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.auth.addresses().subscribe({
      next: (l) => {
        this.list.set(l);
        this.loading.set(false);
      },
      error: (e: ApiError) => {
        this.error.set(e);
        this.loading.set(false);
      },
    });
  }

  protected close(): void {
    this.editing.set(null);
    this.server.set({});
  }

  protected create(body: AddressInput): void {
    this.run(this.auth.addAddress(body), 'Adresse ajoutée.');
  }

  protected update(a: CustomerAddress, body: AddressInput): void {
    this.run(this.auth.updateAddress(a.id, body), 'Adresse mise à jour.');
  }

  protected makeDefault(a: CustomerAddress): void {
    this.run(
      this.auth.updateAddress(a.id, { is_default: true }),
      `« ${a.label} » est votre adresse principale.`,
    );
  }

  protected async remove(a: CustomerAddress): Promise<void> {
    const ok = await this.confirm.ask(
      'Supprimer cette adresse ?',
      `« ${a.label} » ne sera plus proposée à la commande. Les commandes passées ne changent pas.`,
      'Supprimer',
      true,
    );
    if (!ok) return;
    this.busy.set(true);
    this.auth.deleteAddress(a.id).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.show('Adresse supprimée.', 'info');
        this.load();
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        this.toast.show(e.message, 'error');
      },
    });
  }

  private run(obs: ReturnType<CustomerAuthService['addAddress']>, done: string): void {
    this.busy.set(true);
    this.server.set({});
    obs.subscribe({
      next: () => {
        this.busy.set(false);
        this.editing.set(null);
        this.toast.show(done, 'success');
        this.load();
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        const f = e.fieldErrors();
        if (Object.keys(f).length)
          this.server.set(Object.fromEntries(Object.entries(f).map(([k, m]) => [k, m.join(' ')])));
        else this.toast.show(e.message, 'error');
      },
    });
  }
}
