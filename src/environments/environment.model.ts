/** Shape every environment file must follow. */
export interface Environment {
  /** Which build this is: shown in logs, handy for bug reports. */
  name: 'development' | 'staging' | 'production';
  production: boolean;
  /** Backend base URL, contract §0.1. */
  apiBaseUrl: string;
  /** Answer the modules the backend does not have yet with in-browser sample data (core/mock/handlers). */
  useMockApi: boolean;
}
