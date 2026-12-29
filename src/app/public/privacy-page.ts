import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CustomerAuthService } from '../core/customer/customer-auth';
import { CartStore } from '../core/services/cart.store';
import { PrivacyService } from '../core/services/privacy.service';
import { AppConfigService } from '../core/services/public-api.service';
import { VisitorIdService } from '../core/services/visitor-id.service';
import { removeKey } from '../core/util/storage';
import { ConfirmService } from '../shared/ui/confirm';
import { FrDatePipe } from '../shared/ui/format';
import { ToastService } from '../shared/ui/toast';

/**
 * Description factuelle du fonctionnement du site et réglages du visiteur.
 * Ce n'est pas la politique de confidentialité : celle-ci est rédigée et publiée par l'INP-HB.
 */
@Component({
  selector: 'app-privacy-page',
  imports: [RouterLink, FrDatePipe],
  template: `
    <div class="container page narrow">
      <h1>Vos données sur ce site</h1>
      <p class="notice">
        Cette page décrit le fonctionnement technique du site et vous permet de régler la mesure
        d’audience. Elle ne remplace pas la
        <a routerLink="/informations/confidentialite">politique de confidentialité</a>, rédigée et
        publiée par l’INP-HB.
      </p>

      <section class="panel choice" aria-labelledby="choix">
        <h2 id="choix">Mesure d’audience des vitrines</h2>
        <p>
          Seuls les scans des QR codes des vitrines sont enregistrés : vos consultations de pages et
          votre panier ne le sont pas. Quand la mesure est active, un identifiant de visite anonyme
          accompagne chaque requête. La Boutique sait ainsi combien de visiteurs différents chaque
          vitrine attire et combien de commandes elle génère.
        </p>
        <label class="switch">
          <input
            type="checkbox"
            role="switch"
            [checked]="privacy.measurement()"
            (change)="toggle($any($event.target).checked)"
          />
          <span class="track" aria-hidden="true"><span class="thumb"></span></span>
          <span class="lbl">{{
            privacy.measurement() ? 'Mesure active' : 'Mesure désactivée'
          }}</span>
        </label>
        @if (privacy.updatedAt()) {
          <p class="small muted">Dernier choix enregistré le {{ privacy.updatedAt() | frDate }}.</p>
        }
        <p class="small muted">
          Mesure désactivée : aucun identifiant n’est envoyé. Ouvrir un QR code reste compté une
          fois par le serveur (c’est ce qui ouvre la boutique ou la fiche du produit), sans pouvoir
          être relié à vos autres visites. Ce réglage concerne ce navigateur ; l’application mobile
          a le sien.
        </p>
      </section>

      <section aria-labelledby="local">
        <h2 id="local">Ce qui est enregistré dans votre navigateur</h2>
        <p>
          Le site n’utilise aucun cookie. Les éléments ci-dessous sont stockés dans votre navigateur
          et ne sont lus que par ce site.
        </p>
        <div class="table-wrap">
          <table class="table fiches">
            <thead>
              <tr>
                <th scope="col">Élément</th>
                <th scope="col">Utilité</th>
                <th scope="col">Durée</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td data-label="Élément">Identifiant de visite anonyme</td>
                <td data-label="Utilité">
                  Mesure des vitrines, lien entre un scan et une commande
                </td>
                <td data-label="Durée">Jusqu’à ce que vous le renouveliez ou l’effaciez</td>
              </tr>
              <tr>
                <td data-label="Élément">Panier</td>
                <td data-label="Utilité">Retrouver vos articles d’une visite à l’autre</td>
                <td data-label="Durée">Jusqu’à la commande ou à l’effacement</td>
              </tr>
              <tr>
                <td data-label="Élément">Vitrine scannée, dernière commande</td>
                <td data-label="Utilité">
                  Attribuer l’achat à la bonne vitrine, afficher la confirmation
                </td>
                <td data-label="Durée">Fermeture de l’onglet</td>
              </tr>
              <tr>
                <td data-label="Élément">Session de compte client</td>
                <td data-label="Utilité">Rester connecté à votre espace</td>
                <td data-label="Durée">Jusqu’à la déconnexion</td>
              </tr>
              <tr>
                <td data-label="Élément">Vos choix de confidentialité</td>
                <td data-label="Utilité">Mémoriser ce réglage</td>
                <td data-label="Durée">Jusqu’à l’effacement</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="small muted">
          La police de caractères est hébergée sur le site : aucun appel n’est fait à un service
          tiers.
        </p>
      </section>

      <section aria-labelledby="sent">
        <h2 id="sent">Ce qui est transmis à la Boutique</h2>
        <dl class="facts">
          <div>
            <dt>Scans de QR code</dt>
            <dd>
              Vitrine, article éventuel, canal (web ou application) et heure, associés à
              l’identifiant anonyme. Ni nom ni téléphone. Le personnel ne voit que des totaux.
              Conservation prévue de 730 jours par défaut, durée fixée par l’INP-HB.
            </dd>
          </div>
          <div>
            <dt>Commandes</dt>
            <dd>
              Prénom, nom, téléphone, e-mail facultatif et message éventuel, pour préparer la
              commande et vous la remettre. L’identifiant de visite est rattaché à la commande pour
              l’attribuer à une vitrine.
            </dd>
          </div>
          <div>
            <dt>Livraison et position</dt>
            <dd>
              Adresse, repère et, seulement si vous appuyez sur « Partager ma position exacte », la
              position de votre appareil à cet instant (jamais de suivi). Elle est montrée à la
              Boutique et au livreur qui prend votre commande, qui peut l’ouvrir dans Google Maps
              pour établir son itinéraire.
            </dd>
          </div>
          <div>
            <dt>Compte client</dt>
            <dd>
              E-mail, nom, téléphone, préférences de retrait et de notification, consentement aux
              informations commerciales (désactivé par défaut). Le mot de passe n’est jamais
              conservé en clair : le serveur n’en garde qu’une empreinte illisible.
            </dd>
          </div>
        </dl>
      </section>

      <section class="panel" aria-labelledby="actions">
        <h2 id="actions">Vos actions</h2>
        <div class="row">
          <button type="button" class="btn btn-secondary btn-sm" (click)="renew()">
            Renouveler mon identifiant de visite
          </button>
          <button type="button" class="btn btn-danger btn-sm" (click)="clearAll()">
            Effacer les données de ce navigateur
          </button>
        </div>
        @if (accounts()) {
          <p class="small">
            Avec un compte client, vous pouvez télécharger vos données ou supprimer votre compte
            depuis
            <a routerLink="/compte" [queryParams]="{ onglet: 'donnees' }">votre espace</a>.
          </p>
        }
        <p class="small">
          Pour toute autre demande (accès, rectification, suppression d’une commande),
          @if (contact()) {
            contactez la Boutique : <a [href]="contactHref()">{{ contact() }}</a
            >.
          } @else {
            adressez-vous à la Boutique INP-HB Centre.
          }
        </p>
      </section>
    </div>
  `,
  styles: `
    .narrow {
      max-width: 820px;
    }
    h1 {
      font-size: var(--fs-2xl);
    }
    h2 {
      font-size: var(--fs-lg);
      margin-top: 2rem;
    }
    .panel h2 {
      margin-top: 0;
    }
    .choice,
    .panel {
      margin-top: 1.5rem;
    }
    .switch {
      display: inline-flex;
      align-items: center;
      gap: 0.75rem;
      cursor: pointer;
      margin: 0.5rem 0;
      font-weight: 700;
    }
    .switch input {
      position: absolute;
      opacity: 0;
      width: 1px;
      height: 1px;
    }
    .track {
      width: 48px;
      height: 28px;
      border-radius: 999px;
      background: var(--line-strong);
      position: relative;
      transition: background-color 0.2s;
    }
    .thumb {
      position: absolute;
      top: 3px;
      left: 3px;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: var(--white);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
      transition: transform 0.2s var(--ease);
    }
    .switch input:checked + .track {
      background: var(--green);
    }
    .switch input:checked + .track .thumb {
      transform: translateX(20px);
    }
    .switch input:focus-visible + .track {
      outline: 3px solid var(--orange);
      outline-offset: 2px;
    }
    .facts {
      display: grid;
      gap: 1rem;
      margin: 0;
    }
    .facts dt {
      font-weight: 800;
    }
    .facts dd {
      margin: 0.25rem 0 0;
      color: var(--muted);
    }
    .row {
      margin-bottom: 1rem;
    }
  `,
})
export class PrivacyPage {
  protected privacy = inject(PrivacyService);
  private visitor = inject(VisitorIdService);
  private cart = inject(CartStore);
  private customer = inject(CustomerAuthService);
  private confirm = inject(ConfirmService);
  private toast = inject(ToastService);
  private config = inject(AppConfigService).current;

  protected accounts = computed(() => this.config()?.features.customer_accounts === true);
  protected contact = computed(
    () => this.config()?.shop.contact_email || this.config()?.shop.contact_phone || '',
  );
  protected contactHref = computed(() =>
    this.contact().includes('@') ? `mailto:${this.contact()}` : `tel:${this.contact()}`,
  );
  protected busy = signal(false);

  protected toggle(on: boolean): void {
    this.privacy.setMeasurement(on);
    this.toast.show(
      on ? 'Mesure d’audience activée.' : 'Mesure d’audience désactivée pour ce navigateur.',
    );
  }

  protected renew(): void {
    this.visitor.renew();
    this.toast.show('Nouvel identifiant de visite attribué.');
  }

  protected async clearAll(): Promise<void> {
    const ok = await this.confirm.ask(
      'Effacer les données de ce navigateur ?',
      'Votre panier, votre identifiant de visite et vos choix seront supprimés, et vous serez déconnecté de votre compte client. Vos commandes déjà passées ne sont pas concernées.',
      'Effacer',
      true,
    );
    if (!ok) return;
    this.customer.logout().subscribe();
    this.cart.clear();
    this.visitor.forget();
    for (const k of ['inphb.privacy.v1', 'inphb.cart.v1']) removeKey(k);
    try {
      sessionStorage.clear();
    } catch {
      /* stockage indisponible */
    }
    this.toast.show('Données de ce navigateur effacées.');
    setTimeout(() => location.assign('/'), 800);
  }
}
