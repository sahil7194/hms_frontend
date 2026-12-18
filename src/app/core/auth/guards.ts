import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/** Logged-in users only. */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  return auth.isAuthenticated() || inject(Router).createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};

/** Login page: bounce signed-in users to their home. */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return !auth.isAuthenticated() || inject(Router).parseUrl(auth.homeUrl());
};

/** /platform/* is for SSS users (clinic = null); everything else is for clinic users. */
export const scopeGuard =
  (scope: 'platform' | 'clinic'): CanActivateFn =>
  () => {
    const auth = inject(AuthService);
    const okScope = scope === 'platform' ? auth.isPlatformUser() : !auth.isPlatformUser();
    return okScope || inject(Router).parseUrl(auth.homeUrl());
  };

/** Route data: { permission: 'queue.view' } (any of an array also works). */
export const permissionGuard: CanActivateFn = (route, state) => {
  const auth = inject(AuthService);
  const needed = route.data['permission'] as string | string[] | undefined;
  // `from` lets the 403 page name the page that was refused.
  return !needed || auth.hasPermission(needed) || inject(Router).createUrlTree(['/forbidden'], { queryParams: { from: state.url } });
};
