/**
 * Configuration de production.
 * Les valeurs sont remplacées au déploiement ; aucune clé secrète ne doit figurer ici.
 */
export const environment = {
  production: true,
  /** Base de l'API Django REST Framework, préfixe /api/v1 inclus, sans barre finale. */
  apiBaseUrl: 'https://boutique-officiel-inphb-backend.onrender.com/api/v1',
  /** Lien vers l'application mobile. null tant qu'aucun lien de store réel n'existe. */
  mobileAppUrl: null as string | null,
  /**
   * MODE DÉMONSTRATION : l'API est simulée dans le navigateur avec des données fictives
   * (src/app/demo/). Un bandeau l'indique sur chaque page.
   * Désactivé : le site appelle l'API Django. Démonstration sans serveur : npm run start:demo.
   */
  demoData: false,
  /**
   * Comptes clients (Phase 2) : true = connexion obligatoire avant de valider une commande.
   * false = l'achat invité reste possible, la connexion est proposée (décision D04).
   * Sans effet tant que le serveur annonce features.customer_accounts = false.
   */
  requireAccountForCheckout: false,
};
