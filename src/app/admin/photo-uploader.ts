import { Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AdminApiService } from '../core/admin/admin-api.service';
import { ApiError } from '../core/api/api-error';
import { AdminImage } from '../core/models/admin.models';
import { ToastService } from '../shared/ui/toast';

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

interface PendingPhoto {
  id: number;
  file: File;
  preview: string;
  alt: string;
  state: 'ready' | 'sending' | 'error';
  error: string;
}

/** Cadre d'ajout de photos : glisser-déposer ou sélection multiple, aperçus, puis envoi groupé. */
@Component({
  selector: 'app-photo-uploader',
  template: `
    <label
      class="drop"
      [class.over]="over()"
      [class.busy]="sending()"
      (dragover)="$event.preventDefault(); over.set(true)"
      (dragleave)="over.set(false)"
      (drop)="drop($event)"
    >
      <input
        #file
        type="file"
        class="sr-only"
        multiple
        accept="image/jpeg,image/png,image/webp"
        [disabled]="sending()"
        (change)="add(file.files); file.value = ''"
      />
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 16V4m0 0L7 9m5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
      </svg>
      <strong>Glissez vos photos ici</strong>
      <span class="small">ou <u>choisissez-les sur votre appareil</u></span>
      <span class="small muted"
        >Plusieurs photos à la fois · JPEG, PNG ou WebP · 5 Mo par photo</span
      >
    </label>

    @if (rejected().length) {
      <div class="notice notice-error" role="alert">
        @for (message of rejected(); track $index) {
          <div>{{ message }}</div>
        }
      </div>
    }

    @if (queue().length) {
      <ul class="queue" aria-label="Photos à envoyer">
        @for (photo of queue(); track photo.id) {
          <li [class.failed]="photo.state === 'error'">
            <img [src]="photo.preview" alt="" />
            <div class="info">
              <span class="name small">{{ photo.file.name }}</span>
              <input
                #alt
                class="input"
                maxlength="160"
                placeholder="Description (facultatif)"
                [attr.aria-label]="'Description de ' + photo.file.name"
                [value]="photo.alt"
                [disabled]="sending()"
                (input)="patch(photo.id, { alt: alt.value })"
              />
              @if (photo.state === 'sending') {
                <span class="small muted">Envoi en cours…</span>
              }
              @if (photo.state === 'error') {
                <span class="small danger">{{ photo.error }}</span>
              }
            </div>
            <button
              type="button"
              class="remove"
              [attr.aria-label]="'Retirer ' + photo.file.name"
              [disabled]="sending()"
              (click)="remove(photo.id)"
            >
              ×
            </button>
          </li>
        }
      </ul>
      <div class="actions">
        <button type="button" class="btn btn-primary" [disabled]="sending()" (click)="send()">
          @if (sending()) {
            Envoi… ({{ done() }}/{{ total() }})
          } @else {
            {{ label() }}
          }
        </button>
        <button type="button" class="btn btn-ghost" [disabled]="sending()" (click)="clear()">
          Tout retirer
        </button>
      </div>
    }
  `,
  styles: `
    .drop {
      display: grid;
      justify-items: center;
      gap: 0.25rem;
      padding: 2rem 1rem;
      border: 2px dashed var(--line-strong);
      border-radius: var(--r-md);
      background: var(--surface);
      text-align: center;
      cursor: pointer;
      transition:
        border-color 0.15s,
        background 0.15s;
    }
    .drop:hover,
    .drop.over {
      border-color: var(--green);
      background: var(--green-soft);
    }
    .drop:focus-within {
      outline: 3px solid var(--orange);
      outline-offset: 2px;
    }
    .drop.busy {
      opacity: 0.6;
      cursor: default;
    }
    .drop svg {
      width: 36px;
      height: 36px;
      margin-bottom: 0.25rem;
      fill: none;
      stroke: var(--green);
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .notice {
      margin-top: 0.75rem;
    }
    .queue {
      list-style: none;
      margin: 1rem 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
      gap: 0.75rem;
    }
    .queue li {
      display: flex;
      gap: 0.75rem;
      align-items: flex-start;
      padding: 0.625rem;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--white);
    }
    .queue li.failed {
      border-color: var(--danger);
    }
    .queue img {
      flex: none;
      width: 72px;
      height: 72px;
      object-fit: cover;
      border-radius: var(--r-sm);
    }
    .info {
      flex: 1;
      min-width: 0;
      display: grid;
      gap: 0.25rem;
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .remove {
      flex: none;
      width: 32px;
      height: 32px;
      border: 0;
      border-radius: 50%;
      background: none;
      color: var(--muted);
      font-size: 1.375rem;
      line-height: 1;
      cursor: pointer;
    }
    .remove:hover {
      background: var(--surface);
      color: var(--danger);
    }
    .danger {
      color: var(--danger);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
    }
  `,
})
export class PhotoUploader {
  private api = inject(AdminApiService);
  private toast = inject(ToastService);
  private nextId = 0;

  readonly productId = input.required<number>();
  /** Le produit a déjà une photo : sinon la première envoyée devient la principale. */
  readonly hasPhotos = input(false);
  readonly uploaded = output<AdminImage>();

  protected queue = signal<PendingPhoto[]>([]);
  protected rejected = signal<string[]>([]);
  protected over = signal(false);
  protected sending = signal(false);
  protected done = signal(0);
  protected total = signal(0);
  protected label = computed(() => {
    const n = this.queue().length;
    return n > 1 ? `Ajouter les ${n} photos` : 'Ajouter la photo';
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.clear());
  }

  protected drop(event: DragEvent): void {
    event.preventDefault();
    this.over.set(false);
    if (!this.sending()) this.add(event.dataTransfer?.files ?? null);
  }

  protected add(files: FileList | null): void {
    const rejected: string[] = [];
    const accepted: PendingPhoto[] = [];
    for (const file of Array.from(files ?? [])) {
      if (!TYPES.includes(file.type)) {
        rejected.push(`« ${file.name} » : format non accepté (JPEG, PNG ou WebP).`);
      } else if (file.size > MAX_BYTES) {
        rejected.push(`« ${file.name} » : plus de 5 Mo.`);
      } else {
        accepted.push({
          id: this.nextId++,
          file,
          preview: URL.createObjectURL(file),
          alt: '',
          state: 'ready',
          error: '',
        });
      }
    }
    this.rejected.set(rejected);
    this.queue.update((list) => [...list, ...accepted]);
  }

  protected patch(id: number, change: Partial<PendingPhoto>): void {
    this.queue.update((list) => list.map((p) => (p.id === id ? { ...p, ...change } : p)));
  }

  protected remove(id: number): void {
    const photo = this.queue().find((p) => p.id === id);
    if (photo) URL.revokeObjectURL(photo.preview);
    this.queue.update((list) => list.filter((p) => p.id !== id));
  }

  protected clear(): void {
    for (const photo of this.queue()) URL.revokeObjectURL(photo.preview);
    this.queue.set([]);
    this.rejected.set([]);
  }

  /** Une photo après l'autre : l'ordre choisi est gardé et un échec ne bloque pas les suivantes. */
  protected async send(): Promise<void> {
    const photos = this.queue();
    let needsMain = !this.hasPhotos();
    this.rejected.set([]);
    this.total.set(photos.length);
    this.done.set(0);
    this.sending.set(true);
    let sent = 0;
    for (const photo of photos) {
      this.patch(photo.id, { state: 'sending', error: '' });
      try {
        const image = await firstValueFrom(
          this.api.uploadImage(this.productId(), photo.file, photo.alt.trim(), needsMain),
        );
        needsMain = false;
        sent++;
        this.uploaded.emit(image);
        this.remove(photo.id);
      } catch (e) {
        this.patch(photo.id, { state: 'error', error: (e as ApiError).message });
      }
      this.done.update((n) => n + 1);
    }
    this.sending.set(false);
    if (sent) this.toast.show(sent > 1 ? `${sent} photos ajoutées.` : 'Photo ajoutée.');
  }
}
