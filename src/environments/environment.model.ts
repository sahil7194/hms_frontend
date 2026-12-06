/** Shape every environment file must follow. */
export interface Environment {
  /** Which build this is: shown in logs, handy for bug reports. */
  name: 'development' | 'staging' | 'production';
  production: boolean;
  /** Backend base URL, contract §0.1. */
  apiBaseUrl: string;
  /** Serve /api/v1 from the in-browser mock instead of the backend. */
  useMockApi: boolean;
}
