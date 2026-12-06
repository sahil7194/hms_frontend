import { Environment } from './environment.model';

/** Staging (`npm run build:stg` → dist/stg). */
export const environment: Environment = {
  name: 'staging',
  production: false,
  apiBaseUrl: 'https://stg-api.example.com/api/v1',
  useMockApi: false,
};
