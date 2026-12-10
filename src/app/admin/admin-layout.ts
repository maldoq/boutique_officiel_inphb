import { Component, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AdminAuthService } from '../core/admin/admin-auth';
import { Capability } from '../core/models/admin.models';
import { AppConfig } from '../core/models/api.models';
import { AppConfigService } from '../core/services/public-api.service';
import { DemoBanner } from '../demo/demo-banner';
import { Icon } from './admin-icons';
import { NotificationsBell } from './notifications-panel';

/** feature : module masqué tant que le serveur l'annonce désactivé (GET /app/config/ → features). */
export const NAV: {
  path: string;
  label: string;
  cap: Capability;
  icon: string;
  group: string;
  feature?: keyof AppConfig['features'];
}[] = [
  {
    path: '/admin/dashboard',
    label: 'Tableau de bord',
    cap: 'analytics.view',
    icon: 'home',
    group: '',
  },
  { path: '/admin/orders', label: 'Commandes', cap: 'orders.view', icon: 'bag', group: 'Ventes' },
  {
    path: '/admin/livraisons',
    label: 'Livraisons',
    cap: 'delivery.view',
    icon: 'truck',
    group: 'Ventes',
  },
  {
    path: '/admin/clients',
    label: 'Clients',
    cap: 'orders.view',
    icon: 'users',
    group: 'Ventes',
    feature: 'customer_accounts',
  },
  {
    path: '/admin/promotions',
    label: 'Codes promo',
    cap: 'promotions.manage',
    icon: 'tag',
    group: 'Ventes',
    feature: 'promo_codes',
  },
  {
    path: '/admin/avis',
    label: 'Avis clients',
    cap: 'reviews.manage',
    icon: 'star',
    group: 'Ventes',
    feature: 'reviews',
  },
  {
    path: '/admin/products',
    label: 'Catalogue & stocks',
    cap: 'catalog.view',
    icon: 'box',
    group: 'Boutique',
  },
  {
    path: '/admin/boxes',
    label: 'Boxes & QR codes',
    cap: 'boxes.view',
    icon: 'qr',
    group: 'Boutique',
  },
  {
    path: '/admin/personnel',
    label: 'Personnel & rôles',
    cap: 'users.manage',
    icon: 'shield',
    group: 'Administration',
  },
  {
    path: '/admin/tracabilite',
    label: 'Traçabilité',
    cap: 'audit.view',
    icon: 'route',
    group: 'Administration',
  },
  {
    path: '/admin/mes-livraisons',
    label: 'Mes livraisons',
    cap: 'courier.panel',
    icon: 'bike',
    group: '',
  },
];

const ROLE_LABELS: Record<string, string> = {
  ADMIN_GENERAL: 'Administrateur général',
  GESTIONNAIRE_CATALOGUE: 'Catalogue et stocks',
  GESTIONNAIRE_COMMANDES: 'Commandes et retraits',
  LIVREUR: 'Livreur',
};

@Component({
  selector: 'app-admin-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, DemoBanner, Icon, NotificationsBell],
  template: `
    <a class="skip-link" href="#admin-main">Aller au contenu</a>
    <div class="shell admin-ui">
      <aside class="side" [class.open]="open()">
        <div class="side-head">
          <a routerLink="/admin" class="brand"
            ><span class="logo" aria-hidden="true">IN</span> Boutique INP-HB</a
          >
          <button type="button" class="close" (click)="open.set(false)" aria-label="Fermer le menu">
            <app-icon name="close" />
          </button>
        </div>
        <nav aria-label="Modules d’administration">
          @for (g of groups(); track g.name) {
            @if (g.name) {
              <p class="group">{{ g.name }}</p>
            }
            @for (item of g.items; track item.path) {
              <a [routerLink]="item.path" routerLinkActive="on">
                <app-icon [name]="item.icon" />
                <span>{{ item.label }}</span>
              </a>
            }
          }
        </nav>
        <div class="side-foot">
          <a routerLink="/" class="foot-link"
            ><app-icon name="store" [size]="16" /> Voir la boutique</a
          >
          @if (auth.user()?.is_superuser) {
            <a href="/django-admin/" rel="noopener" class="foot-link small"
              >Outil technique (Django)</a
            >
          }
        </div>
      </aside>
      <div class="main">
        <app-demo-banner variant="admin" />
        <header class="top">
          <button type="button" class="burger" (click)="open.set(true)" aria-label="Ouvrir le menu">
            <app-icon name="menu" [size]="22" />
          </button>
          <span class="spacer"></span>
          @if (auth.user() && !auth.mustChangePassword()) {
            <app-notifications-bell />
          }
          @if (auth.user(); as u) {
            <div class="me">
              <button
                type="button"
                class="me-btn"
                (click)="menu.set(!menu())"
                [attr.aria-expanded]="menu()"
                aria-haspopup="menu"
              >
                <span class="avatar" aria-hidden="true">{{ initials() }}</span>
                <span class="who">
                  <span class="name">{{ u.first_name }} {{ u.last_name }}</span>
                  <span class="role">{{ roles() }}</span>
                </span>
              </button>
              @if (menu()) {
                <div class="me-menu" role="menu">
                  <a routerLink="/admin/mot-de-passe" role="menuitem" (click)="menu.set(false)"
                    ><app-icon name="key" [size]="16" /> Mot de passe</a
                  >
                  <button type="button" role="menuitem" (click)="logout()" [disabled]="leaving()">
                    <app-icon name="logout" [size]="16" /> Se déconnecter
                  </button>
                </div>
              }
            </div>
          }
        </header>
        <main id="admin-main" class="content" tabindex="-1">
          <router-outlet />
        </main>
      </div>
    </div>
  `,
  styles: `
    .shell {
      display: grid;
      grid-template-columns: 232px minmax(0, 1fr);
      min-height: 100dvh;
      background: var(--surface);
    }
    .side {
      background: var(--white);
      border-right: 1px solid var(--line);
      display: flex;
      flex-direction: column;
      padding: 1rem 0.75rem;
      position: sticky;
      top: 0;
      height: 100dvh;
      overflow-y: auto;
    }
    .side-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 0.25rem 0.5rem 1.25rem;
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      color: var(--ink);
      text-decoration: none;
      font-weight: 700;
      font-size: var(--fs-sm);
    }
    .logo {
      display: inline-grid;
      place-items: center;
      width: 1.875rem;
      height: 1.875rem;
      border-radius: 8px;
      background: var(--green);
      color: var(--white);
      font-size: 0.75rem;
      font-weight: 800;
    }
    .close {
      display: none;
      background: none;
      border: 0;
      color: var(--muted);
      cursor: pointer;
      padding: 0.25rem;
    }
    nav {
      display: grid;
      gap: 0.125rem;
    }
    .group {
      margin: 1rem 0.75rem 0.25rem;
      font-size: 0.6875rem;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #8a978f;
    }
    nav a {
      display: flex;
      align-items: center;
      gap: 0.625rem;
      padding: 0.5rem 0.75rem;
      border-radius: var(--r-sm);
      color: var(--muted);
      text-decoration: none;
      font-weight: 600;
      font-size: var(--fs-sm);
    }
    nav a:hover {
      background: var(--surface);
      color: var(--ink);
    }
    nav a.on {
      background: var(--green-soft);
      color: var(--green-strong);
    }
    .side-foot {
      margin-top: auto;
      padding: 1rem 0.5rem 0;
      display: grid;
      gap: 0.375rem;
    }
    .foot-link {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      color: var(--muted);
      text-decoration: none;
      font-size: var(--fs-sm);
    }
    .foot-link:hover {
      color: var(--ink);
    }
    .main {
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
    .top {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.5rem clamp(1rem, 3vw, 2rem);
      background: var(--white);
      border-bottom: 1px solid var(--line);
      position: sticky;
      top: 0;
      z-index: 40;
    }
    .spacer {
      flex: 1;
    }
    .burger {
      display: none;
      background: none;
      border: 0;
      color: var(--ink);
      padding: 0.375rem;
      cursor: pointer;
    }
    .me {
      position: relative;
    }
    .me-btn {
      display: flex;
      align-items: center;
      gap: 0.625rem;
      background: none;
      border: 0;
      padding: 0.25rem 0.5rem;
      border-radius: var(--r-md);
      cursor: pointer;
      font: inherit;
      color: inherit;
      text-align: left;
    }
    .me-btn:hover {
      background: var(--surface);
    }
    .avatar {
      display: inline-grid;
      place-items: center;
      width: 2.125rem;
      height: 2.125rem;
      border-radius: 50%;
      background: var(--green-soft);
      color: var(--green-strong);
      font-weight: 700;
      font-size: var(--fs-xs);
    }
    .who {
      display: grid;
      line-height: 1.25;
    }
    .name {
      font-weight: 600;
      font-size: var(--fs-sm);
    }
    .role {
      font-size: var(--fs-xs);
      color: var(--muted);
    }
    .me-menu {
      position: absolute;
      right: 0;
      top: calc(100% + 0.375rem);
      z-index: 70;
      min-width: 200px;
      background: var(--white);
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      box-shadow: 0 12px 32px rgba(21, 34, 27, 0.12);
      padding: 0.375rem;
      display: grid;
    }
    .me-menu a,
    .me-menu button {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.5rem 0.625rem;
      border-radius: var(--r-sm);
      background: none;
      border: 0;
      font: inherit;
      font-size: var(--fs-sm);
      color: var(--ink);
      text-decoration: none;
      cursor: pointer;
      text-align: left;
    }
    .me-menu a:hover,
    .me-menu button:hover {
      background: var(--surface);
    }
    .content {
      padding: clamp(1rem, 3vw, 2rem);
      flex: 1;
      width: 100%;
      max-width: 1280px;
    }
    .content:focus {
      outline: none;
    }
    @media (max-width: 900px) {
      .shell {
        grid-template-columns: minmax(0, 1fr);
      }
      .side {
        position: fixed;
        z-index: 80;
        inset: 0 auto 0 0;
        width: 260px;
        transform: translateX(-100%);
        transition: transform 0.2s var(--ease);
      }
      .side.open {
        transform: none;
        box-shadow: 0 0 0 100vmax rgba(21, 34, 27, 0.35);
      }
      .close,
      .burger {
        display: inline-flex;
      }
    }
    @media (max-width: 560px) {
      .who {
        display: none;
      }
    }
    @media (max-width: 900px) {
      nav a {
        padding-block: 0.6875rem;
      }
      .close,
      .burger {
        min-width: 44px;
        min-height: 44px;
        align-items: center;
        justify-content: center;
      }
      .burger {
        margin-left: -0.625rem;
      }
      .foot-link {
        min-height: 40px;
      }
    }
  `,
  host: { '(document:keydown.escape)': 'menu.set(false)' },
})
export class AdminLayout {
  protected auth = inject(AdminAuthService);
  private router = inject(Router);
  protected open = signal(false);
  protected menu = signal(false);
  protected leaving = signal(false);
  private config = inject(AppConfigService);
  /** Pendant un changement de mot de passe obligatoire, aucun module n'est proposé. */
  protected nav = computed(() => {
    if (this.auth.mustChangePassword()) return [];
    const features = this.config.current()?.features;
    return NAV.filter(
      (n) =>
        this.auth.user()?.capabilities.includes(n.cap) &&
        // Masqué seulement si le serveur dit explicitement « non » (Phase 2 pas encore en ligne).
        !(n.feature && features && features[n.feature] === false),
    );
  });
  protected groups = computed(() => {
    const groups: { name: string; items: (typeof NAV)[number][] }[] = [];
    for (const item of this.nav()) {
      const last = groups[groups.length - 1];
      if (last && last.name === item.group) last.items.push(item);
      else groups.push({ name: item.group, items: [item] });
    }
    return groups;
  });
  protected roles = computed(() =>
    (this.auth.user()?.roles ?? []).map((r) => ROLE_LABELS[r] ?? r).join(', '),
  );
  protected initials = computed(() => {
    const u = this.auth.user();
    return `${u?.first_name?.[0] ?? ''}${u?.last_name?.[0] ?? ''}`.toUpperCase() || '?';
  });

  constructor() {
    this.config.load().subscribe({ error: () => undefined }); // sans configuration : menu complet
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      this.open.set(false);
      this.menu.set(false);
    });
  }

  protected logout(): void {
    this.leaving.set(true);
    this.auth.logout().subscribe({ complete: () => this.router.navigate(['/admin/login']) });
  }
}

@Component({
  selector: 'app-access-denied',
  imports: [RouterLink],
  template: `
    <div class="panel">
      <h1 class="h">Accès refusé</h1>
      <p>
        Votre rôle ne permet pas d’ouvrir cette page. Si vous pensez qu’il s’agit d’une erreur,
        contactez l’administrateur général.
      </p>
      <a routerLink="/admin" class="btn btn-secondary btn-sm"
        >Retour à l’accueil de l’administration</a
      >
    </div>
  `,
  styles: `
    .h {
      font-size: var(--fs-xl);
    }
  `,
})
export class AccessDeniedPage {}

/**
 * /admin : ouvre le premier module autorisé pour le rôle connecté.
 * (Composant plutôt que redirectTo : la session est restaurée par la garde, après la reconnaissance des routes.)
 */
@Component({ selector: 'app-admin-home', template: '' })
export class AdminHomeRedirect {
  constructor() {
    const auth = inject(AdminAuthService);
    const router = inject(Router);
    const target = NAV.find((n) => auth.can(n.cap))?.path ?? '/admin/acces-refuse';
    queueMicrotask(() => router.navigateByUrl(target, { replaceUrl: true }));
  }
}
