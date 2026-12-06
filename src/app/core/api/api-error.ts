import { HttpErrorResponse } from '@angular/common/http';
import { ApiError } from '../models';

/** Pull the contract's error message out of any HTTP failure. */
export function apiErrorMessage(err: unknown, fallback = 'Something went wrong. Try again.'): string {
  if (err instanceof HttpErrorResponse) {
    const body = err.error as Partial<ApiError> | null;
    if (body?.message) return body.message.charAt(0).toUpperCase() + body.message.slice(1);
    if (err.status === 0) return 'Cannot reach the server. Check your connection.';
  }
  return fallback;
}

/** The contract's per-field 422 messages, or {} for any other failure. */
export function apiFieldErrors(err: unknown): Record<string, string[]> {
  if (err instanceof HttpErrorResponse && err.status === 422) return (err.error as Partial<ApiError> | null)?.errors ?? {};
  return {};
}

/** The contract's error_code, if any. */
export function apiErrorCode(err: unknown): string | null {
  return err instanceof HttpErrorResponse ? ((err.error as Partial<ApiError> | null)?.error_code ?? null) : null;
}
