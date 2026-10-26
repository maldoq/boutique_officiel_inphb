import { Component, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AdminAuthService } from '../core/admin/admin-auth';
import { Capability } from '../core/models/admin.models';
import { DemoBanner } from '../demo/demo-banner';

export const NAV: { path: string; label: string; cap: Capability }[] = [
  { path: '/admin/dashboard', label: 'Tableau de bord', cap: 'analytics.view' },
  { path: '/admin/orders', label: 'Commandes & retraits', cap: 'orders.view' },
  { path: '/admin/products', label: 'Catalogue & stocks', cap: 'catalog.view' },
  { path: '/admin/clients', label: 'Clients', cap: 'orders.view' },
  { path: '/admin/promotions', label: 'Codes promo', cap: 'promotions.manage' },
  { path: '/admin/boxes', label: 'Boxes & QR codes', cap: 'boxes.view' },
  { path: '/admin/tracking', label: 'Traçabilité', cap: 'tracking.view' },
];

const ROLE_LABELS: Record<string, string> = {
  ADMIN_GENERAL: 'Administrateur général',
  RESPONSABLE_BOUTIQUE: 'Responsable Boutique',
  GESTIONNAIRE_CATALOGUE: 'Catalogue et stocks',
  GESTIONNAIRE_COMMANDES: 'Commandes et retraits',
  MARKETING: 'Marketing / Communication',
  STATS_AUDIT: 'Statistiques / audit',
};

@Component({
  selector: 'app-admin-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, DemoBanner],
  template: `
    <a class="skip-link" href="#admin-main">Aller au contenu</a>
    <div class="shell">
      <aside class="side" [class.open]="open()">
        <div class="side-head">
          <a routerLink="/admin" class="brand"><span>INP-HB</span> Administration</a>
          <button type="button" class="close" (click)="open.set(false)" aria-label="Fermer le menu">
            ×
          </button>
        </div>
        <nav aria-label="Modules d’administration">
          @for (item of nav(); track item.path) {
            <a [routerLink]="item.path" routerLinkActive="on">{{ item.label }}</a>
          }
        </nav>
        <div class="side-foot small">
          <p class="muted">
            Comptes et rôles : <a href="/django-admin/" rel="noopener">Django Admin</a> (outil
            technique)
          </p>
          <a routerLink="/" class="muted">Voir la boutique</a>
        </div>
      </aside>
      <div class="main">
        <app-demo-banner variant="admin" />
        <header class="top">
          <button
            type="button"
            class="burger btn btn-sm"
            (click)="open.set(true)"
            aria-label="Ouvrir le menu"
          >
            Menu
          </button>
          @if (auth.user(); as u) {
            <div class="who">
              <span class="name">{{ u.first_name }} {{ u.last_name }}</span>
              <span class="small muted">{{ roles() }}</span>
            </div>
          }
          <a routerLink="/admin/mot-de-passe" class="btn btn-sm btn-ghost">Mot de passe</a>
          <button type="button" class="btn btn-sm" (click)="logout()" [disabled]="leaving()">
            Se déconnecter
          </button>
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
      grid-template-columns: 240px 1fr;
      min-height: 100dvh;
      background: var(--surface);
    }
    .side {
      background: var(--ink);
      color: #dfe7e2;
      display: flex;
      flex-direction: column;
      padding: 1.25rem 0.75rem;
      position: sticky;
      top: 0;
      height: 100dvh;
    }
    .side-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 0 0.5rem 1.25rem;
    }
    .brand {
      color: var(--white);
      text-decoration: none;
      font-weight: 700;
    }
    .brand span {
      color: #6fd49d;
      font-weight: 800;
    }
    .close {
      display: none;
      background: none;
      border: 0;
      color: inherit;
      font-size: 1.5rem;
      cursor: pointer;
    }
    nav {
      display: grid;
      gap: 0.125rem;
    }
    nav a {
      padding: 0.625rem 0.75rem;
      border-radius: var(--r-sm);
      color: #dfe7e2;
      text-decoration: none;
      font-weight: 600;
      font-size: var(--fs-sm);
    }
    nav a:hover {
      background: rgba(255, 255, 255, 0.08);
      color: var(--white);
    }
    nav a.on {
      background: var(--green);
      color: var(--white);
    }
    .side-foot {
      margin-top: auto;
      padding: 0 0.5rem;
      display: grid;
      gap: 0.5rem;
    }
    .side-foot a,
    .side-foot .muted {
      color: #a9b8b0;
    }
    .main {
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
    .top {
      display: flex;
      align-items: center;
      gap: 1rem;
      justify-content: flex-end;
      padding: 0.75rem clamp(1rem, 3vw, 2rem);
      background: var(--white);
      border-bottom: 1px solid var(--line);
    }
    .who {
      display: grid;
      text-align: right;
      line-height: 1.3;
    }
    .name {
      font-weight: 700;
      font-size: var(--fs-sm);
    }
    .burger {
      display: none;
      margin-right: auto;
    }
    .content {
      padding: clamp(1rem, 3vw, 2rem);
      flex: 1;
    }
    .content:focus {
      outline: none;
    }
    @media (max-width: 900px) {
      .shell {
        grid-template-columns: 1fr;
      }
      .side {
        position: fixed;
        z-index: 60;
        inset: 0 auto 0 0;
        width: 260px;
        transform: translateX(-100%);
        transition: transform 0.2s var(--ease);
      }
      .side.open {
        transform: none;
        box-shadow: 0 0 0 100vmax rgba(21, 34, 27, 0.4);
      }
      .close,
      .burger {
        display: inline-flex;
      }
    }
  `,
})
export class AdminLayout {
  protected auth = inject(AdminAuthService);
  private router = inject(Router);
  protected open = signal(false);
  protected leaving = signal(false);
  /** Pendant un changement de mot de passe obligatoire, aucun module n'est proposé. */
  protected nav = computed(() =>
    this.auth.mustChangePassword()
      ? []
      : NAV.filter((n) => this.auth.user()?.capabilities.includes(n.cap)),
  );
  protected roles = computed(() =>
    (this.auth.user()?.roles ?? []).map((r) => ROLE_LABELS[r] ?? r).join(', '),
  );

  constructor() {
    this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe(() => this.open.set(false));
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