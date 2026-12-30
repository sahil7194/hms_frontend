/** Shape every environment file must follow. */
export interface Environment {
  /** Which build this is: shown in logs, handy for bug reports. */
  name: 'development' | 'staging' | 'production';
  production: boolean;
  /** Backend base URL, contract §0.1. */
  apiBaseUrl: string;
  /** Origin of the marketing website (no trailing slash). Campaign links start with it. */
  websiteUrl: string;
}
