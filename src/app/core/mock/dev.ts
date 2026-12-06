import { HttpInterceptorFn } from '@angular/common/http';
import { mockApiInterceptor } from './mock-api.interceptor';

/**
 * The only entry point the app uses into the mock backend.
 * Staging and production builds swap this file for ./dev.off.ts (angular.json fileReplacements),
 * so the mock database and the demo logins never ship.
 */
export const MOCK_INTERCEPTORS: HttpInterceptorFn[] = [mockApiInterceptor];
export { DEMO_ACCOUNTS } from './mock-db';
export type { DemoAccount } from './mock-db';
export { resetMockDb } from './store';
