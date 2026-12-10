import { Routes } from '@angular/router';
import { PublicLayout } from './public/public-layout';
import {
  customerAccountsEnabledGuard,
  customerAuthGuard,
  customerGuestOnlyGuard,
} from './core/customer/customer-auth';

const accounts = [customerAccountsEnabledGuard];

export const routes: Routes = [
  {
    path: 'admin',
    loadChildren: () => import('./admin/admin.routes').then((m) => m.ADMIN_ROUTES),
  },
  {
    path: '',
    component: PublicLayout,
    children: [
      {
        path: '',
        title: 'Boutique INP-HB',
        loadComponent: () => import('./public/home').then((m) => m.HomePage),
      },
      {
        path: 'boutique',
        title: 'Boutique — INP-HB',
        loadComponent: () => import('./public/shop').then((m) => m.ShopPage),
      },
      {
        path: 'produits/:slug',
        loadComponent: () => import('./public/product-detail').then((m) => m.ProductDetailPage),
      },
      // Route indiquée dans le prompt ; la route canonique est /produits/:slug (redirect_path du serveur).
      { path: 'produit/:slug', redirectTo: 'produits/:slug' },
      {
        path: 'q/:code',
        title: 'Ouverture de la boutique…',
        loadComponent: () => import('./public/qr-landing').then((m) => m.QrLandingPage),
      },
      {
        path: 'panier',
        title: 'Panier — Boutique INP-HB',
        loadComponent: () => import('./public/cart').then((m) => m.CartPage),
      },
      {
        path: 'commande',
        title: 'Valider ma commande — Boutique INP-HB',
        loadComponent: () => import('./public/checkout').then((m) => m.CheckoutPage),
      },
      {
        path: 'commande/paiement/:reference',
        title: 'Paiement — Boutique INP-HB',
        loadComponent: () => import('./public/payment').then((m) => m.PaymentPage),
      },
      {
        path: 'commande/confirmation/:reference',
        title: 'Commande enregistrée — Boutique INP-HB',
        loadComponent: () => import('./public/confirmation').then((m) => m.ConfirmationPage),
      },
      {
        path: 'suivi',
        title: 'Suivre une commande — Boutique INP-HB',
        loadComponent: () => import('./public/order-tracking').then((m) => m.OrderLookupPage),
      },
      {
        path: 'suivi/:reference',
        title: 'Suivi de commande — Boutique INP-HB',
        loadComponent: () => import('./public/order-tracking').then((m) => m.OrderTrackPage),
      },
      // Espace client (Phase 2) : masqué tant que le serveur n'active pas customer_accounts.
      {
        path: 'connexion',
        title: 'Se connecter — Boutique INP-HB',
        canActivate: [...accounts, customerGuestOnlyGuard],
        loadComponent: () => import('./public/account/auth-pages').then((m) => m.LoginPage),
      },
      {
        path: 'inscription',
        title: 'Créer un compte — Boutique INP-HB',
        canActivate: [...accounts, customerGuestOnlyGuard],
        loadComponent: () => import('./public/account/auth-pages').then((m) => m.RegisterPage),
      },
      {
        path: 'mot-de-passe-oublie',
        title: 'Mot de passe oublié — Boutique INP-HB',
        canActivate: accounts,
        loadComponent: () =>
          import('./public/account/auth-pages').then((m) => m.ForgotPasswordPage),
      },
      {
        path: 'mot-de-passe-oublie/nouveau',
        title: 'Nouveau mot de passe — Boutique INP-HB',
        canActivate: accounts,
        loadComponent: () => import('./public/account/auth-pages').then((m) => m.ResetPasswordPage),
      },
      {
        path: 'compte',
        title: 'Mon compte — Boutique INP-HB',
        canActivate: [...accounts, customerAuthGuard],
        loadComponent: () => import('./public/account/account-page').then((m) => m.AccountPage),
      },
      // « Mon historique » fusionné dans « Mes commandes » (articles avec photo, sans dépenses).
      { path: 'compte/historique', redirectTo: 'commandes' },
      {
        path: 'compte/avantages',
        title: 'Mes avantages — Boutique INP-HB',
        canActivate: [...accounts, customerAuthGuard],
        loadComponent: () => import('./public/account/history-pages').then((m) => m.OffersPage),
      },
      {
        path: 'compte/avis',
        title: 'Mes avis — Boutique INP-HB',
        canActivate: [...accounts, customerAuthGuard],
        loadComponent: () => import('./public/account/my-reviews').then((m) => m.MyReviewsPage),
      },
      {
        path: 'commandes',
        title: 'Mes commandes — Boutique INP-HB',
        canActivate: [...accounts, customerAuthGuard],
        loadComponent: () => import('./public/account/my-orders').then((m) => m.MyOrdersPage),
      },
      {
        path: 'commandes/:reference',
        title: 'Ma commande — Boutique INP-HB',
        canActivate: [...accounts, customerAuthGuard],
        loadComponent: () => import('./public/account/my-orders').then((m) => m.MyOrderPage),
      },
      {
        path: 'donnees-personnelles',
        title: 'Vos données sur ce site — Boutique INP-HB',
        loadComponent: () => import('./public/privacy-page').then((m) => m.PrivacyPage),
      },
      {
        path: 'informations/:slug',
        loadComponent: () => import('./public/info-page').then((m) => m.InfoPage),
      },
      {
        path: '**',
        title: 'Page introuvable — Boutique INP-HB',
        loadComponent: () => import('./public/info-page').then((m) => m.NotFoundPage),
      },
    ],
  },
];
