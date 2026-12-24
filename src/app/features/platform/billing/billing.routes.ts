import { Routes } from '@angular/router';
import { permissionGuard } from '../../../core/auth/guards';

/** Mounted at /platform by app.routes.ts. Each path carries its own permission via permissionGuard. */
export const PLATFORM_BILLING_ROUTES: Routes = [
  {
    path: 'plans', title: 'Plans', canActivate: [permissionGuard], data: { title: 'Plans', permission: 'platform.plan.view' },
    loadComponent: () => import('./plans-page').then((m) => m.PlansPage),
  },
  {
    path: 'coupons', title: 'Coupons', canActivate: [permissionGuard], data: { title: 'Coupons', permission: 'platform.coupon.view' },
    loadComponent: () => import('./coupons-page').then((m) => m.CouponsPage),
  },
  {
    path: 'coupons/new', title: 'New coupon', canActivate: [permissionGuard], data: { title: 'New coupon', permission: 'platform.coupon.create' },
    loadComponent: () => import('./coupon-form').then((m) => m.CouponFormPage),
  },
  {
    path: 'coupons/:id', title: 'Edit coupon', canActivate: [permissionGuard], data: { title: 'Edit coupon', permission: 'platform.coupon.update' },
    loadComponent: () => import('./coupon-form').then((m) => m.CouponFormPage),
  },
  {
    path: 'subscriptions', title: 'Subscriptions', canActivate: [permissionGuard], data: { title: 'Subscriptions', permission: 'platform.subscription.manage' },
    loadComponent: () => import('./subscriptions-page').then((m) => m.SubscriptionsPage),
  },
  {
    path: 'invoices', title: 'Invoices', canActivate: [permissionGuard], data: { title: 'Invoices', permission: 'platform.invoice.view' },
    loadComponent: () => import('./invoices-page').then((m) => m.InvoicesPage),
  },
  {
    path: 'invoices/:id', title: 'Invoice', canActivate: [permissionGuard], data: { title: 'Invoice', permission: 'platform.invoice.view' },
    loadComponent: () => import('./invoice-detail').then((m) => m.PlatformInvoiceDetailPage),
  },
  {
    path: 'payments', title: 'Payments', canActivate: [permissionGuard], data: { title: 'Payments', permission: 'platform.invoice.view' },
    loadComponent: () => import('./payments-page').then((m) => m.PaymentsPage),
  },
];
