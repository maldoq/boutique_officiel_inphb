/** Configuration de développement local (API sur le poste, port 8000). */
export const environment = {
  production: false,
  apiBaseUrl: 'boutique-officiel-inphb-backend.onrender.com/api/v1',
  mobileAppUrl: null as string | null,
  /**
   * MODE DÉMONSTRATION : true = données fictives servies par src/app/demo/ (aucun appel réseau).
   * false : API Django (ou API simulée tools/mock-api) sur le port 8000. Démonstration : npm run start:demo.
   */
  demoData: false,
  /**
   * Comptes clients (Phase 2) : true = connexion obligatoire avant de valider une commande.
   * false = l'achat invité reste possible, la connexion est proposée (décision D04).
   * Sans effet tant que le serveur annonce features.customer_accounts = false.
   */
  requireAccountForCheckout: false,
};