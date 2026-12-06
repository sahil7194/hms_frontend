import { Routes } from '@angular/router';

/** Mounted at /settings by app.routes.ts (permission: settings.view). */
export const SETTINGS_ROUTES: Routes = [
  { path: '', title: 'Settings', data: { title: 'Settings' }, loadComponent: () => import('./settings-page').then((m) => m.SettingsPage) },
];
