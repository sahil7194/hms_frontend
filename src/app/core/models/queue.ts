import { IdName } from './api';
import { Gender } from './common';

export type QueueStatus = 'waiting' | 'called' | 'in_consultation' | 'completed' | 'skipped' | 'cancelled';


export interface QueueToken {
  id: number;
  queue_date: string;
  token_number: number;
  priority: number;
  status: QueueStatus;
  patient: { id: number; patient_code: string; full_name: string; age_years: number; gender: Gender };
  doctor: IdName;
  appointment_id: number | null;
  consultation_id: number | null;
  checked_in_at: string;
  called_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  wait_minutes: number;
  created_at: string;
  updated_at: string;
}

export type QueueSummary = Record<QueueStatus, number>;

export interface LiveQueue {
  doctor: IdName;
  queue_date: string;
  summary: QueueSummary;
  current: QueueToken | null;
  tokens: QueueToken[];
}

/** Allowed transitions for PATCH /queue/tokens/{id}/status (contract C5.4). */
export const QUEUE_TRANSITIONS: Record<QueueStatus, QueueStatus[]> = {
  waiting: ['called', 'skipped', 'cancelled'],
  called: ['in_consultation', 'skipped', 'waiting'],
  skipped: ['waiting'],
  in_consultation: ['completed'],
  completed: [],
  cancelled: [],
};

/** §C5.8 GET /queue/display — one panel per active doctor for the waiting-room TV. Patient names are shortened ("Rahul S."). */
export interface QueueDisplayPanel {
  doctor: { id: number; name: string; specialization: string };
  current: { token_number: number; patient_name: string; status: 'called' | 'in_consultation' } | null;
  next: { token_number: number; priority: number }[];
  waiting: number;
  on_leave: boolean;
}
export interface QueueDisplay {
  queue_date: string;
  generated_at: string;
  panels: QueueDisplayPanel[];
}

/** §C5.7 GET /queue/counters. `doctor` is null when settings.token_reset = daily_clinic. */
export interface QueueCounter {
  doctor: IdName | null;
  queue_date: string;
  last_token: number;
  next_token: number;
}
