import { Environment } from './environment.model';

/** Staging (`npm run build:stg`). */
export const environment: Environment = {
  name: 'staging',
  production: false,
  apiBaseUrl: 'https://app-back-prod.arogyabuddy.in/api/v1',
  websiteUrl: 'https://www.arogyabuddy.in',
};
