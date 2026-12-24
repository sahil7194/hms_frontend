import { IdName } from './api';
import { UserRef } from './common';
import { PatientRef } from './patient';
import { QueueStatus } from './queue';

export type AppointmentType = 'new_visit' | 'follow_up';
export type AppointmentSource = 'walk_in' | 'phone' | 'online';
export type AppointmentStatus = 'booked' | 'checked_in' | 'in_consultation' | 'completed' | 'cancelled' | 'no_show';

export interface AppointmentInput {
  patient_id: number;
  doctor_id: number;
  appointment_date: string;
  start_time: string | null;
  end_time: string | null;
  type: AppointmentType;
  source: AppointmentSource;
  reason: string | null;
}

export interface Appointment {
  id: number;
  appointment_date: string;
  start_time: string | null;
  end_time: string | null;
  type: AppointmentType;
  source: AppointmentSource;
  status: AppointmentStatus;
  reason: string | null;
  cancel_reason: string | null;
  patient: PatientRef;
  doctor: IdName;
  queue_token: { id: number; token_number: number; status: QueueStatus } | null;
  created_at: string;
  updated_at: string;
  created_by: UserRef | null;
}
