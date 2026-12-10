import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { catchError, filter, of } from 'rxjs';
import { CartStore } from '../core/services/cart.store';
import { AppConfigService, CatalogService } from '../core/services/public-api.service';
import { DemoBanner } from '../demo/demo-banner';
import { CustomerAuthService } from '../core/customer/customer-auth';
import { PrivacyNotice } from '../shared/ui/privacy-notice';

@Component({
  selector: 'app-public-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, DemoBanner, PrivacyNotice],
  template: `
    <a class="skip-link" href="#contenu">Aller au contenu</a>
    <app-demo-banner />
    <header class="header">
      <div class="container bar">
        <a routerLink="/" class="brand" aria-label="Boutique INP-HB, accueil">
          <!-- Remplacer par le logo officiel : public/brand/logo-inphb.svg (non fourni) -->
          <span class="mark" aria-hidden="true">INP-HB</span>
          <span class="word">Boutique</span>
        </a>

        <nav class="nav" aria-label="Navigation principale">
          <a routerLink="/" routerLinkActive="on" [routerLinkActiveOptions]="{ exact: true }"
            >Accueil</a
          >
          <a routerLink="/boutique" routerLinkActive="on">Boutique</a>
          <div class="cats">
            <button
              type="button"
              class="cats-btn"
              [attr.aria-expanded]="catsOpen()"
              aria-controls="menu-categories"
              (click)="catsOpen.set(!catsOpen())"
            >
              Catégories <span aria-hidden="true">▾</span>
            </button>
            @if (catsOpen()) {
              <ul id="menu-categories" class="cats-menu" (keydown.escape)="catsOpen.set(false)">
                @for (c of categories(); track c.id) {
                  <li>
                    <a
                      [routerLink]="['/boutique']"
                      [queryParams]="{ categorie: c.slug }"
                      (click)="catsOpen.set(false)"
                      >{{ c.name }}</a
                    >
                  </li>
                } @empty {
                  <li class="muted small pad">Aucune catégorie disponible.</li>
                }
              </ul>
            }
          </div>
          <a routerLink="/suivi" routerLinkActive="on">Suivre une commande</a>
        </nav>

        <form class="search" role="search" (submit)="search($event, q.value)">
          <label for="q" class="sr-only">Rechercher un produit</label>
          <input
            #q
            id="q"
            class="input"
            type="search"
            placeholder="Rechercher"
            autocomplete="off"
          />
          <button class="btn btn-ghost btn-sm" type="submit" aria-label="Lancer la recherche">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2" />
              <path d="M20 20l-4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
            </svg>
          </button>
        </form>

        @if (accountsEnabled()) {
          <a
            [routerLink]="customer.isAuthenticated() ? '/compte' : '/connexion'"
            class="account"
            [attr.aria-label]="
              customer.isAuthenticated() ? 'Mon compte, ' + customer.displayName() : 'Se connecter'
            "
          >
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2" />
              <path
                d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
              />
            </svg>
            <span class="label">{{
              customer.isAuthenticated() ? customer.displayName() : 'Se connecter'
            }}</span>
          </a>
        }

        <a
          routerLink="/panier"
          class="cart"
          [attr.aria-label]="'Panier, ' + cart.count() + ' article(s)'"
        >
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path
              d="M3 4h2l2.2 11.2a2 2 0 0 0 2 1.6h7.6a2 2 0 0 0 2-1.5L20.5 8H6"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linejoin="round"
            />
            <circle cx="10" cy="20" r="1.4" fill="currentColor" />
            <circle cx="17" cy="20" r="1.4" fill="currentColor" />
          </svg>
          <span class="label">Panier</span>
          @if (cart.count() > 0) {
            <span class="count num">{{ cart.count() }}</span>
          }
        </a>

        <button
          type="button"
          class="burger"
          [attr.aria-expanded]="menuOpen()"
          aria-controls="menu-mobile"
          (click)="menuOpen.set(!menuOpen())"
        >
          <span class="sr-only">Menu</span>
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
            <path
              d="M4 7h16M4 12h16M4 17h16"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
            />
          </svg>
        </button>
      </div>

      @if (menuOpen()) {
        <div id="menu-mobile" class="mobile">
          <form class="search-m" role="search" (submit)="search($event, qm.value)">
            <label for="qm" class="sr-only">Rechercher un produit</label>
            <input #qm id="qm" class="input" type="search" placeholder="Rechercher un produit" />
            <button class="btn btn-primary" type="submit">Rechercher</button>
          </form>
          <nav aria-label="Navigation mobile">
            <a routerLink="/">Accueil</a>
            <a routerLink="/boutique">Toute la boutique</a>
            @for (c of categories(); track c.id) {
              <a class="sub" [routerLink]="['/boutique']" [queryParams]="{ categorie: c.slug }">{{
                c.name
              }}</a>
            }
            <a routerLink="/suivi">Suivre une commande</a>
            @if (accountsEnabled()) {
              @if (customer.isAuthenticated()) {
                <a routerLink="/compte">Mon compte</a>
                <a routerLink="/commandes">Mes commandes</a>
              } @else {
                <a routerLink="/connexion">Se connecter</a>
                <a routerLink="/inscription">Créer un compte</a>
              }
            }
          </nav>
        </div>
      }
    </header>

    <main id="contenu" tabindex="-1">
      <router-outlet />
    </main>

    <footer class="footer">
      <div class="slogan" aria-label="Devise de l'INP-HB">
        <div class="container">FORMER – INNOVER – PRODUIRE</div>
      </div>
      <div class="container cols">
        <div>
          <p class="f-title">Boutique INP-HB</p>
          <p class="small">
            Les produits de l’Institut National Polytechnique Félix Houphouët-Boigny, exposés sur le
            campus et disponibles en ligne.
          </p>
        </div>
        <div>
          <p class="f-title">Acheter</p>
          <ul>
            <li><a routerLink="/boutique">Catalogue</a></li>
            <li><a routerLink="/panier">Panier</a></li>
            <li><a routerLink="/suivi">Suivre une commande</a></li>
          </ul>
        </div>
        <div>
          <p class="f-title">Contact</p>
          @if (config()?.shop; as shop) {
            <ul>
              @if (shop.contact_phone) {
                <li>
                  <a [href]="'tel:' + shop.contact_phone">{{ shop.contact_phone }}</a>
                </li>
              }
              @if (shop.contact_email) {
                <li>
                  <a [href]="'mailto:' + shop.contact_email">{{ shop.contact_email }}</a>
                </li>
              }
              @if (!shop.contact_phone && !shop.contact_email) {
                <li class="small">Coordonnées à publier par la Boutique.</li>
              }
            </ul>
          } @else {
            <p class="small">Coordonnées indisponibles pour le moment.</p>
          }
          @for (p of config()?.pickup_points ?? []; track p.id) {
            <p class="small">
              Retrait : {{ p.name }}
              @if (p.opening_hours) {
                — {{ p.opening_hours }}
              }
            </p>
          }
        </div>
        <div>
          <p class="f-title">Informations</p>
          <ul>
            <li><a routerLink="/informations/mentions-legales">Mentions légales</a></li>
            <li><a routerLink="/informations/confidentialite">Politique de confidentialité</a></li>
            <li><a routerLink="/informations/cgv">Conditions générales de vente</a></li>
            <li><a routerLink="/donnees-personnelles">Vos données sur ce site</a></li>
          </ul>
        </div>
      </div>
      <div class="container legal small">
        © Institut National Polytechnique Félix Houphouët-Boigny — Yamoussoukro
      </div>
    </footer>
    <app-privacy-notice />
  `,
  styles: `
    .header {
      position: sticky;
      top: 0;
      z-index: 50;
      background: rgba(255, 255, 255, 0.96);
      backdrop-filter: blur(8px);
      border-bottom: 1px solid var(--line);
    }
    .bar {
      height: var(--header-h);
      display: flex;
      align-items: center;
      gap: 1.25rem;
    }
    .brand {
      display: flex;
      align-items: baseline;
      gap: 0.375rem;
      text-decoration: none;
      color: var(--ink);
      flex: none;
    }
    .mark {
      font-weight: 800;
      font-size: 1.25rem;
      color: var(--green);
      letter-spacing: -0.02em;
    }
    .word {
      font-weight: 600;
      font-size: 1.0625rem;
    }
    .nav {
      display: flex;
      gap: 0.25rem;
      align-items: center;
    }
    .nav > a,
    .cats-btn {
      padding: 0.5rem 0.75rem;
      border-radius: var(--r-sm);
      color: var(--ink);
      text-decoration: none;
      font-weight: 600;
      font-size: var(--fs-sm);
      white-space: nowrap;
    }
    .nav > a:hover,
    .cats-btn:hover {
      background: var(--surface);
    }
    .nav > a.on {
      color: var(--green);
      box-shadow: inset 0 -2px 0 var(--green);
      border-radius: 0;
    }
    .cats {
      position: relative;
    }
    .cats-btn {
      background: none;
      border: 0;
      font: inherit;
      font-weight: 600;
      font-size: var(--fs-sm);
      cursor: pointer;
    }
    .cats-menu {
      position: absolute;
      top: calc(100% + 6px);
      left: 0;
      min-width: 220px;
      list-style: none;
      margin: 0;
      padding: 0.375rem;
      background: var(--white);
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      box-shadow: 0 12px 30px rgba(21, 34, 27, 0.12);
    }
    .cats-menu a {
      display: block;
      padding: 0.5rem 0.75rem;
      border-radius: var(--r-sm);
      color: var(--ink);
      text-decoration: none;
    }
    .cats-menu a:hover {
      background: var(--green-soft);
      color: var(--green-strong);
    }
    .pad {
      padding: 0.5rem 0.75rem;
    }
    .search {
      margin-left: auto;
      display: flex;
      align-items: center;
      position: relative;
      width: min(260px, 24vw);
    }
    .search .input {
      min-height: 40px;
      padding-right: 2.75rem;
    }
    .search .btn {
      position: absolute;
      right: 2px;
    }
    .cart {
      position: relative;
      display: flex;
      align-items: center;
      gap: 0.375rem;
      padding: 0.5rem 0.625rem;
      border-radius: var(--r-sm);
      color: var(--ink);
      text-decoration: none;
      font-weight: 700;
      font-size: var(--fs-sm);
    }
    .account {
      display: flex;
      align-items: center;
      gap: 0.375rem;
      padding: 0.5rem 0.625rem;
      border-radius: var(--r-sm);
      color: var(--ink);
      text-decoration: none;
      font-weight: 700;
      font-size: var(--fs-sm);
      white-space: nowrap;
      max-width: 12rem;
    }
    .account .label {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .account:hover {
      background: var(--surface);
      color: var(--green);
    }
    .cart:hover {
      background: var(--surface);
      color: var(--green);
    }
    .count {
      min-width: 1.375rem;
      height: 1.375rem;
      padding: 0 0.375rem;
      display: inline-grid;
      place-items: center;
      border-radius: 999px;
      background: var(--orange);
      color: var(--ink);
      font-size: 0.75rem;
    }
    .burger {
      display: none;
      margin-left: 0.25rem;
      background: none;
      border: 0;
      padding: 0.5rem;
      color: var(--ink);
      cursor: pointer;
      border-radius: var(--r-sm);
    }
    .mobile {
      max-height: calc(100dvh - var(--header-h));
      overflow-y: auto;
      border-top: 1px solid var(--line);
      padding: 1rem;
      display: grid;
      gap: 1rem;
      background: var(--white);
    }
    .search-m {
      display: flex;
      gap: 0.5rem;
    }
    .mobile nav {
      display: grid;
    }
    .mobile nav a {
      padding: 0.75rem 0.25rem;
      color: var(--ink);
      text-decoration: none;
      font-weight: 600;
      border-bottom: 1px solid var(--line);
    }
    .mobile nav a.sub {
      padding-left: 1rem;
      font-weight: 500;
      color: var(--muted);
    }
    main:focus {
      outline: none;
    }
    .footer {
      margin-top: 4rem;
      background: var(--surface);
    }
    .slogan {
      background: var(--green);
      color: var(--white);
      font-weight: 800;
      letter-spacing: 0.06em;
      padding: 0.875rem 0;
      font-size: clamp(0.875rem, 2.6vw, 1.125rem);
    }
    .cols {
      display: grid;
      gap: 2rem;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      padding-block: 2.5rem 1.5rem;
    }
    .f-title {
      font-weight: 800;
      margin-bottom: 0.5rem;
    }
    .cols ul {
      list-style: none;
      padding: 0;
      margin: 0;
      display: grid;
      gap: 0.375rem;
      font-size: var(--fs-sm);
    }
    .cols a {
      color: var(--ink);
    }
    .cols a:hover {
      color: var(--green);
    }
    .legal {
      border-top: 1px solid var(--line);
      padding-block: 1rem 1.5rem;
      color: var(--muted);
    }
    @media (max-width: 1080px) {
      .nav {
        display: none;
      }
      .search {
        display: none;
      }
      .burger {
        display: inline-flex;
      }
      .cart,
      .account {
        margin-left: auto;
      }
      .account + .cart {
        margin-left: 0;
      }
    }
    @media (max-width: 640px) {
      .account .label {
        display: none;
      }
    }
    @media (max-width: 420px) {
      .cart .label {
        display: none;
      }
    }
    @media (max-width: 640px) {
      .bar {
        gap: 0.125rem;
      }
      .account,
      .cart,
      .burger {
        min-width: 44px;
        min-height: 44px;
        justify-content: center;
        align-items: center;
      }
      .burger {
        margin: 0 -0.5rem 0 0;
      }
      .cart .label {
        display: none;
      }
      .cart .count {
        position: absolute;
        top: 0.125rem;
        right: 0;
        min-width: 1.125rem;
        height: 1.125rem;
        padding: 0 0.25rem;
        font-size: 0.6875rem;
      }
      .footer {
        margin-top: 2.5rem;
      }
      .cols {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 1.5rem 1rem;
        padding-block: 1.75rem 1.25rem;
      }
      .cols > :first-child,
      .cols > :last-child {
        grid-column: 1 / -1;
      }
      .cols p:last-child {
        margin-bottom: 0;
      }
      .cols a {
        display: inline-block;
        padding-block: 0.25rem;
      }
      .cols ul {
        gap: 0.125rem;
      }
    }
  `,
})
export class PublicLayout {
  protected cart = inject(CartStore);
  private router = inject(Router);
  private catalog = inject(CatalogService);
  private configSvc = inject(AppConfigService);

  protected menuOpen = signal(false);
  protected catsOpen = signal(false);
  protected categories = toSignal(this.catalog.categories().pipe(catchError(() => of([]))), {
    initialValue: [],
  });
  protected config = this.configSvc.current;
  protected customer = inject(CustomerAuthService);
  protected accountsEnabled = computed(() => this.config()?.features.customer_accounts === true);

  constructor() {
    // Session client conservée d'une visite à l'autre (jeton de renouvellement).
    this.customer.restore().subscribe();
    this.configSvc
      .load()
      .pipe(catchError(() => of(null)))
      .subscribe((c) => this.cart.setLimit(c?.limits.max_qty_per_line));
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      this.menuOpen.set(false);
      this.catsOpen.set(false);
    });
  }

  protected search(e: Event, value: string): void {
    e.preventDefault();
    const q = value.trim();
    this.router.navigate(['/boutique'], { queryParams: q ? { recherche: q } : {} });
  }
}
