import { Gender, UserRef } from './common';

export type BloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-';

export interface PatientInput {
  first_name: string;
  last_name: string | null;
  gender: Gender;
  date_of_birth: string | null;
  age_years: number | null;
  phone_number: string;
  email: string | null;
  blood_group: BloodGroup | null;
  address: string | null;
  city: string | null;
  pin_code: string | null;
  abha_number: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  allergies: string | null;
  notes: string | null;
}

export interface Patient extends PatientInput {
  id: number;
  patient_code: string;
  full_name: string;
  age_years: number;
  last_visit_date: string | null;
  created_at: string;
  updated_at: string;
  created_by: UserRef | null;
}

/** GET /patients/{id} extras. */
export interface PatientDetail extends Patient {
  open_queue_token: { id: number; token_number: number; status: string; doctor: { id: number; name: string } } | null;
  upcoming_appointments: import('./appointment').Appointment[];
}

export interface PatientRef {
  id: number;
  patient_code: string;
  full_name: string;
  phone_number: string;
}
