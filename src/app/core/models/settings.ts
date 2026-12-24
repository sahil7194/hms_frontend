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

export interface ClinicSettings extends Omit<ClinicSettingsInput, 'prescription_header' | 'prescription_footer'> {
  prescription_header: string | null;
  prescription_footer: string | null;
  updated_at: string;
  /** null until someone saves the settings. */
  updated_by: UserRef | null;
}
