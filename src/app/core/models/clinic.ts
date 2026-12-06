export type ClinicStatus = 'provisioning' | 'active' | 'suspended' | 'closed';
export type OrgType = 'clinic' | 'small_hospital';
export type SubscriptionStatus = 'trial' | 'active' | 'expired' | 'cancelled';

export interface Clinic {
  id: number;
  name: string;
  slug: string;
  org_type: OrgType;
  status: ClinicStatus;
  timezone: string;
  email: string;
  phone_number: string;
  address: string;
  city: string;
  state: string;
  pin_code: string;
  gstin: string | null;
  current_subscription: {
    id: number;
    plan: { id: number; code: string; name: string };
    status: SubscriptionStatus;
    valid_from: string;
    valid_till: string;
  } | null;
  created_at: string;
  updated_at: string;
}

export interface ClinicFilters {
  search?: string;
  status?: ClinicStatus | '';
  org_type?: OrgType | '';
  page?: number;
}

/** §B1.1 onboarding body. */
export interface ClinicCreateInput extends ClinicUpdateInput {
  slug: string;
  subscription_plan_id: number;
  admin_user: { name: string; email: string; phone_number: string | null; password: string };
}

/** §B1.2 update body (no slug / plan / admin). */
export interface ClinicUpdateInput {
  name: string;
  org_type: OrgType;
  timezone: string;
  email: string;
  phone_number: string;
  address: string;
  city: string;
  state: string;
  pin_code: string;
  gstin: string | null;
}

export type ProvisioningStep = 'create_schema' | 'seed_roles' | 'seed_settings' | 'start_subscription' | 'create_admin';

/** GET /platform/clinics/{id} — detail adds stats (§B1.5). */
export interface ClinicDetail extends Clinic {
  stats: { users: number; doctors: number; patients: number };
  /** Limits of the current subscription (snapshot), for "12 / 15 users". */
  limits: { max_users: number | null; max_doctors: number | null } | null;
  /** First clinic_admin user. */
  admin: { id: number; name: string; email: string } | null;
  /** Mock extension: provisioning progress while status = provisioning. */
  provisioning: { done: ProvisioningStep[]; failed_step: ProvisioningStep | null } | null;
  /** Mock extension: status changes with their reasons (from PATCH /status). */
  status_history: { from: ClinicStatus; to: ClinicStatus; reason: string | null; at: string; by: string }[];
}
