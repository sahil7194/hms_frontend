import { Environment } from './environment.model';

/** Local development (`npm start`). Replaced at build time for staging and production. */
export const environment: Environment = {
  name: 'development',
  production: false,
  apiBaseUrl: 'http://localhost:8000/api/v1',
  useMockApi: true,
};
