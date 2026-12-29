import { Environment } from './environment.model';

/** Staging (`npm run build:stg` → dist/stg). */
export const environment: Environment = {
  name: 'staging',
  production: false,
  apiBaseUrl: 'https://app-back-prod.arogyabuddy.in/api/v1',
};
