import { Environment } from './environment.model';

/** Production (`npm run build:prod` → dist/prod). */
export const environment: Environment = {
  name: 'production',
  production: true,
  apiBaseUrl: 'https://app-back-prod.arogyabuddy.in/api/v1',
};
