import { HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { tap } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { environment } from '../environment';
import { ApiResponse } from '../models';
import { MOCK_ROUTES } from './handlers';
import { KnownUser, fail, rememberUsers } from './kit';
import { persistMockDb } from './store';

/**
 * Dev only: answers the modules the backend does not have yet (./handlers) with sample data, for the user who is
 * signed in to the real API. Every other request passes through. Handlers live one file per module; data in ./store.
 */
export const mockApiInterceptor: HttpInterceptorFn = (req, next) => {
  const base = environment.apiBaseUrl;
  if (!req.url.startsWith(base)) return next(req);
  const path = req.url.slice(base.length).split('?')[0];

  for (const route of MOCK_ROUTES) {
    const m = route.method === req.method ? route.pattern.exec(path) : null;
    if (!m) continue;
    const user = inject(AuthService).user();
    if (!user) return fail(401, 'UNAUTHENTICATED', 'unauthenticated');
    const needed = route.permission ? ([] as string[]).concat(route.permission) : [];
    if (!user.clinic || (needed.length && !needed.some((p) => user.permissions.includes(p)))) return fail(403, 'FORBIDDEN', 'you do not have access to this resource');
    const res = route.handle({ req, params: m.slice(1), user });
    return req.method === 'GET' ? res : res.pipe(tap({ next: () => persistMockDb() }));
  }

  const res = next(req);
  // The doctor form links a real login to a sample doctor, so keep the names it was offered.
  if (path !== '/users' || req.method !== 'GET') return res;
  return res.pipe(tap((e) => e instanceof HttpResponse && rememberUsers((e.body as ApiResponse<KnownUser[]>).data)));
};
