import {
  Component,
  ElementRef,
  Injectable,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';

interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
  resolve: (ok: boolean) => void;
}

/** Confirmation des actions sensibles (désactivation, régénération, annulation…). */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  readonly request = signal<ConfirmRequest | null>(null);

  ask(
    title: string,
    message: string,
    confirmLabel = 'Confirmer',
    danger = false,
  ): Promise<boolean> {
    return new Promise((resolve) =>
      this.request.set({ title, message, confirmLabel, danger, resolve }),
    );
  }
}

@Component({
  selector: 'app-confirm-host',
  template: `
    <dialog #dlg class="modal" (close)="answer(false)" aria-labelledby="confirm-title">
      @if (svc.request(); as r) {
        <div class="modal-body">
          <h2 id="confirm-title" class="h">{{ r.title }}</h2>
          <p>{{ r.message }}</p>
          <div class="modal-actions">
            <button type="button" class="btn" (click)="answer(false)">Annuler</button>
            <button
              type="button"
              class="btn"
              [class.btn-danger]="r.danger"
              [class.btn-primary]="!r.danger"
              (click)="answer(true)"
            >
              {{ r.confirmLabel }}
            </button>
          </div>
        </div>
      }
    </dialog>
  `,
  styles: `
    .h {
      font-size: var(--fs-xl);
    }
  `,
})
export class ConfirmHost {
  protected svc = inject(ConfirmService);
  private dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');

  constructor() {
    // Ouvre la boîte modale native dès qu'une demande arrive (focus piégé par le navigateur).
    effect(() => {
      const el = this.dlg().nativeElement;
      if (this.svc.request() && !el.open) el.showModal();
    });
  }

  protected answer(ok: boolean): void {
    const r = this.svc.request();
    if (!r) return;
    this.svc.request.set(null);
    r.resolve(ok);
    const el = this.dlg().nativeElement;
    if (el.open) el.close();
  }
}
