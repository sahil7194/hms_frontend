/** Users (§A2) and roles & permissions (§A3) — clinic scope. */
import { IdName } from '../../../core/models';

export interface RoleRef {
  id: number;
  code: string;
  name: string;
}

/** §A2.2 user object. `doctor` is the linked doctor profile (doctors.user_id), when any. */
export interface ClinicUser {
  id: number;
  name: string;
  email: string;
  phone_number: string | null;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
  clinic: IdName;
  roles: RoleRef[];
  doctor?: IdName | null;
}

/** §A2.1 body (password: create only / optional on update). */
export interface UserInput {
  name: string;
  email: string;
  phone_number: string | null;
  password?: string;
  is_active: boolean;
  role_ids: number[];
}

export interface UserFilters {
  search?: string;
  role_id?: number | '';
  is_active?: 'true' | 'false' | '';
  page?: number;
}

export interface Permission {
  id: number;
  code: string;
  description: string;
}

/** §A3.1 — one group per module. */
export interface PermissionGroup {
  module: string;
  permissions: Permission[];
}

/** §A3.2 role object. */
export interface Role {
  id: number;
  code: string;
  name: string;
  description: string | null;
  is_system: boolean;
  users_count: number;
  permissions: { id: number; code: string }[];
  created_at: string;
  updated_at: string;
}

export interface RoleInput {
  code: string;
  name: string;
  description: string | null;
  permission_ids: number[];
}
