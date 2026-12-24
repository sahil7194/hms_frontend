import { UserRef } from './common';

export interface DoctorInput {
  name: string;
  phone_number: string;
  email: string | null;
  specialization: string;
  qualification: string;
  registration_number: string;
  consultation_fee: number;
  follow_up_fee: number;
  follow_up_days: number;
  is_active: boolean;
  user_id: number | null;
}

export interface Doctor extends Omit<DoctorInput, 'user_id'> {
  id: number;
  user: { id: number; name: string; email: string } | null;
  created_at: string;
  updated_at: string;
  /** Detail only (GET /doctors/{id}). */
  schedules?: DoctorSchedule[];
}

/** 0 = Sunday … 6 = Saturday */
export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface DoctorScheduleInput {
  day_of_week: DayOfWeek;
  start_time: string;
  end_time: string;
  slot_minutes: number | null;
  max_patients: number | null;
  is_active: boolean;
}

export interface DoctorSchedule extends DoctorScheduleInput {
  id: number;
  doctor_id: number;
  day_name: string;
  effective_slot_minutes: number;
  created_at: string;
  updated_at: string;
}

export interface DoctorLeaveInput {
  leave_date: string;
  start_time: string | null;
  end_time: string | null;
  reason: string | null;
}

export interface DoctorLeave extends DoctorLeaveInput {
  id: number;
  doctor_id: number;
  created_at: string;
  created_by: UserRef | null;
}

export interface Slot {
  start_time: string;
  end_time: string;
  available: boolean;
}

export interface DaySlots {
  date: string;
  on_leave: boolean;
  slots: Slot[];
}
