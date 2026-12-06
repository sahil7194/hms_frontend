import { Routes } from '@angular/router';
import { permissionGuard } from '../../../core/auth/guards';

/** Mounted at /platform by app.routes.ts. Roles reuse the clinic roles page, which switches to /platform/roles for SSS users. */
export const PLATFORM_ACCESS_ROUTES: Routes = [
  {
    path: 'users', title: 'Users', canActivate: [permissionGuard], data: { title: 'Users', permission: 'platform.user.view' },
    loadComponent: () => import('./platform-users-page').then((m) => m.PlatformUsersPage),
  },
  {
    path: 'roles', title: 'Platform roles', canActivate: [permissionGuard], data: { title: 'Platform roles', permission: 'platform.role.view' },
    loadComponent: () => import('../../clinic/roles/roles-page').then((m) => m.RolesPage),
  },
];
