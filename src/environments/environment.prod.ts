import { Environment } from './environment.model';

/** Production (`npm run build:prod` → dist/prod). */
export const environment: Environment = {
  name: 'production',
  production: true,
  apiBaseUrl: 'https://api.example.com/api/v1',
  useMockApi: false,
};
