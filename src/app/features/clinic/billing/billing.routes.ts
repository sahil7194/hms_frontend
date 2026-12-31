import { Routes } from '@angular/router';

/** Mounted at /billing by app.routes.ts (permission: billing.view). */
export const BILLING_ROUTES: Routes = [
  { path: '', title: 'Subscription & billing', data: { title: 'Subscription & billing' }, loadComponent: () => import('./billing-page').then((m) => m.BillingPage) },
  { path: 'payments', title: 'Payments', data: { title: 'Payments' }, loadComponent: () => import('./payments-page').then((m) => m.ClinicPaymentsPage) },
  { path: 'invoices/:id/pay', title: 'Checkout', data: { title: 'Checkout' }, loadComponent: () => import('./checkout-page').then((m) => m.CheckoutPage) },
  { path: 'invoices/:id', title: 'Invoice', data: { title: 'Invoice' }, loadComponent: () => import('./invoice-detail').then((m) => m.InvoiceDetailPage) },
];
