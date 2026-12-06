import { UserRef } from './common';

export type TokenReset = 'daily_per_doctor' | 'daily_clinic';

export interface ClinicSettingsInput {
  patient_code_prefix: string;
  default_slot_minutes: number;
  token_reset: TokenReset;
  allow_online_booking: boolean;
  prescription_header: string;
  prescription_footer: string;
}

export interface ClinicSettings extends ClinicSettingsInput {
  updated_at: string;
  updated_by: UserRef;
}
