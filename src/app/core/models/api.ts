/** Contract envelope: every /api/v1 response. */
export interface ApiResponse<T> {
  success: true;
  message: string;
  data: T;
  meta?: PageMeta;
}

export interface ApiError {
  success: false;
  message: string;
  error_code: ErrorCode;
  errors: Record<string, string[]>;
}

export interface PageMeta {
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
}

export type ErrorCode =
  | 'BAD_REQUEST'
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'TOKEN_EXPIRED'
  | 'INVALID_CREDENTIALS'
  | 'USER_INACTIVE'
  | 'SERVER_ERROR'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'SLOT_TAKEN'
  | 'PLAN_LIMIT_REACHED'
  | 'SUBSCRIPTION_EXPIRED'
  | 'CLINIC_SUSPENDED';

/** Ref shapes the contract embeds inside other objects. */
export interface IdName {
  id: number;
  name: string;
}
