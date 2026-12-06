import { Routes } from '@angular/router';

/** Mounted at /roles by app.routes.ts (permission: role.view). */
export const ROLE_ROUTES: Routes = [
  { path: '', title: 'Roles & permissions', data: { title: 'Roles & permissions' }, loadComponent: () => import('./roles-page').then((m) => m.RolesPage) },
];
