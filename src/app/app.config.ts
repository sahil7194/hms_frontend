import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { routes } from './app.routes';
import { authInterceptor } from './core/auth/auth.interceptor';
import { MOCK_INTERCEPTORS } from './core/mock/dev';
import { environment } from './core/environment';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding(), withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' })),
    provideHttpClient(
      withFetch(),
      // Mock API sits last so it sees the Authorization header, exactly like the real backend would.
      withInterceptors(environment.useMockApi ? [authInterceptor, ...MOCK_INTERCEPTORS] : [authInterceptor]),
    ),
  ],
};
