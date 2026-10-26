import { Component, input, output } from '@angular/core';
import { ApiError } from '../../core/api/api-error';

/**
 * États communs : chargement, erreur avec nouvel essai, vide.
 * Le contenu normal est projeté quand aucun de ces états n'est actif.
 */
@Component({
  selector: 'app-state',
  template: `
    @if (loading()) {
      <div class="state" role="status" aria-live="polite">
        <span class="spinner" aria-hidden="true"></span>
        <span>{{ loadingText() }}</span>
      </div>
    } @else if (error()) {
      <div class="state state-error" role="alert">
        <p class="msg">{{ error()!.message }}</p>
        @if (retryable()) {
          <button type="button" class="btn btn-secondary btn-sm" (click)="retry.emit()">
            Réessayer
          </button>
        }
      </div>
    } @else if (empty()) {
      <div class="state state-empty">
        <p class="msg">{{ emptyText() }}</p>
        <ng-content select="[empty-action]" />
      </div>
    } @else {
      <ng-content />
    }
  `,
  styles: `
    .state {
      display: grid;
      justify-items: center;
      gap: 0.75rem;
      padding: 2.5rem 1rem;
      text-align: center;
      color: var(--muted);
    }
    .state:first-child {
      grid-auto-flow: row;
    }
    .state-error {
      color: var(--danger);
    }
    .state-empty .msg {
      color: var(--ink);
      font-weight: 600;
    }
    .msg {
      margin: 0;
      max-width: 46ch;
    }
  `,
})
export class StateView {
  readonly loading = input(false);
  readonly error = input<ApiError | null>(null);
  readonly empty = input(false);
  readonly loadingText = input('Chargement…');
  readonly emptyText = input('Aucun élément.');
  readonly retryable = input(true);
  readonly retry = output<void>();
}
