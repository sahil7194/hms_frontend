import { Routes } from '@angular/router';

/** Mounted at /users by app.routes.ts (permission: user.view). */
export const USER_ROUTES: Routes = [
  { path: '', title: 'Users', data: { title: 'Users' }, loadComponent: () => import('./users-page').then((m) => m.UsersPage) },
];
