import { Routes } from '@angular/router';
import { adminAuthGuard, capabilityGuard, mustChangePasswordGuard } from '../core/admin/admin-auth';
import { AdminHomeRedirect, AdminLayout } from './admin-layout';
import { ConfirmService } from '../shared/ui/confirm';
import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';

/** Garde générique : le composant chargé expose hasUnsavedChanges() (édition produit). */
const unsavedChanges: CanDeactivateFn<{ hasUnsavedChanges?: () => boolean }> = (c) =>
  c?.hasUnsavedChanges?.()
    ? inject(ConfirmService).ask(
        'Quitter sans enregistrer ?',
        'Les modifications non enregistrées seront perdues.',
        'Quitter la page',
        true,
      )
    : true;

/**
 * Espace d'administration Angular (/admin), distinct de Django Admin (/django-admin/).
 * Les gardes améliorent l'expérience ; chaque appel reste contrôlé par l'API (R11).
 */
export const ADMIN_ROUTES: Routes = [
  {
    path: 'login',
    title: 'Connexion — Administration',
    loadComponent: () => import('./admin-login').then((m) => m.AdminLoginPage),
  },
  {
    path: '',
    component: AdminLayout,
    canActivate: [adminAuthGuard],
    canActivateChild: [mustChangePasswordGuard, capabilityGuard],
    children: [
      { path: '', pathMatch: 'full', component: AdminHomeRedirect },
      {
        path: 'dashboard',
        title: 'Tableau de bord — Administration',
        data: { capability: 'analytics.view' },
        loadComponent: () => import('./dashboard').then((m) => m.DashboardPage),
      },
      {
        path: 'products',
        title: 'Catalogue — Administration',
        data: { capability: 'catalog.view' },
        loadComponent: () => import('./products').then((m) => m.ProductsPage),
      },
      {
        path: 'products/new',
        title: 'Nouveau produit — Administration',
        data: { capability: 'catalog.manage' },
        canDeactivate: [unsavedChanges],
        loadComponent: () => import('./product-edit').then((m) => m.ProductEditPage),
      },
      {
        path: 'products/:id',
        title: 'Produit — Administration',
        data: { capability: 'catalog.view' },
        canDeactivate: [unsavedChanges],
        loadComponent: () => import('./product-edit').then((m) => m.ProductEditPage),
      },
      {
        path: 'orders',
        title: 'Commandes — Administration',
        data: { capability: 'orders.view' },
        loadComponent: () => import('./orders').then((m) => m.OrdersPage),
      },
      {
        path: 'orders/:id',
        title: 'Commande — Administration',
        data: { capability: 'orders.view' },
        loadComponent: () => import('./order-detail').then((m) => m.OrderDetailPage),
      },
      {
        path: 'livraisons',
        title: 'Livraisons — Administration',
        data: { capability: 'delivery.view' },
        loadComponent: () => import('./deliveries').then((m) => m.DeliveriesPage),
      },
      {
        path: 'personnel',
        title: 'Personnel & rôles — Administration',
        data: { capability: 'users.manage' },
        loadComponent: () => import('./staff').then((m) => m.StaffPage),
      },
      {
        path: 'mes-livraisons',
        title: 'Mes livraisons — Espace livreur',
        data: { capability: 'courier.panel' },
        loadComponent: () => import('./courier-space').then((m) => m.CourierSpacePage),
      },
      {
        path: 'boxes',
        title: 'Boxes & QR — Administration',
        data: { capability: 'boxes.view' },
        loadComponent: () => import('./boxes').then((m) => m.BoxesPage),
      },
      {
        path: 'boxes/:id',
        title: 'Box — Administration',
        data: { capability: 'boxes.view' },
        loadComponent: () => import('./box-detail').then((m) => m.BoxDetailPage),
      },
      {
        path: 'tracking',
        title: 'Traçabilité — Administration',
        data: { capability: 'tracking.view' },
        loadComponent: () => import('./tracking').then((m) => m.TrackingPage),
      },
      {
        path: 'clients',
        title: 'Clients — Administration',
        data: { capability: 'orders.view' },
        loadComponent: () => import('./customers').then((m) => m.CustomersPage),
      },
      {
        path: 'clients/:id',
        title: 'Client — Administration',
        data: { capability: 'orders.view' },
        loadComponent: () => import('./customers').then((m) => m.CustomerDetailPage),
      },
      {
        path: 'avis',
        title: 'Avis clients — Administration',
        data: { capability: 'reviews.manage' },
        loadComponent: () => import('./reviews').then((m) => m.ReviewsPage),
      },
      {
        path: 'promotions',
        title: 'Codes promo — Administration',
        data: { capability: 'promotions.manage' },
        loadComponent: () => import('./promotions').then((m) => m.PromotionsPage),
      },
      {
        path: 'mot-de-passe',
        title: 'Mot de passe — Administration',
        loadComponent: () => import('./admin-password').then((m) => m.AdminPasswordPage),
      },
      {
        path: 'acces-refuse',
        title: 'Accès refusé — Administration',
        loadComponent: () => import('./admin-layout').then((m) => m.AccessDeniedPage),
      },
    ],
  },
];
