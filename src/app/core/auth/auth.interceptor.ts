import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { environment } from '../environment';
import { ApiError } from '../models';
import { AuthService } from './auth.service';

/** Calls that never carry a bearer token (§0.1). */
const PUBLIC = /\/auth\/(login|refresh|forgot-password|reset-password)/;

const withToken = (req: HttpRequest<unknown>, token: string) => req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });

/**
 * Adds the bearer token to API calls.
 * - 401 TOKEN_EXPIRED → refresh once (§A1.2) and retry; if refresh fails, back to sign in.
 * - any other 401 → back to sign in.
 * - 402 SUBSCRIPTION_EXPIRED / 403 CLINIC_SUSPENDED → full-page system state.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const isApi = req.url.startsWith(environment.apiBaseUrl);
  const token = auth.accessToken();
  if (!isApi || !token || PUBLIC.test(req.url)) return next(req);

  return next(withToken(req, token)).pipe(
    catchError((err: unknown) => {
      if (!(err instanceof HttpErrorResponse)) return throwError(() => err);
      const code = (err.error as Partial<ApiError> | null)?.error_code;
      if (err.status === 401 && code === 'TOKEN_EXPIRED') {
        return auth.refresh().pipe(
          catchError((e: unknown) => {
            auth.clear('expired');
            return throwError(() => e);
          }),
          switchMap((fresh) => next(withToken(req, fresh))),
        );
      }
      if (err.status === 401) auth.clear('revoked');
      else if (err.status === 402 && code === 'SUBSCRIPTION_EXPIRED') router.navigateByUrl('/status/plan-expired');
      else if (err.status === 403 && code === 'CLINIC_SUSPENDED') router.navigateByUrl('/status/clinic-suspended');
      return throwError(() => err);
    }),
  );
};
