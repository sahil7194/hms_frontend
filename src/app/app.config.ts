import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { routes } from './app.routes';
import { authInterceptor } from './core/auth/auth.interceptor';
import { MOCK_INTERCEPTORS } from './core/mock/dev';
import { environment } from './core/environment';
import { NavigationHistory } from './core/navigation-history';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    // Start recording pages from the first navigation, so error pages can send people back.
    provideAppInitializer(() => void inject(NavigationHistory)),
    provideHttpClient(
      withFetch(),
      // Sample data for modules the backend does not have yet; everything else goes to the API.
      withInterceptors(environment.useMockApi ? [authInterceptor, ...MOCK_INTERCEPTORS] : [authInterceptor]),
    ),
  ],
};
