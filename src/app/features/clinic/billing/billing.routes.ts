import { Routes } from '@angular/router';

/** Mounted at /billing by app.routes.ts (permission: billing.view). */
export const BILLING_ROUTES: Routes = [
  { path: '', title: 'Subscription & billing', data: { title: 'Subscription & billing' }, loadComponent: () => import('./billing-page').then((m) => m.BillingPage) },
  { path: 'invoices/:id', title: 'Invoice', data: { title: 'Invoice' }, loadComponent: () => import('./invoice-detail').then((m) => m.InvoiceDetailPage) },
];
