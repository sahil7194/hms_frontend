import { Environment } from './environment.model';

/** Production (`npm run build`, what Railpack deploys). */
export const environment: Environment = {
  name: 'production',
  production: true,
  apiBaseUrl: 'https://app-back-prod.arogyabuddy.in/api/v1',
  websiteUrl: 'https://www.arogyabuddy.in',
};
