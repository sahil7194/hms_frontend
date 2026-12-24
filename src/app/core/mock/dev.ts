import { HttpInterceptorFn } from '@angular/common/http';
import { mockApiInterceptor } from './mock-api.interceptor';

/**
 * The only entry point the app uses into the sample data. Staging and production builds swap this file
 * for ./dev.off.ts (angular.json fileReplacements), so it never ships.
 */
export const MOCK_INTERCEPTORS: HttpInterceptorFn[] = [mockApiInterceptor];
