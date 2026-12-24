import { Gender, UserRef } from './common';
import { AppointmentType } from './appointment';

export type ConsultationStatus = 'draft' | 'completed' | 'cancelled';

export interface VitalsInput {
  height_cm: number | null;
  weight_kg: number | null;
  temperature_c: number | null;
  pulse_bpm: number | null;
  bp_systolic: number | null;
  bp_diastolic: number | null;
  spo2_percent: number | null;
  respiratory_rate: number | null;
}

export interface Vitals extends VitalsInput {
  bmi: number | null;
  recorded_by: UserRef;
  recorded_at: string;
}

export interface PrescriptionItemInput {
  medicine_id: number | null;
  medicine_name: string;
  dosage: string | null;
  frequency: string | null;
  duration_days: number | null;
  timing: string | null;
  instructions: string | null;
  sort_order: number;
}

export interface PrescriptionItem extends PrescriptionItemInput {
  id: number;
}

export interface ConsultationInput {
  chief_complaint: string | null;
  history: string | null;
  examination: string | null;
  diagnosis: string | null;
  advice: string | null;
  follow_up_date: string | null;
  fee: number | null;
  vitals?: VitalsInput | null;
  prescription_items?: PrescriptionItemInput[];
}

export interface Consultation {
  id: number;
  visit_date: string;
  status: ConsultationStatus;
  chief_complaint: string | null;
  history: string | null;
  examination: string | null;
  diagnosis: string | null;
  advice: string | null;
  follow_up_date: string | null;
  fee: number;
  completed_at: string | null;
  patient: { id: number; patient_code: string; full_name: string; age_years: number; gender: Gender; allergies: string | null };
  doctor: { id: number; name: string; qualification: string; registration_number: string };
  queue_token: { id: number; token_number: number; queue_date: string } | null;
  appointment: { id: number; type: AppointmentType } | null;
  vitals: Vitals | null;
  /** Omitted in list / history responses. */
  prescription_items?: PrescriptionItem[];
  created_at: string;
  updated_at: string;
  created_by: UserRef | null;
}
