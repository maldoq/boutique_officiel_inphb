import { Component, Injectable, inject, signal } from '@angular/core';

export interface Toast {
  id: number;
  text: string;
  tone: 'success' | 'error' | 'info';
}

/** Messages de confirmation courts, annoncés aux lecteurs d'écran. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly toasts = signal<Toast[]>([]);
  private seq = 0;

  show(text: string, tone: Toast['tone'] = 'success', ms = 4000): void {
    const id = ++this.seq;
    this.toasts.update((t) => [...t, { id, text, tone }]);
    setTimeout(() => this.dismiss(id), ms);
  }

  dismiss(id: number): void {
    this.toasts.update((t) => t.filter((x) => x.id !== id));
  }
}

@Component({
  selector: 'app-toasts',
  template: `
    <div class="toasts" aria-live="polite" aria-atomic="false">
      @for (t of svc.toasts(); track t.id) {
        <div class="toast" [class]="'toast toast-' + t.tone" role="status">
          <span>{{ t.text }}</span>
          <button
            type="button"
            class="x"
            (click)="svc.dismiss(t.id)"
            aria-label="Fermer le message"
          >
            ×
          </button>
        </div>
      }
    </div>
  `,
  styles: `
    .toasts {
      position: fixed;
      z-index: 200;
      bottom: max(1rem, env(safe-area-inset-bottom));
      left: 50%;
      transform: translateX(-50%);
      display: grid;
      gap: 0.5rem;
      width: min(420px, calc(100vw - 2rem));
    }
    .toast {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      padding: 0.75rem 1rem;
      border-radius: var(--r-md);
      background: var(--ink);
      color: var(--white);
      font-weight: 600;
      font-size: var(--fs-sm);
      box-shadow: 0 10px 30px rgba(21, 34, 27, 0.25);
      animation: up 0.25s var(--ease);
    }
    .toast-error {
      background: var(--danger);
    }
    .toast-success {
      background: var(--green-strong);
    }
    .x {
      background: none;
      border: 0;
      color: inherit;
      font-size: 1.25rem;
      cursor: pointer;
      line-height: 1;
      padding: 0.25rem;
    }
    @keyframes up {
      from {
        opacity: 0;
        transform: translateY(8px);
      }
    }
  `,
})
export class ToastHost {
  protected svc = inject(ToastService);
}
