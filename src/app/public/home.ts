import {
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { environment } from '../../environments/environment';
import { ApiError, toApiError } from '../core/api/api-error';
import { Category, ProductSummary } from '../core/models/api.models';
import { AppConfigService, CatalogService } from '../core/services/public-api.service';
import { XofPipe } from '../shared/ui/format';
import { ProductCard } from '../shared/ui/product-card';
import { ProductImage } from '../shared/ui/product-image';

interface CategoryShelf {
  category: Category;
  products: ProductSummary[];
}

const STEPS = [
  {
    title: 'Scanner',
    text: 'Le QR code de la vitrine ouvre directement la fiche du produit exposé.',
  },
  {
    title: 'Choisir',
    text: 'Taille, couleur, modèle : la disponibilité est vérifiée en temps réel.',
  },
  {
    title: 'Ajouter au panier',
    text: 'Le panier garde vos articles pendant que vous parcourez la boutique.',
  },
  {
    title: 'Commander',
    text: 'Quelques coordonnées suffisent ; vous recevez une référence de commande.',
  },
  { title: 'Retirer', text: 'Présentez votre code de retrait à la Boutique INP-HB Centre.' },
];

@Component({
  selector: 'app-home',
  imports: [RouterLink, ProductCard, ProductImage, XofPipe],
  template: `
    <!-- 1. Héro : visite en boucle de la boutique, muette, avec contrôle de pause -->
    <section class="hero" aria-labelledby="hero-title">
      <video
        #bg
        class="hero-media"
        autoplay
        muted
        loop
        playsinline
        preload="metadata"
        poster="/media/boutique-boucle-affiche.webp"
        aria-hidden="true"
        tabindex="-1"
        disablepictureinpicture
      >
        <source src="/media/boutique-boucle.webm" type="video/webm" />
        <source src="/media/boutique-boucle.mp4" type="video/mp4" />
      </video>
      <div class="hero-shade" aria-hidden="true"></div>

      <div class="container hero-inner">
        <p class="brandline enter">FORMER – INNOVER – PRODUIRE</p>
        <h1 id="hero-title" class="enter">
          La boutique officielle de l’INP&#8209;HB, du campus à votre téléphone.
        </h1>
        <p class="lead enter">
          Polos, sweats, casquettes, gourdes et papeterie aux couleurs de l’Institut. Repérez un
          article dans une vitrine, scannez son QR code, commandez et retirez-le à la Boutique
          INP-HB Centre.
        </p>
        <div class="row enter">
          <a routerLink="/boutique" class="btn btn-primary btn-lg">Découvrir la boutique</a>
          <a href="#visite" class="btn btn-light btn-lg">Visiter la boutique en vidéo</a>
        </div>
        <ul class="facts enter">
          <li><span class="dot" aria-hidden="true"></span>Produits officiels</li>
          <li><span class="dot" aria-hidden="true"></span>Retrait gratuit en boutique</li>
          <li><span class="dot" aria-hidden="true"></span>Disponibilité en temps réel</li>
        </ul>
      </div>

      <button
        type="button"
        class="motion"
        (click)="toggleBackground()"
        [attr.aria-pressed]="!playing()"
      >
        @if (playing()) {
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
            <rect x="5" y="4" width="3.5" height="12" rx="1" fill="currentColor" />
            <rect x="11.5" y="4" width="3.5" height="12" rx="1" fill="currentColor" />
          </svg>
          <span>Mettre la vidéo en pause</span>
        } @else {
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
            <path d="M6 4l10 6-10 6z" fill="currentColor" />
          </svg>
          <span>Lire la vidéo</span>
        }
      </button>
    </section>

    <!-- 2. Les vitrines du campus : produits mis en avant dans l'API -->
    <section class="vitrines container" aria-labelledby="vitrines-title">
      <div class="vitrines-copy">
        <h2 id="vitrines-title">En vitrine sur le campus</h2>
        <p class="muted">
          Des boxes vitrées installées sur les sites de l’INP-HB exposent une sélection de la
          Boutique. Chaque produit y porte son propre QR code : il ouvre sa fiche et indique à la
          Boutique quelles vitrines suscitent l’intérêt.
        </p>
        @if (categories().length) {
          <ul class="chips" aria-label="Catégories">
            @for (c of categories(); track c.id) {
              <li>
                <a [routerLink]="['/boutique']" [queryParams]="{ categorie: c.slug }" class="chip">
                  {{ c.name }}
                  @if (c.product_count !== undefined) {
                    <span class="muted num">{{ c.product_count }}</span>
                  }
                </a>
              </li>
            }
          </ul>
        }
        <a routerLink="/boutique" class="link">Voir tout le catalogue</a>
      </div>

      <div class="vitrine" aria-label="Produits mis en avant">
        <div class="glass">
          @if (featuredLoading()) {
            @for (i of [1, 2, 3]; track i) {
              <div class="shelf-item skeleton"></div>
            }
          } @else if (featured().length) {
            @for (p of featured(); track p.id; let i = $index) {
              <a
                class="shelf-item"
                [class.lead-item]="i === 0"
                [routerLink]="['/produits', p.slug]"
              >
                <app-product-image
                  [src]="p.main_image?.url || p.main_image?.thumbnail_url"
                  [alt]="p.main_image?.alt || p.name"
                  [eager]="i === 0"
                />
                <span class="tag">
                  <span class="tag-name">{{ p.name }}</span>
                  <span class="price">{{ p.price_xof | xof }}</span>
                </span>
              </a>
            }
          } @else {
            <div class="vitrine-empty">
              <p>Les produits mis en avant apparaîtront ici dès leur publication.</p>
            </div>
          }
        </div>
        <div class="plinth">Box vitrée avec QR code traçable</div>
      </div>
    </section>

    <!-- 3. Le parcours, en cinq gestes -->
    <section class="concept" aria-labelledby="concept-title">
      <div class="container concept-grid">
        <div>
          <h2 id="concept-title">Du campus à la commande, en cinq gestes</h2>
          <p class="muted">
            Pas besoin de compte : vos coordonnées suffisent pour commander, et la Boutique vous
            prévient quand votre commande est prête.
          </p>
        </div>
        <ol class="steps">
          @for (s of steps; track s.title; let i = $index) {
            <li>
              <span class="n num" aria-hidden="true">{{ i + 1 }}</span>
              <h3>{{ s.title }}</h3>
              <p class="small muted">{{ s.text }}</p>
            </li>
          }
        </ol>
      </div>
    </section>

    <!-- 4. Rayons par catégorie -->
    <section class="container block" aria-labelledby="rayons-title">
      <h2 id="rayons-title" class="sr-only">Produits par catégorie</h2>
      @if (error()) {
        <div class="notice notice-error" role="alert">
          <strong>Le catalogue n’a pas pu être chargé.</strong>
          <p>{{ error()!.message }}</p>
          <button type="button" class="btn btn-secondary btn-sm" (click)="load()">Réessayer</button>
        </div>
      } @else if (shelvesLoading()) {
        <div class="grid">
          @for (i of [1, 2, 3, 4]; track i) {
            <div class="skeleton card-sk"></div>
          }
        </div>
      } @else {
        @for (shelf of shelves(); track shelf.category.id) {
          <div class="shelf">
            <div class="row-between head">
              <div>
                <h3>{{ shelf.category.name }}</h3>
                @if (shelf.category.description) {
                  <p class="small muted">{{ shelf.category.description }}</p>
                }
              </div>
              <a
                [routerLink]="['/boutique']"
                [queryParams]="{ categorie: shelf.category.slug }"
                class="link"
                >Voir la catégorie</a
              >
            </div>
            <div class="grid">
              @for (p of shelf.products; track p.id) {
                <app-product-card [product]="p" />
              }
            </div>
          </div>
        } @empty {
          <p class="muted">Aucun produit n’est publié pour le moment.</p>
        }
      }
    </section>

    <!-- 5. La boutique physique -->
    <section class="store container" aria-labelledby="store-title">
      <figure class="store-photo">
        <picture>
          <source srcset="/media/boutique-interieur.webp" type="image/webp" />
          <img
            src="/media/boutique-interieur.jpg"
            width="1080"
            height="607"
            loading="lazy"
            decoding="async"
            alt="Intérieur de la Boutique INP-HB : comptoir en bois clair, portants de polos blancs et verts, sweats sur mannequins, casquettes et gourdes en étagère, sacs verts et orange."
          />
        </picture>
      </figure>
      <div class="store-copy">
        <h2 id="store-title">{{ pickup()?.name ?? 'La Boutique INP-HB Centre' }}</h2>
        <p>
          Un espace lumineux où retrouver toute la collection, essayer les tailles et retirer vos
          commandes en ligne.
        </p>
        <dl class="store-info">
          @if (pickup()?.address) {
            <div>
              <dt>Adresse</dt>
              <dd>{{ pickup()!.address }}</dd>
            </div>
          }
          @if (pickup()?.opening_hours) {
            <div>
              <dt>Horaires</dt>
              <dd>{{ pickup()!.opening_hours }}</dd>
            </div>
          }
          <div>
            <dt>Retrait</dt>
            <dd>Gratuit, sur présentation de votre code de retrait</dd>
          </div>
        </dl>
        <div class="row">
          <a href="#visite" class="btn btn-secondary">Voir la visite virtuelle</a>
          <a routerLink="/suivi" class="btn btn-ghost">Suivre une commande</a>
        </div>
      </div>
    </section>

    <!-- 6. Visite virtuelle complète, avec le son, lancée par le visiteur -->
    <section id="visite" class="tour" aria-labelledby="tour-title">
      <div class="container tour-inner">
        <div class="tour-head">
          <h2 id="tour-title">Visite virtuelle de la boutique</h2>
          <p>Trente secondes pour faire le tour des rayons avant de venir.</p>
        </div>
        <div class="tour-frame">
          <video
            #tour
            controls
            playsinline
            preload="none"
            poster="/media/boutique-interieur.webp"
            aria-describedby="tour-caption"
          >
            <source src="/media/boutique-visite.mp4" type="video/mp4" />
            Votre navigateur ne lit pas cette vidéo.
            <a href="/media/boutique-visite.mp4">Télécharger la visite (MP4)</a>.
          </video>
        </div>
        <p id="tour-caption" class="small caption">
          Visite 3D de la Boutique INP-HB, réalisation JUNES Team. Vidéo sans dialogue, fond
          musical.
        </p>
      </div>
    </section>

    @if (latest().length) {
      <section class="container block" aria-labelledby="latest-title">
        <div class="row-between head">
          <h2 id="latest-title" class="h3">Derniers ajouts</h2>
          <a [routerLink]="['/boutique']" [queryParams]="{ tri: '-created_at' }" class="link"
            >Voir tout</a
          >
        </div>
        <div class="grid">
          @for (p of latest(); track p.id) {
            <app-product-card [product]="p" />
          }
        </div>
      </section>
    }

    <!-- 7. Application mobile -->
    <section id="application" class="app-section" aria-labelledby="app-title">
      <div class="container app-grid">
        <div>
          <h2 id="app-title">L’application mobile Boutique INP-HB</h2>
          <p>
            Toute la boutique dans votre poche : scannez une vitrine, commandez, puis suivez votre
            commande jusqu’à votre chambre ou au point de retrait.
          </p>
          <ul class="perks">
            <li>Scanner intégré : le QR d’une vitrine ouvre aussitôt la fiche du produit</li>
            <li>
              Retrait en boutique ou livraison sur le campus, à Yamoussoukro, Abidjan et à
              l’intérieur
            </li>
            <li>Paiement Wave, Orange Money, MTN ou Moov Money</li>
            <li>Suivi étape par étape, code de retrait en QR, appel du livreur</li>
            <li>Compte client : historique, fidélité, avantages et gestion de vos données</li>
            <li>Espace livreur pour prendre et livrer les commandes de sa zone</li>
          </ul>
          @if (mobileAppUrl) {
            <a [href]="mobileAppUrl" class="btn btn-accent" rel="noopener"
              >Télécharger l’application</a
            >
          } @else {
            <p class="notice">
              Les liens de téléchargement seront publiés ici dès la mise en ligne de l’application
              sur les stores.
            </p>
          }
        </div>
        <!-- Schéma illustratif du parcours, pas une capture d'écran -->
        <div class="phone" aria-hidden="true">
          <div class="screen">
            <div class="p-bar"></div>
            <div class="p-head">
              <span class="p-check">✓</span>
              <strong>Commande enregistrée</strong>
              <small>CMD-7GNF…</small>
            </div>
            <div class="p-badges">
              <span class="b-warn">En préparation</span>
              <span class="b-pay"><i>OM</i>Orange Money</span>
            </div>
            <ol class="p-steps">
              <li class="done">Commande enregistrée</li>
              <li class="done">En préparation</li>
              <li class="now">En livraison · Chambre G72</li>
              <li>Livrée</li>
            </ol>
            <div class="p-code">
              <small>Code à donner au livreur</small>
              <b>4 8 2 7</b>
            </div>
            <div class="p-nav">
              <span></span><span></span><span class="on"></span><span></span><span></span>
            </div>
          </div>
        </div>
      </div>
    </section>
  `,
  styles: `
    /* ---------- Héro vidéo ---------- */
    .hero {
      position: relative;
      isolation: isolate;
      min-height: clamp(520px, 78vh, 700px);
      display: flex;
      align-items: center;
      overflow: hidden;
      background: #0f2418;
      color: var(--white);
    }
    .hero-media {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      z-index: -2;
    }
    .hero-shade {
      position: absolute;
      inset: 0;
      z-index: -1;
      background:
        linear-gradient(
          90deg,
          rgba(8, 26, 16, 0.88) 0%,
          rgba(8, 26, 16, 0.66) 42%,
          rgba(8, 26, 16, 0.18) 78%,
          rgba(8, 26, 16, 0.05) 100%
        ),
        linear-gradient(0deg, rgba(8, 26, 16, 0.55) 0%, rgba(8, 26, 16, 0) 35%);
    }
    .hero-inner {
      padding-block: clamp(3rem, 8vw, 5rem);
    }
    .brandline {
      display: inline-block;
      margin: 0 0 1.25rem;
      padding-left: 0.875rem;
      border-left: 3px solid var(--orange);
      font-weight: 800;
      letter-spacing: 0.08em;
      font-size: var(--fs-sm);
      color: #ffd9b3;
    }
    .hero h1 {
      max-width: 17ch;
      color: var(--white);
      font-size: clamp(2.125rem, 5vw, 3.5rem);
      text-wrap: balance;
    }
    .lead {
      font-size: var(--fs-lg);
      max-width: 50ch;
      color: rgba(255, 255, 255, 0.88);
      margin-bottom: 2rem;
    }
    .btn-lg {
      min-height: 52px;
      padding-inline: 1.5rem;
      font-size: var(--fs-lg);
    }
    .btn-light {
      --btn-bg: transparent;
      --btn-fg: var(--white);
      --btn-bd: rgba(255, 255, 255, 0.7);
    }
    .btn-light:hover {
      --btn-bg: rgba(255, 255, 255, 0.12);
      --btn-bd: var(--white);
      --btn-fg: var(--white);
    }
    .facts {
      list-style: none;
      margin: 2.25rem 0 0;
      padding: 0;
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem 1.75rem;
      font-size: var(--fs-sm);
      font-weight: 600;
      color: rgba(255, 255, 255, 0.85);
    }
    .facts li {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--orange);
    }
    .enter:nth-child(2) {
      animation-delay: 60ms;
    }
    .enter:nth-child(3) {
      animation-delay: 120ms;
    }
    .enter:nth-child(4) {
      animation-delay: 180ms;
    }
    .enter:nth-child(5) {
      animation-delay: 240ms;
    }
    .motion {
      position: absolute;
      right: clamp(1rem, 3vw, 2rem);
      bottom: 1.25rem;
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.5rem 0.875rem;
      border: 1px solid rgba(255, 255, 255, 0.4);
      border-radius: 999px;
      background: rgba(8, 26, 16, 0.55);
      color: var(--white);
      font: inherit;
      font-size: var(--fs-xs);
      font-weight: 700;
      cursor: pointer;
      backdrop-filter: blur(6px);
    }
    .motion:hover {
      background: rgba(8, 26, 16, 0.8);
    }

    /* ---------- Vitrines ---------- */
    .vitrines {
      display: grid;
      grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
      gap: clamp(2rem, 5vw, 4rem);
      align-items: center;
      padding-block: clamp(3rem, 7vw, 5rem);
    }
    .chips {
      list-style: none;
      margin: 1.25rem 0 1rem;
      padding: 0;
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    .chip {
      display: inline-flex;
      gap: 0.5rem;
      padding: 0.5rem 1rem;
      border: 1.5px solid var(--line);
      border-radius: 999px;
      color: var(--ink);
      text-decoration: none;
      font-weight: 600;
      transition:
        border-color 0.15s,
        background-color 0.15s;
    }
    .chip:hover {
      border-color: var(--green);
      background: var(--green-soft);
      color: var(--green-strong);
    }
    .link {
      font-weight: 700;
      font-size: var(--fs-sm);
    }
    .vitrine {
      position: relative;
    }
    .glass {
      position: relative;
      display: grid;
      grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
      grid-template-rows: 1fr 1fr;
      gap: 0.75rem;
      aspect-ratio: 5 / 4;
      padding: 0.875rem;
      border: 3px solid var(--green);
      border-radius: var(--r-lg) var(--r-lg) 4px 4px;
      background: linear-gradient(135deg, rgba(255, 255, 255, 0.9), rgba(232, 243, 237, 0.6));
      overflow: hidden;
    }
    .glass::after {
      content: '';
      position: absolute;
      inset: 0;
      pointer-events: none;
      background: linear-gradient(
        115deg,
        transparent 38%,
        rgba(255, 255, 255, 0.55) 45%,
        transparent 52%
      );
    }
    .shelf-item {
      position: relative;
      display: block;
      border-radius: var(--r-md);
      overflow: hidden;
      background: var(--white);
      border: 1px solid var(--line);
      text-decoration: none;
      color: var(--ink);
    }
    .shelf-item.lead-item {
      grid-row: span 2;
    }
    .shelf-item app-product-image {
      --ratio: auto;
      height: 100%;
      transition: transform 0.5s var(--ease);
    }
    .shelf-item:hover app-product-image {
      transform: scale(1.04);
    }
    .tag {
      position: absolute;
      left: 0.5rem;
      right: 0.5rem;
      bottom: 0.5rem;
      display: flex;
      justify-content: space-between;
      gap: 0.5rem;
      align-items: center;
      padding: 0.375rem 0.625rem;
      background: rgba(255, 255, 255, 0.94);
      border-radius: var(--r-sm);
      font-size: var(--fs-xs);
    }
    .tag-name {
      font-weight: 700;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .plinth {
      margin: 0 6%;
      padding: 0.5rem;
      text-align: center;
      background: var(--ink);
      color: var(--white);
      font-size: var(--fs-xs);
      font-weight: 700;
      border-radius: 0 0 var(--r-sm) var(--r-sm);
    }
    .vitrine-empty {
      grid-column: 1 / -1;
      grid-row: 1 / -1;
      display: grid;
      place-content: center;
      text-align: center;
      padding: 1rem;
    }
    .vitrine-empty p {
      color: var(--muted);
      max-width: 30ch;
      font-size: var(--fs-sm);
      margin: 0;
    }

    /* ---------- Parcours ---------- */
    .concept {
      background: var(--surface);
    }
    .concept-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
      gap: clamp(1.5rem, 4vw, 3rem);
      padding-block: clamp(2.5rem, 6vw, 4.5rem);
    }
    .steps {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
    }
    .steps li {
      position: relative;
      padding: 0 1rem 0 0;
    }
    .steps li::before {
      content: '';
      position: absolute;
      top: 1.125rem;
      left: 2.5rem;
      right: 0.25rem;
      height: 2px;
      background: var(--line-strong);
    }
    .steps li:last-child::before {
      display: none;
    }
    .n {
      position: relative;
      z-index: 1;
      display: grid;
      place-items: center;
      width: 2.25rem;
      height: 2.25rem;
      border-radius: 50%;
      background: var(--green);
      color: var(--white);
      font-weight: 800;
      margin-bottom: 0.75rem;
    }
    .steps li:last-child .n {
      background: var(--orange);
      color: var(--ink);
    }
    .steps h3 {
      font-size: var(--fs-md);
      margin-bottom: 0.25rem;
    }

    /* ---------- Rayons ---------- */
    .block {
      padding-block: clamp(2.5rem, 6vw, 4rem) 1rem;
    }
    .head {
      margin-bottom: 1rem;
      align-items: flex-end;
    }
    .head h3,
    .head h2 {
      margin: 0;
    }
    .head p {
      margin: 0.25rem 0 0;
    }
    .shelf {
      margin-bottom: 2.5rem;
    }
    .grid {
      display: grid;
      gap: 1rem;
      grid-template-columns: repeat(auto-fill, minmax(min(220px, 100%), 1fr));
    }
    .card-sk {
      aspect-ratio: 3 / 4;
    }
    .h3 {
      font-size: var(--fs-xl);
    }

    /* ---------- Boutique physique ---------- */
    .store {
      display: grid;
      grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
      gap: clamp(1.5rem, 4vw, 3.5rem);
      align-items: center;
      padding-block: clamp(2.5rem, 6vw, 4rem);
    }
    .store-photo {
      margin: 0;
      border-radius: var(--r-lg);
      overflow: hidden;
      box-shadow: 0 24px 50px -24px rgba(21, 34, 27, 0.45);
    }
    .store-photo img {
      width: 100%;
      height: auto;
      aspect-ratio: 1080 / 607;
      object-fit: cover;
    }
    .store-info {
      display: grid;
      gap: 0.625rem;
      margin: 1.25rem 0 1.5rem;
    }
    .store-info div {
      display: grid;
      grid-template-columns: 6rem minmax(0, 1fr);
      gap: 0.75rem;
    }
    .store-info dt {
      font-weight: 700;
      color: var(--muted);
      font-size: var(--fs-sm);
    }
    .store-info dd {
      margin: 0;
    }

    /* ---------- Visite virtuelle ---------- */
    .tour {
      background: var(--ink);
      color: var(--white);
    }
    .tour-inner {
      padding-block: clamp(2.5rem, 6vw, 4.5rem);
      display: grid;
      gap: 1.25rem;
      justify-items: center;
      text-align: center;
    }
    .tour h2 {
      color: var(--white);
      margin: 0;
    }
    .tour-head p {
      margin: 0.5rem 0 0;
      color: rgba(255, 255, 255, 0.75);
    }
    .tour-frame {
      width: min(960px, 100%);
      border-radius: var(--r-lg);
      overflow: hidden;
      border: 1px solid rgba(255, 255, 255, 0.15);
      background: #000;
    }
    .tour-frame video {
      display: block;
      width: 100%;
      aspect-ratio: 16 / 9;
    }
    .caption {
      margin: 0;
      color: rgba(255, 255, 255, 0.6);
    }
    .tour a {
      color: #8fdcb2;
    }

    /* ---------- Application ---------- */
    .app-section {
      background: var(--green);
      color: var(--white);
    }
    .app-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
      gap: 3rem;
      align-items: center;
      padding-block: clamp(2.5rem, 6vw, 4rem);
    }
    .app-section h2 {
      color: var(--white);
    }
    .perks {
      padding-left: 1.25rem;
      margin: 0 0 1.5rem;
      display: grid;
      gap: 0.375rem;
    }
    .app-section .notice {
      background: rgba(255, 255, 255, 0.12);
      border-color: rgba(255, 255, 255, 0.25);
      color: var(--white);
    }
    .phone {
      justify-self: center;
      width: 220px;
      padding: 10px;
      border-radius: 34px;
      background: var(--ink);
      box-shadow: 0 30px 60px rgba(0, 0, 0, 0.25);
    }
    .screen {
      border-radius: 26px;
      background: var(--white);
      padding: 14px;
      display: grid;
      gap: 10px;
    }
    .p-bar {
      height: 8px;
      width: 40%;
      border-radius: 4px;
      background: var(--line);
      justify-self: center;
    }
    .screen {
      font-size: 11px;
      color: var(--ink);
    }
    .p-head {
      display: grid;
      justify-items: center;
      gap: 2px;
      text-align: center;
    }
    .p-check {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      background: var(--green);
      color: var(--white);
      font-weight: 800;
      margin-bottom: 2px;
    }
    .p-head strong {
      font-size: 13px;
    }
    .p-head small {
      color: var(--muted);
      font-weight: 600;
    }
    .p-badges {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      justify-content: center;
    }
    .p-badges span {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 700;
    }
    .b-warn {
      background: var(--orange-soft, #fff2e5);
      color: #8a4500;
    }
    .b-pay {
      background: var(--surface);
      border: 1px solid var(--line);
    }
    .b-pay i {
      font-style: normal;
      font-size: 8px;
      color: var(--white);
      background: #f47a00;
      border-radius: 3px;
      padding: 1px 3px;
    }
    .p-steps {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 7px;
    }
    .p-steps li {
      position: relative;
      padding-left: 20px;
      color: var(--muted);
    }
    .p-steps li::before {
      content: '';
      position: absolute;
      left: 0;
      top: 1px;
      width: 12px;
      height: 12px;
      border-radius: 50%;
      border: 1.5px solid var(--line);
      box-sizing: border-box;
    }
    .p-steps li.done,
    .p-steps li.now {
      color: var(--ink);
      font-weight: 700;
    }
    .p-steps li.done::before {
      background: var(--green);
      border-color: var(--green);
    }
    .p-steps li.now::before {
      border: 3.5px solid var(--green);
    }
    .p-code {
      display: grid;
      justify-items: center;
      gap: 2px;
      padding: 8px;
      border-radius: 10px;
      border: 1.5px solid var(--green);
      background: var(--green-soft);
    }
    .p-code small {
      font-size: 9.5px;
      font-weight: 600;
    }
    .p-code b {
      font-size: 17px;
      letter-spacing: 0.08em;
      color: var(--green);
    }
    .p-nav {
      display: flex;
      justify-content: space-around;
      padding-top: 8px;
      border-top: 1px solid var(--line);
    }
    .p-nav span {
      width: 14px;
      height: 14px;
      border-radius: 4px;
      background: var(--line);
    }
    .p-nav span.on {
      width: 26px;
      border-radius: 7px;
      background: var(--green-soft);
      box-shadow:
        inset 0 0 0 4px var(--green-soft),
        inset 0 0 0 7px var(--green);
    }

    @media (max-width: 900px) {
      .vitrines,
      .concept-grid,
      .store,
      .app-grid {
        grid-template-columns: minmax(0, 1fr);
      }
      .steps {
        grid-template-columns: minmax(0, 1fr);
        gap: 1rem;
      }
      .steps li {
        display: grid;
        grid-template-columns: 2.25rem minmax(0, 1fr);
        column-gap: 0.875rem;
        padding: 0;
      }
      .steps li::before {
        top: 2.25rem;
        bottom: -1rem;
        left: 1.0625rem;
        right: auto;
        width: 2px;
        height: auto;
      }
      .steps .n {
        grid-row: span 2;
        margin: 0;
      }
      .phone {
        display: none;
      }
    }
    @media (max-width: 640px) {
      .hero {
        min-height: 560px;
        align-items: flex-end;
      }
      .hero-shade {
        background: linear-gradient(
          0deg,
          rgba(8, 26, 16, 0.92) 0%,
          rgba(8, 26, 16, 0.7) 55%,
          rgba(8, 26, 16, 0.35) 100%
        );
      }
      .hero-inner {
        padding-bottom: 4.5rem;
      }
      .btn-lg {
        width: 100%;
      }
      .motion span {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip: rect(0 0 0 0);
      }
      .motion {
        padding: 0.625rem;
      }
      .grid {
        grid-auto-flow: column;
        grid-template-columns: none;
        grid-auto-columns: clamp(150px, 44%, 200px);
        gap: 0.75rem;
        margin-inline: -1rem;
        padding: 0 1rem 0.5rem;
        overflow-x: auto;
        scroll-snap-type: x proximity;
        scroll-padding-inline: 1rem;
        scrollbar-width: none;
      }
      .grid > * {
        scroll-snap-align: start;
      }
      .head {
        flex-wrap: nowrap;
      }
      .head .link {
        flex: none;
      }
      .tag {
        display: grid;
        gap: 0;
        padding: 0.25rem 0.5rem;
        inset: auto 0.375rem 0.375rem;
        line-height: 1.3;
      }
      .glass {
        aspect-ratio: 1;
        padding: 0.625rem;
      }
      .store .row .btn {
        flex: 1 1 100%;
      }
    }
  `,
})
export class HomePage {
  private catalog = inject(CatalogService);
  private config = inject(AppConfigService);
  private bg = viewChild<ElementRef<HTMLVideoElement>>('bg');

  protected steps = STEPS;
  protected mobileAppUrl = environment.mobileAppUrl;
  protected playing = signal(true);
  protected pickup = computed(() => this.config.current()?.pickup_points[0] ?? null);

  protected featured = signal<ProductSummary[]>([]);
  protected featuredLoading = signal(true);
  protected categories = signal<Category[]>([]);
  protected shelves = signal<CategoryShelf[]>([]);
  protected latest = signal<ProductSummary[]>([]);
  protected shelvesLoading = signal(true);
  protected error = signal<ApiError | null>(null);

  constructor() {
    this.load();
    // La vidéo de fond ne démarre pas si le visiteur a demandé moins d'animations.
    afterNextRender(() => {
      const video = this.bg()?.nativeElement;
      if (!video) return;
      video.muted = true; // requis par les navigateurs pour la lecture automatique
      const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (reduce) {
        video.removeAttribute('autoplay');
        video.pause();
        this.playing.set(false);
      } else {
        video.play().catch(() => this.playing.set(false));
      }
    });
  }

  protected toggleBackground(): void {
    const video = this.bg()?.nativeElement;
    if (!video) return;
    if (video.paused) {
      video.play().then(
        () => this.playing.set(true),
        () => this.playing.set(false),
      );
    } else {
      video.pause();
      this.playing.set(false);
    }
  }

  load(): void {
    this.error.set(null);
    this.featuredLoading.set(true);
    this.shelvesLoading.set(true);

    this.catalog
      .products({ featured: true, page_size: 3 })
      .pipe(catchError(() => of({ results: [] as ProductSummary[] })))
      .subscribe((r) => {
        this.featured.set(r.results.slice(0, 3));
        this.featuredLoading.set(false);
      });

    this.catalog
      .categories()
      .pipe(
        switchMap((cats) => {
          this.categories.set(cats);
          const top = cats
            .filter((c) => c.product_count === undefined || c.product_count > 0)
            .slice(0, 3);
          const shelves$ = top.length
            ? forkJoin(
                top.map((c) =>
                  this.catalog
                    .products({ category: c.slug, page_size: 4 })
                    .pipe(map((r) => ({ category: c, products: r.results }))),
                ),
              )
            : of([] as CategoryShelf[]);
          return forkJoin({
            shelves: shelves$,
            latest: this.catalog
              .products({ ordering: '-created_at', page_size: 4 })
              .pipe(map((r) => r.results)),
          });
        }),
      )
      .subscribe({
        next: ({ shelves, latest }) => {
          this.shelves.set(shelves.filter((s) => s.products.length));
          this.latest.set(latest);
          this.shelvesLoading.set(false);
        },
        error: (e) => {
          this.error.set(toApiError(e));
          this.shelvesLoading.set(false);
        },
      });
  }
}
