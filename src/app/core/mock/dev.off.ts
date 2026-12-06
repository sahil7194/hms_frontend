import { HttpInterceptorFn } from '@angular/common/http';
import type { DemoAccount } from './mock-db';

/** Staging / production stand-in for ./dev.ts: no mock backend, no demo logins. */
export const MOCK_INTERCEPTORS: HttpInterceptorFn[] = [];
export const DEMO_ACCOUNTS: DemoAccount[] = [];
export type { DemoAccount };
export const resetMockDb = (): void => undefined;
