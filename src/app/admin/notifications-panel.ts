import { Component, DestroyRef, ElementRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AdminApiService } from '../core/admin/admin-api.service';
import { AdminAuthService } from '../core/admin/admin-auth';
import { PushService, StockAlertSettings } from '../core/admin/push.service';
import { StockAlert } from '../core/models/admin.models';
import { ToastService } from '../shared/ui/toast';
import { Icon } from './admin-icons';

const ALERTS_REFRESH_MS = 5 * 60_000;
const PROMPT_KEY = 'admin.push.prompt-dismissed';

/** Cloche de l'en-tête : articles en alerte, notifications de cet appareil, heures des rappels. */
@Component({
  selector: 'app-notifications-bell',
  imports: [FormsModule, RouterLink, Icon],
  template: `
    <div class="bell-wrap">
      <button
        type="button"
        class="bell"
        [class.on]="open()"
        (click)="toggle()"
        [attr.aria-expanded]="open()"
        aria-controls="notif-panel"
        [attr.aria-label]="
          'Alertes' + (count() ? ' : ' + count() + ' article(s) à surveiller' : '')
        "
      >
        <app-icon name="bell" [size]="20" />
        @if (count()) {
          <span class="dot" aria-hidden="true">{{ count() > 9 ? '9+' : count() }}</span>
        }
      </button>

      @if (open()) {
        <div id="notif-panel" class="panel-pop" role="dialog" aria-label="Alertes et notifications">
          <section>
            <h2 class="t">Stock à surveiller</h2>
            @if (!canSeeStock) {
              <p class="small muted">Votre rôle ne suit pas les stocks.</p>
            } @else if (alerts().length) {
              <ul class="alerts">
                @for (a of alerts().slice(0, 5); track a.sku) {
                  <li>
                    <span class="name">{{ name(a) }}</span>
                    <span class="qty" [class.out]="a.stock_quantity === 0">{{
                      a.stock_quantity === 0 ? 'Rupture' : a.stock_quantity + ' en stock'
                    }}</span>
                  </li>
                }
              </ul>
              <a
                class="more"
                routerLink="/admin/products"
                [queryParams]="{ onglet: 'alertes' }"
                (click)="open.set(false)"
                >Voir tout ({{ alerts().length }})</a
              >
            } @else {
              <p class="small muted">Aucun article en stock bas. 👌</p>
            }
          </section>

          <section>
            <h2 class="t">Sur cet appareil</h2>
            @if (!push.supported) {
              <p class="small muted">Ce navigateur ne permet pas les notifications.</p>
            } @else if (push.status() && !push.status()!.configured) {
              <p class="small muted">
                Les notifications ne sont pas encore configurées sur le serveur (clés VAPID).
              </p>
            } @else if (push.permission() === 'denied') {
              <p class="small muted">
                Notifications bloquées pour ce site : autorisez-les depuis le cadenas de la barre
                d’adresse, puis rouvrez ce panneau.
              </p>
            } @else {
              <div class="switch-row">
                <span>
                  <strong>Notifications</strong>
                  <span class="small muted d">{{
                    push.subscribed()
                      ? 'Activées : vous serez prévenu même onglet fermé.'
                      : 'Recevez les ruptures et les stocks bas en direct.'
                  }}</span>
                </span>
                <button
                  type="button"
                  class="btn btn-sm"
                  [class.btn-primary]="!push.subscribed()"
                  [disabled]="push.busy()"
                  (click)="switchPush()"
                >
                  {{ push.subscribed() ? 'Désactiver' : 'Activer' }}
                </button>
              </div>
              @if (push.subscribed()) {
                <button type="button" class="link-btn small" (click)="test()">
                  Envoyer une notification de test
                </button>
              }
            }
          </section>

          @if (settings(); as s) {
            <section>
              <h2 class="t">Rappels quotidiens</h2>
              @if (canEditSettings) {
                <label class="check small">
                  <input
                    type="checkbox"
                    name="sp"
                    [ngModel]="s.stock_push_enabled"
                    (ngModelChange)="save({ stock_push_enabled: $event })"
                  />
                  Alertes et rappels de stock actifs
                </label>
                <div class="times">
                  <label class="small"
                    >Matin
                    <input
                      class="input input-time"
                      type="time"
                      [ngModel]="hhmm(s.stock_reminder_first)"
                      (change)="saveTime('stock_reminder_first', $event)"
                  /></label>
                  <label class="small"
                    >Après-midi
                    <input
                      class="input input-time"
                      type="time"
                      [ngModel]="hhmm(s.stock_reminder_second)"
                      (change)="saveTime('stock_reminder_second', $event)"
                  /></label>
                </div>
              } @else {
                <p class="small muted">
                  {{
                    s.stock_push_enabled
                      ? 'À ' +
                        hhmm(s.stock_reminder_first) +
                        ' et ' +
                        hhmm(s.stock_reminder_second) +
                        '.'
                      : 'Désactivés.'
                  }}
                </p>
              }
            </section>
          }
        </div>
      }
    </div>

    @if (showPrompt()) {
      <div class="prompt" role="status">
        <app-icon name="bell" />
        <span>Soyez prévenu des ruptures de stock sur cet appareil, même onglet fermé.</span>
        <button type="button" class="btn btn-sm btn-primary" (click)="switchPush()">Activer</button>
        <button type="button" class="btn btn-sm btn-ghost" (click)="dismissPrompt()">
          Plus tard
        </button>
      </div>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
    .bell-wrap {
      position: relative;
    }
    .bell {
      position: relative;
      display: inline-grid;
      place-items: center;
      width: 2.5rem;
      height: 2.5rem;
      border-radius: 50%;
      border: 0;
      background: none;
      color: var(--muted);
      cursor: pointer;
    }
    .bell:hover,
    .bell.on {
      background: var(--surface);
      color: var(--ink);
    }
    .dot {
      position: absolute;
      top: 0.25rem;
      right: 0.2rem;
      min-width: 1.1rem;
      height: 1.1rem;
      padding: 0 0.25rem;
      border-radius: 999px;
      background: var(--orange);
      color: var(--white);
      font-size: 0.6875rem;
      font-weight: 700;
      line-height: 1.1rem;
      text-align: center;
    }
    .panel-pop {
      position: absolute;
      right: 0;
      top: calc(100% + 0.5rem);
      z-index: 70;
      width: min(360px, calc(100vw - 2rem));
      background: var(--white);
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      box-shadow: 0 12px 32px rgba(21, 34, 27, 0.12);
      padding: 0.25rem 1rem;
    }
    section {
      padding: 0.875rem 0;
    }
    section p {
      margin: 0;
      line-height: 1.45;
    }
    section + section {
      border-top: 1px solid var(--line);
    }
    .t {
      font-size: var(--fs-xs);
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--muted);
      margin: 0 0 0.5rem;
    }
    .alerts {
      list-style: none;
      margin: 0 0 0.625rem;
      padding: 0;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      font-size: var(--fs-sm);
    }
    .alerts li {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      min-width: 0;
      padding: 0.4375rem 0;
    }
    .alerts li + li {
      border-top: 1px solid var(--line);
    }
    .name {
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .qty {
      flex: none;
      padding: 0.0625rem 0.5rem;
      border-radius: 999px;
      background: var(--orange-soft, #fff3e8);
      color: var(--orange-ink);
      white-space: nowrap;
      font-size: var(--fs-xs);
      font-weight: 600;
    }
    .qty.out {
      background: var(--danger-soft, #fdecec);
      color: var(--danger);
    }
    .more {
      font-size: var(--fs-sm);
      font-weight: 600;
    }
    .switch-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      margin-bottom: 0.375rem;
    }
    .d {
      display: block;
    }
    .times {
      display: flex;
      gap: 0.75rem;
      margin-top: 0.5rem;
    }
    .times label {
      display: grid;
      gap: 0.25rem;
      color: var(--muted);
    }
    .input-time {
      width: 7.5rem;
      padding: 0.375rem 0.5rem;
    }
    .prompt {
      position: fixed;
      right: 1.25rem;
      bottom: 1.25rem;
      z-index: 65;
      max-width: 420px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem 0.75rem;
      background: var(--white);
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      box-shadow: 0 12px 32px rgba(21, 34, 27, 0.12);
      padding: 0.875rem 1rem;
      font-size: var(--fs-sm);
      color: var(--ink);
    }
    .prompt > span {
      flex: 1 1 220px;
    }
    .prompt app-icon {
      color: var(--green);
    }
    @media (max-width: 640px) {
      .prompt {
        left: 0.625rem;
        right: 0.625rem;
        bottom: max(0.625rem, env(safe-area-inset-bottom));
        max-width: none;
        padding: 0.75rem;
        display: grid;
        grid-template-columns: auto minmax(0, 1fr) minmax(0, 1fr);
      }
      .prompt > span {
        grid-column: 2 / -1;
      }
      .prompt .btn {
        min-height: 40px;
      }
      .prompt .btn-primary {
        grid-column: 1 / 3;
      }
      .panel-pop {
        position: fixed;
        top: 3.75rem;
        left: 0.625rem;
        right: 0.625rem;
        width: auto;
        max-height: calc(100dvh - 4.5rem);
        overflow-y: auto;
      }
    }
  `,
  host: {
    '(document:keydown.escape)': 'open.set(false)',
    '(document:click)': 'closeOutside($event)',
  },
})
export class NotificationsBell {
  protected push = inject(PushService);
  private api = inject(AdminApiService);
  private auth = inject(AdminAuthService);
  private toast = inject(ToastService);

  private host = inject(ElementRef<HTMLElement>);
  protected open = signal(false);
  protected alerts = signal<StockAlert[]>([]);
  protected settings = signal<StockAlertSettings | null>(null);
  protected count = computed(() => this.alerts().length);
  protected canSeeStock = this.auth.can('stock.view');
  protected canEditSettings = this.auth.can('settings.manage');
  private dismissed = signal(localStorage.getItem(PROMPT_KEY) === '1');
  protected showPrompt = computed(
    () =>
      !this.dismissed() &&
      !this.push.subscribed() &&
      this.push.canEnable() &&
      this.push.permission() === 'default' &&
      !!this.push.status()?.receives_stock_alerts,
  );

  constructor() {
    this.push.refresh().catch(() => undefined);
    if (this.canSeeStock) {
      this.loadAlerts();
      const timer = setInterval(() => this.loadAlerts(), ALERTS_REFRESH_MS);
      inject(DestroyRef).onDestroy(() => clearInterval(timer));
      this.push
        .stockSettings()
        .then((s) => this.settings.set(s))
        .catch(() => undefined);
    }
  }

  protected closeOutside(event: Event): void {
    const wrap = this.host.nativeElement.querySelector('.bell-wrap');
    if (this.open() && wrap && !wrap.contains(event.target as Node)) this.open.set(false);
  }

  protected toggle(): void {
    this.open.update((v) => !v);
    if (this.open()) {
      this.loadAlerts();
      this.push.refresh().catch(() => undefined);
    }
  }

  private loadAlerts(): void {
    if (!this.canSeeStock) return;
    this.api.stockAlerts().subscribe({
      next: (rows) => this.alerts.set(rows.filter((r) => r.availability !== 'coming_soon')),
      error: () => undefined,
    });
  }

  protected name(a: StockAlert): string {
    const product = a.product_name ?? a.product?.name ?? a.sku;
    return a.label ? `${product} – ${a.label}` : product;
  }

  protected hhmm(value: string): string {
    return (value ?? '').slice(0, 5);
  }

  protected async switchPush(): Promise<void> {
    try {
      if (this.push.subscribed()) {
        await this.push.disable();
        this.toast.show('Notifications désactivées sur cet appareil.');
      } else {
        await this.push.enable();
        if (this.push.subscribed()) {
          this.toast.show('Notifications activées sur cet appareil.');
          this.dismissPrompt();
        } else if (this.push.permission() === 'denied') {
          this.toast.show('Notifications refusées par le navigateur.', 'error');
        }
      }
    } catch {
      this.toast.show('Impossible de modifier les notifications de cet appareil.', 'error');
    }
  }

  protected async test(): Promise<void> {
    await this.push.test().catch(() => undefined);
    this.toast.show('Notification de test envoyée.');
  }

  protected dismissPrompt(): void {
    localStorage.setItem(PROMPT_KEY, '1');
    this.dismissed.set(true);
  }

  protected saveTime(field: 'stock_reminder_first' | 'stock_reminder_second', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    if (value) this.save({ [field]: value });
  }

  protected async save(body: Partial<StockAlertSettings>): Promise<void> {
    try {
      this.settings.set(await this.push.saveStockSettings(body));
      this.toast.show('Rappels de stock enregistrés.');
    } catch {
      this.toast.show('Enregistrement impossible.', 'error');
    }
  }
}
