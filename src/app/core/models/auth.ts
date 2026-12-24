import { ClinicStatus } from './clinic';

export interface ClinicRef {
  id: number;
  name: string;
  slug: string;
  status: ClinicStatus;
  timezone: string;
}

export interface RoleRef {
  id: number;
  code: string;
  name: string;
}

/** §A1.1 `user` — same shape for platform (SSS) and clinic users. */
export interface AuthUser {
  id: number;
  name: string;
  email: string;
  phone_number: string | null;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
  /** null = platform (SSS) user living in the public schema. */
  clinic: ClinicRef | null;
  roles: RoleRef[];
  permissions: string[];
  doctor_id: number | null;
}

export interface LoginRequest {
  login: string;
  password: string;
}

export interface TokenPair {
  access_token: string;
  refresh_token: string;
  token_type: 'Bearer';
  expires_in: number;
}

export interface LoginResponse extends TokenPair {
  user: AuthUser;
}

/** §A1.8 */
export interface AuthSession {
  id: number;
  user_agent: string | null;
  ip_address: string | null;
  is_current: boolean;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
}

/** §A1.11 */
export interface ResetTokenInfo {
  email: string;
  expires_at: string;
}

export interface ChangePasswordRequest {
  current_password: string;
  password: string;
  confirm_password: string;
}

export interface ResetPasswordRequest {
  token: string;
  password: string;
  confirm_password: string;
}
