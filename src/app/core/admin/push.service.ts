import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../api/api-config';

export interface PushDevice {
  id: number;
  label: string;
  endpoint: string;
  created_at: string;
  last_success_at: string | null;
}

export interface PushStatus {
  configured: boolean;
  public_key: string;
  receives_stock_alerts: boolean;
  devices: PushDevice[];
}

export interface StockAlertSettings {
  stock_push_enabled: boolean;
  /** « HH:MM:SS » */
  stock_reminder_first: string;
  stock_reminder_second: string;
}

const SW_URL = '/push-sw.js';
const SW_SCOPE = '/admin/';

function keyToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/**
 * Notifications de l'administration sur l'appareil (Web Push) : le navigateur s'abonne auprès de
 * son service de notification, le serveur envoie les alertes de stock même onglet fermé.
 */
@Injectable({ providedIn: 'root' })
export class PushService {
  private http = inject(HttpClient);
  private base = inject(API_BASE_URL);
  private url = (path: string) => `${this.base}/admin/notifications/${path}`;

  readonly supported =
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;

  readonly status = signal<PushStatus | null>(null);
  readonly permission = signal<NotificationPermission>(
    this.supported ? Notification.permission : 'denied',
  );
  /** Cet appareil-ci est abonné (son endpoint est connu du serveur). */
  readonly subscribed = signal(false);
  readonly busy = signal(false);
  readonly canEnable = computed(
    () => this.supported && !!this.status()?.configured && this.permission() !== 'denied',
  );

  async refresh(): Promise<void> {
    const status = await firstValueFrom(this.http.get<PushStatus>(this.url('push/')));
    this.status.set(status);
    if (!this.supported) return;
    this.permission.set(Notification.permission);
    const registration = await navigator.serviceWorker.getRegistration(SW_SCOPE);
    const current = await registration?.pushManager.getSubscription();
    const known = !!current && status.devices.some((d) => d.endpoint === current.endpoint);
    this.subscribed.set(known && Notification.permission === 'granted');
    // Abonnement présent dans le navigateur mais oublié du serveur (compte changé…) : on le renvoie.
    if (current && !known && Notification.permission === 'granted') await this.send(current);
  }

  async enable(): Promise<void> {
    const status = this.status();
    if (!this.supported || !status?.configured) return;
    this.busy.set(true);
    try {
      const permission = await Notification.requestPermission();
      this.permission.set(permission);
      if (permission !== 'granted') return;
      const registration = await navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE });
      await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyToBytes(status.public_key),
        }));
      await this.send(subscription);
    } finally {
      this.busy.set(false);
    }
  }

  async disable(): Promise<void> {
    if (!this.supported) return;
    this.busy.set(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration(SW_SCOPE);
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await firstValueFrom(
          this.http.post(this.url('push/unsubscribe/'), { endpoint: subscription.endpoint }),
        );
        await subscription.unsubscribe();
      }
      this.subscribed.set(false);
      await this.refresh();
    } finally {
      this.busy.set(false);
    }
  }

  test(): Promise<unknown> {
    return firstValueFrom(this.http.post(this.url('push/test/'), {}));
  }

  stockSettings(): Promise<StockAlertSettings> {
    return firstValueFrom(this.http.get<StockAlertSettings>(this.url('stock-settings/')));
  }

  saveStockSettings(body: Partial<StockAlertSettings>): Promise<StockAlertSettings> {
    return firstValueFrom(this.http.patch<StockAlertSettings>(this.url('stock-settings/'), body));
  }

  private async send(subscription: PushSubscription): Promise<void> {
    const json = subscription.toJSON();
    await firstValueFrom(
      this.http.post(this.url('push/subscribe/'), {
        endpoint: json.endpoint,
        keys: json.keys,
        user_agent: navigator.userAgent,
      }),
    );
    this.subscribed.set(true);
    const status = await firstValueFrom(this.http.get<PushStatus>(this.url('push/')));
    this.status.set(status);
  }
}
