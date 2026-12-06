import { Routes } from '@angular/router';

/** Mounted at /dashboard by app.routes.ts (permission: none). */
export const DASHBOARD_ROUTES: Routes = [
  { path: '', title: 'Dashboard', data: { title: 'Dashboard' }, loadComponent: () => import('./dashboard-page').then((m) => m.DashboardPage) },
];
