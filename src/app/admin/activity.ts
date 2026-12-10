import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { BehaviorSubject, catchError, combineLatest, of, switchMap, tap } from 'rxjs';
import { AdminApiService } from '../core/admin/admin-api.service';
import { ApiError } from '../core/api/api-error';
import { ActivityEntry, ActivityOptions } from '../core/models/admin.models';
import { Paginated } from '../core/models/api.models';
import { FrDatePipe } from '../shared/ui/format';
import { StateView } from '../shared/ui/state-view';

/** Traçabilité : qui a fait quoi dans l'administration. Les clients n'y figurent pas. */
@Component({
  selector: 'app-admin-activity',
  imports: [StateView, FrDatePipe],
  template: `
    <h1 class="h1">Traçabilité</h1>
    <p class="small muted intro">
      Qui a fait quoi dans l’administration : chaque action du personnel est enregistrée avec son
      auteur, sa date et ce qui a changé. Ce journal ne peut pas être modifié.
    </p>

    <form
      class="filters"
      (submit)="
        $event.preventDefault();
        set({
          search: search.value.trim() || null,
          date_from: from.value || null,
          date_to: to.value || null,
        })
      "
    >
      <div class="field grow">
        <label for="as">Rechercher</label>
        <input
          #search
          id="as"
          class="input"
          type="search"
          placeholder="Produit, commande, personne…"
          [value]="params()['search'] ?? ''"
        />
      </div>
      <div class="field">
        <label for="aa">Personne</label>
        <select id="aa" class="select" (change)="set({ actor: $any($event.target).value || null })">
          <option value="" [selected]="!params()['actor']">Tout le personnel</option>
          @for (a of options().actors; track a.id) {
            <option [value]="a.id" [selected]="params()['actor'] === '' + a.id">
              {{ a.name }}{{ a.role ? ' — ' + a.role : '' }}
            </option>
          }
        </select>
      </div>
      <div class="field">
        <label for="am">Rubrique</label>
        <select
          id="am"
          class="select"
          (change)="set({ module: $any($event.target).value || null })"
        >
          <option value="" [selected]="!params()['module']">Toutes</option>
          @for (m of options().modules; track m) {
            <option [value]="m" [selected]="params()['module'] === m">{{ m }}</option>
          }
        </select>
      </div>
      <div class="field">
        <label for="af">Du</label>
        <input #from id="af" class="input" type="date" [value]="params()['date_from'] ?? ''" />
      </div>
      <div class="field">
        <label for="at">Au</label>
        <input #to id="at" class="input" type="date" [value]="params()['date_to'] ?? ''" />
      </div>
      <button class="btn btn-secondary btn-sm" type="submit">Filtrer</button>
      @if (filtered()) {
        <button class="link-btn small" type="button" (click)="clear()">Effacer</button>
      }
    </form>

    <app-state
      [loading]="loading()"
      [error]="error()"
      [empty]="!!list() && list()!.results.length === 0"
      [emptyText]="
        filtered()
          ? 'Aucune action pour ces critères.'
          : 'Aucune action enregistrée pour l’instant.'
      "
      (retry)="reload()"
    >
      <p class="small muted">{{ list()?.count ?? 0 }} action(s)</p>
      <div class="table-wrap">
        <table class="table fiches">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Qui</th>
              <th scope="col">Action</th>
              <th scope="col">Ce qui a changé</th>
            </tr>
          </thead>
          <tbody>
            @for (e of list()?.results ?? []; track e.id) {
              <tr>
                <td class="nowrap" data-label="Date">{{ e.created_at | frDate }}</td>
                <td class="qui large" data-label="Qui">
                  <strong>{{ e.actor_name }}</strong>
                  <span class="d small muted">{{ e.actor_email }}</span>
                </td>
                <td class="large" data-label="Action">
                  {{ e.action_label }}
                  @if (e.object_repr && e.action !== 'user.login') {
                    <strong class="d">{{ e.object_repr }}</strong>
                  }
                  <span class="d small muted">{{ e.module }}</span>
                </td>
                <td
                  class="small changes large"
                  [class.vide]="!e.changes.length"
                  data-label="Ce qui a changé"
                >
                  @for (c of e.changes; track c.field) {
                    <div>
                      <span class="muted">{{ c.label }} :</span>
                      @if (c.before !== null) {
                        <span class="before">{{ c.before }}</span> →
                      }
                      {{ c.after ?? 'vide' }}
                    </div>
                  } @empty {
                    <span class="muted">—</span>
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      @if (list()?.next || list()?.previous) {
        <nav class="pager" aria-label="Pagination">
          <button
            type="button"
            class="btn btn-sm"
            [disabled]="!list()?.previous"
            (click)="page(-1)"
          >
            Précédent
          </button>
          <span class="small">Page {{ currentPage() }}</span>
          <button type="button" class="btn btn-sm" [disabled]="!list()?.next" (click)="page(1)">
            Suivant
          </button>
        </nav>
      }
    </app-state>
  `,
  styles: `
    .h1 {
      font-size: var(--fs-2xl);
      margin: 0;
    }
    .intro {
      margin: 0.25rem 0 1.25rem;
      max-width: 80ch;
    }
    .filters {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
      align-items: flex-end;
      margin-bottom: 1rem;
    }
    .filters .input,
    .filters .select {
      min-height: 40px;
    }
    .grow {
      flex: 1;
      min-width: 180px;
    }
    td {
      vertical-align: top;
    }
    .d {
      display: block;
    }
    .changes {
      max-width: 420px;
      overflow-wrap: anywhere;
    }
    .before {
      color: var(--muted);
      text-decoration: line-through;
    }
    .pager {
      display: flex;
      justify-content: center;
      gap: 1rem;
      align-items: center;
      margin: 1rem 0;
    }
    @media (max-width: 900px) {
      .qui .d {
        display: inline;
        margin-left: 0.375rem;
      }
      .qui::before {
        display: none !important;
      }
      .fiches td:first-child {
        color: var(--muted);
        font-size: var(--fs-sm);
      }
    }
  `,
})
export class ActivityPage {
  private api = inject(AdminApiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  protected params = toSignal(this.route.queryParams, { initialValue: {} as Params });
  protected currentPage = computed(() => Number(this.params()['page'] ?? 1));
  protected filtered = computed(() => Object.keys(this.params()).some((k) => k !== 'page'));
  protected list = signal<Paginated<ActivityEntry> | null>(null);
  protected options = signal<ActivityOptions>({ actors: [], modules: [] });
  protected loading = signal(true);
  protected error = signal<ApiError | null>(null);
  private reload$ = new BehaviorSubject<void>(undefined);

  constructor() {
    this.api
      .activityOptions()
      .subscribe({ next: (o) => this.options.set(o), error: () => undefined });
    combineLatest([this.route.queryParams, this.reload$])
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
        }),
        switchMap(([p]) =>
          this.api
            .activity({ page_size: 50, ...p })
            .pipe(catchError((e: ApiError) => (this.error.set(e), of(null)))),
        ),
      )
      .subscribe((r) => {
        this.list.set(r);
        this.loading.set(false);
      });
  }

  protected set(p: Params): void {
    this.router.navigate([], { queryParams: { ...p, page: null }, queryParamsHandling: 'merge' });
  }

  protected clear(): void {
    this.router.navigate([], { queryParams: {} });
  }

  protected page(delta: number): void {
    const next = this.currentPage() + delta;
    this.router.navigate([], {
      queryParams: { page: next > 1 ? next : null },
      queryParamsHandling: 'merge',
    });
  }

  protected reload(): void {
    this.reload$.next();
  }
}
