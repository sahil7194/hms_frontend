import { Environment } from './environment.model';

/** Local development (`npm start`). Replaced at build time for staging and production. */
export const environment: Environment = {
  name: 'development',
  production: false,
  apiBaseUrl: 'http://localhost:8080/api/v1',
  websiteUrl: 'http://localhost:3000',
};
