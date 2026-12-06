import { HttpInterceptorFn } from '@angular/common/http';
import { tap } from 'rxjs';
import { environment } from '../environment';
import { fail } from './kit';
import { MOCK_ROUTES } from './handlers';
import { checkAccessToken, toAuthUser } from './identity';
import { db, persistMockDb } from './store';

/**
 * Stub backend for /api/v1 (dev only). Emulates the contract envelope, scopes (platform vs clinic),
 * permissions, token expiry and error codes. Handlers live in ./handlers, one file per module; data in ./store.
 */
export const mockApiInterceptor: HttpInterceptorFn = (req, next) => {
  const base = environment.apiBaseUrl;
  if (!req.url.startsWith(base)) return next(req);
  const path = req.url.slice(base.length).split('?')[0];

  // Two routes may share a path for different scopes (e.g. GET /permissions): a scope mismatch tries the next one.
  let wrongScope = false;
  for (const route of MOCK_ROUTES) {
    const m = route.method === req.method ? route.pattern.exec(path) : null;
    if (!m) continue;
    const check = checkAccessToken(req.headers.get('Authorization')?.replace(/^Bearer\s+/i, ''));
    const ok = check && 'user' in check ? check : null;
    const user = ok ? toAuthUser(ok.user) : null;
    if (route.scope !== 'public') {
      if (check && 'error' in check) return fail(401, check.error, check.error === 'TOKEN_EXPIRED' ? 'token expired' : 'unauthenticated');
      if (!user) return fail(401, 'UNAUTHENTICATED', 'unauthenticated');
      if (route.scope !== 'any') {
        if ((route.scope === 'platform') !== (user.clinic === null)) {
          wrongScope = true;
          continue;
        }
        if (route.scope === 'clinic') {
          const clinic = db.clinics.find((c) => c.id === user.clinic!.id);
          if (clinic?.status !== 'active') return fail(403, 'CLINIC_SUSPENDED', 'this clinic is suspended. Contact support');
          if (!path.startsWith('/clinic/') && path !== '/subscription-plans' && clinic.current_subscription?.status !== 'active' && clinic.current_subscription?.status !== 'trial') {
            return fail(402, 'SUBSCRIPTION_EXPIRED', 'your plan has expired. Renew to continue');
          }
        }
        const needed = route.permission ? ([] as string[]).concat(route.permission) : [];
        if (needed.length && !needed.some((p) => user.permissions.includes(p))) return fail(403, 'FORBIDDEN', 'you do not have access to this resource');
      }
    }
    const res = route.handle({ req, params: m.slice(1), user, sessionId: ok?.sessionId ?? null });
    return req.method === 'GET' ? res : res.pipe(tap({ next: () => persistMockDb() }));
  }
  if (wrongScope) return fail(403, 'FORBIDDEN', 'you do not have access to this resource');
  return fail(404, 'NOT_FOUND', `mock: no handler for ${req.method} ${path}`);
};
