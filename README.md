# Boutique INP-HB — Frontend Web (Angular)

Boutique publique et espace d’administration de la Boutique INP-HB, connectés à l’API
Django REST Framework (`/api/v1/`) décrite dans la *Spécification backend*.

## Prérequis

- Node.js **22.22.3+ ou 24.15+** (exigé par Angular 22).
- npm 10+. Installer avec **`npm ci`** (lockfile) : sur npm 10.9.7, `npm install` sans
  lockfile peut échouer (« Cannot read properties of null (reading 'edgesOut') »).

Versions épinglées exactement : Angular 22.2.2, TypeScript 6.0.3, Vitest 5.0.3,
police Manrope auto-hébergée (`@fontsource-variable/manrope` 5.3.0, aucun appel à Google Fonts).

## Démarrage

```bash
npm ci
npm start                      # http://localhost:4200 — API attendue sur http://localhost:8000/api/v1
npm run build                  # build de production → dist/boutique-web
npm test                       # tests unitaires Vitest
npm run start:demo             # démonstration sans serveur (données fictives dans le navigateur)
npm run build:demo             # build de démonstration (présentation COPIL) — jamais en production
```

`npm start` et `npm run build` utilisent l’**API Django réelle** (`demoData: false`). Le mode
démonstration est isolé dans `environment.demo.ts` : il ne peut plus partir en production par oubli.

L’URL de l’API se règle dans `src/environments/` :

| Fichier | `apiBaseUrl` |
| --- | --- |
| `environment.development.ts` | `http://localhost:8000/api/v1` |
| `environment.ts` (production) | `/api/v1` (même domaine, à adapter au déploiement) |

`mobileAppUrl` reste `null` tant qu’aucun lien de store réel n’existe : l’accueil affiche alors
« liens publiés prochainement » au lieu d’un faux bouton.

Côté Django : `CORS_ALLOWED_ORIGINS` doit inclure l’origine du site, avec les en-têtes
`idempotency-key, x-visitor-id, x-client-platform` autorisés, et `X-Visitor-Id` et
`Content-Disposition` (nom des fichiers Excel et CSV) exposés — réglage par défaut du backend.

## API simulée (développement uniquement)

`tools/mock-api/server.mjs` reproduit le contrat (G.4) avec des **données fictives de démonstration**
pour travailler sans le backend (ni QR de box, ni journal du personnel : utiliser `npm run start:demo`). Elle n’est jamais incluse dans le build et ne doit pas être déployée.

```bash
node tools/mock-api/server.mjs   # port 8000
# Compte admin de démonstration : demo@exemple.ci / demo-password-123
# QR de test : /q/CENTREPOLO et /q/ESAPOLO22 (même produit, deux boxes), /q/CENTRECARN
```

## Routes

| Public | Rôle |
| --- | --- |
| `/` | Accueil, vitrine des produits mis en avant, parcours Scan → Retrait |
| `/boutique` | Catalogue : recherche, catégorie, prix, disponibilité, tri, pagination, grille/liste (filtres dans l’URL) |
| `/produits/:slug` | Fiche produit, variantes, quantité plafonnée, provenance QR. `/produit/:slug` redirige ici |
| `/q/:code` | Arrivée d’un QR imprimé : ouverture de l’application Android si elle est installée, sinon la boutique (QR d’une box) ou la fiche (QR d’un article) |
| `/panier` | Panier validé par `POST /cart/validate/` |
| `/commande` | Commande invitée Click & Collect |
| `/commande/confirmation/:reference` | Référence, statuts commande et paiement séparés, code de retrait |
| `/suivi`, `/suivi/:reference` | Suivi (référence + téléphone pour le code de retrait ; référence seule = suivi minimal) |

| Administration (`/admin`, distincte de Django Admin `/django-admin/`) | Capacité |
| --- | --- |
| `/admin/login` | — |
| `/admin/dashboard` | `analytics.view` |
| `/admin/orders`, `/admin/orders/:id` | `orders.view` (actions : `orders.manage`) |
| `/admin/products`, `/admin/products/:id`, `/admin/products/new` | `catalog.view` / `catalog.manage`, stock : `stock.manage` |
| `/admin/boxes`, `/admin/boxes/:id` | `boxes.view` / `boxes.manage` |
| `/admin/tracabilite` (qui a fait quoi) | `audit.view` |

Les gardes et le masquage des menus sont un confort d’interface : **chaque permission est
vérifiée par l’API** (401/403). Aucun bouton masqué ne remplace un contrôle serveur.

## Organisation

```
src/app/
  core/api/          URL de l’API, normalisation des erreurs (format C.5), en-têtes visiteur/plateforme
  core/models/       Types du contrat public et admin (snake_case, identiques au JSON)
  core/services/     Catalogue, configuration, QR, traçabilité, commandes ; panier et attribution QR
  core/admin/        Session JWT (accès en mémoire, refresh en sessionStorage), intercepteur, gardes, API admin
  core/payment/      Socle Mobile Money préparatoire (types uniquement, aucun appel)
  shared/ui/         Composants : badges, quantité, états, carte et image produit, toasts, confirmation
  public/            Pages de la boutique
  admin/             Pages d’administration
tools/mock-api/      API simulée (dev)
tools/e2e/           Recette navigateur Playwright (Python)
```

## Règles métier appliquées côté interface

- **Prix et totaux** : seul le serveur calcule. Le panier affiche « prix indicatif » tant que
  `/cart/validate/` n’a pas répondu ; la commande n’envoie aucun prix.
- **Stock** : la quantité est plafonnée par `max_orderable_quantity` et `max_qty_per_line` ;
  le serveur revérifie à la commande (409 géré, panier revalidé).
- **Idempotence** : une clé `Idempotency-Key` par contenu de panier ; un nouvel essai après coupure
  réseau ne crée pas de doublon.
- **Mesure des boxes** : `X-Visitor-Id` anonyme (UUID) ; l’attribution renvoyée par `/qr/{code}/resolve/`
  est conservée par produit et portée par **chaque ligne** du panier puis de la commande
  (`source_qr_code`, jamais un `box_code` seul). La navigation des clients n’est pas enregistrée.
- **Paiement** : non activé. Toute commande est affichée « Commande enregistrée — paiement en attente
  de validation » ; aucun statut « payé » n’est simulé. Le tableau de bord sépare la valeur des
  commandes du chiffre d’affaires encaissé.
- **Données personnelles** : le panier ne stocke que des identifiants et libellés ; la confirmation
  mémorisée (sessionStorage) exclut téléphone et e-mail ; le téléphone n’apparaît jamais dans une URL.

## Tests

`npm test` — 48 tests Vitest (dont exports Excel et CSV : nom de fichier, erreur relue depuis le Blob) : normalisation des erreurs, panier (plafonds, fusion par source QR,
validation obsolète annulée, aucun prix envoyé), attribution QR, en-têtes, Bearer admin,
renouvellement sur 401, absence de renouvellement sur 403.

Recette navigateur (Chromium, Playwright Python), API simulée fraîchement démarrée :

```bash
python3 tools/e2e/e2e_public.py   # accueil, catalogue, QR → fiche → panier → commande, mobile 375 px, QR inconnu
python3 tools/e2e/e2e_admin.py    # 2e commande depuis une autre box, login, retrait au comptoir, transitions,
                                  # QR (conflit, image, désactivation), tableau de bord, stock, garde de sortie
```

Résultat obtenu sur l’API simulée : attribution correcte par box (BOX-CENTRE-01 : 1 commande, 24 000 F CFA ;
BOX-ESA-01 : 1 commande, 12 000 F CFA ; ligne sans QR non attribuée), CA encaissé à 0, QR désactivé refusé
côté public. **Ces tests restent à rejouer contre le vrai backend Django.**

## Écarts par rapport au prompt de développement

| Sujet | Prompt | Retenu | Raison |
| --- | --- | --- | --- |
| Authentification avant commande | Obligatoire | **Achat invité ou compte, au choix** | Décision D04. Compte facultatif (`requireAccountForCheckout: false`) ; une commande passée connecté est rattachée au compte. |
| Compte, historique, paramètres (`/compte`, `/commandes`, `/connexion`…) | À développer | Livrés, branchés sur l’API Django | Inscription, connexion, mot de passe oublié, profil, mes commandes, historique, export et suppression du compte. Les invités gardent `/suivi`. |
| Route produit | `/produit/:slug` | `/produits/:slug` (+ redirection) | `redirect_path` et `canonical_path` du serveur. |
| Vert | `#06743A` | `#06743A` | Le planning cite `#067138` ; le prompt prévaut. |
| Filtre par box dans le catalogue public | Demandé | Absent | Non exposé par `GET /products/`. Disponible dans l’admin (traçabilité). |
| QR sur la fiche publique | Si disponible | Provenance seule | L’API publique n’expose pas l’image QR ; aucun QR n’est généré côté client. |
| Images QR admin | — | Téléchargées en Blob | Routes protégées par JWT, `<img src>` ne transmet pas le jeton. |
| Exports Excel et CSV | — | Livrés (commandes, boxes, produits, mouvements de stock) | Excel (.xlsx) par défaut, CSV au choix. Boutons dans « Commandes » et le tableau de bord, visibles avec `analytics.export`. Indisponibles en mode démonstration. |
| Comparaison de périodes, gestion des utilisateurs | — | Mentionnés « phase 2 » | Hors MVP (NEXT-06, NEXT-07). Comptes et rôles via Django Admin. |
| Panier persistant | Selon projet | localStorage, identifiants seulement | Pas de panier serveur dans le contrat. |

## Points à confirmer avec l’équipe API

Commandes admin, tableau de bord, performance des boxes et exports sont désormais implémentés côté
Django avec le format attendu ici (voir le README du backend).

La spécification ne détaille pas toutes les réponses admin. Les champs suivants sont lus de façon
tolérante (absence affichée « — », jamais remplacée par 0) et doivent être confirmés par P3/P4 :
liste admin des produits (`variants` et `total_stock`), `GET /admin/qr-codes/{id}/history/`, `GET /admin/stock/alerts/`, et l’ordre des lignes dans la
réponse de `/cart/validate/` (supposé identique à la requête).

## Limites connues

- Logo officiel INP-HB non fourni : marque textuelle provisoire dans l’en-tête.
- Textes légaux non fournis : pages avec emplacement « en cours de validation » (D12).
- Pas d’affichage du QR de retrait (`pickup_qr_payload`) : le code texte suffit au comptoir.
- Paiement Mobile Money non connecté (D05) ; livraison non proposée (D09).
- Recette manuelle contre le backend Django réel (17/11/2026) : QR → fiche → panier → commande,
  connexion admin, statuts, retrait au comptoir (bon et mauvais code), annulation avec remise en
  stock, tableau de bord, performance des boxes et 4 exports Excel / CSV. Non testé sur Safari/iOS.
- Comptes clients testés contre Django (17/11/2026) : inscription, commande rattachée, mes commandes,
  historique, reconnexion après rechargement, déconnexion/connexion, export, suppression refusée puis acceptée.
- Les modules « Clients » et « Codes promo » (Phase 2) sont masqués tant que le serveur annonce
  `customer_accounts` / `promo_codes` à false.
