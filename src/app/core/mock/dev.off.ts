import { HttpInterceptorFn } from '@angular/common/http';

/** Staging / production stand-in for ./dev.ts: every request goes to the backend. */
export const MOCK_INTERCEPTORS: HttpInterceptorFn[] = [];
