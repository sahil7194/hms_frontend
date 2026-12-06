import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../environment';
import { ApiResponse, Appointment, AppointmentInput, DaySlots, Doctor, PageMeta, Patient, QueueToken } from '../models';

export interface AppointmentFilters {
  date?: string;
  from?: string;
  to?: string;
  doctor_id?: number | null;
  patient_id?: number | null;
  status?: string;
  source?: string;
  page?: number;
  per_page?: number;
}

export interface Page<T> {
  rows: T[];
  meta: PageMeta | null;
}

/** C4 appointments, C2.6 slots, plus the small lookups the booking / walk-in screens need. */
@Injectable({ providedIn: 'root' })
export class AppointmentsService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl;

  list(f: AppointmentFilters): Observable<Page<Appointment>> {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== null && v !== '') params = params.set(k, String(v));
    return this.http
      .get<ApiResponse<Appointment[]>>(`${this.base}/appointments`, { params })
      .pipe(map((r) => ({ rows: r.data, meta: r.meta ?? null })));
  }

  get(id: number): Observable<Appointment> {
    return this.http.get<ApiResponse<Appointment>>(`${this.base}/appointments/${id}`).pipe(map((r) => r.data));
  }

  create(body: AppointmentInput): Observable<Appointment> {
    return this.http.post<ApiResponse<Appointment>>(`${this.base}/appointments`, body).pipe(map((r) => r.data));
  }

  update(id: number, body: AppointmentInput): Observable<Appointment> {
    return this.http.put<ApiResponse<Appointment>>(`${this.base}/appointments/${id}`, body).pipe(map((r) => r.data));
  }

  cancel(id: number, cancel_reason: string): Observable<Appointment> {
    return this.http.post<ApiResponse<Appointment>>(`${this.base}/appointments/${id}/cancel`, { cancel_reason }).pipe(map((r) => r.data));
  }

  noShow(id: number): Observable<Appointment> {
    return this.http.post<ApiResponse<Appointment>>(`${this.base}/appointments/${id}/no-show`, {}).pipe(map((r) => r.data));
  }

  checkIn(id: number, priority = 0): Observable<QueueToken> {
    return this.http.post<ApiResponse<QueueToken>>(`${this.base}/appointments/${id}/check-in`, { priority }).pipe(map((r) => r.data));
  }

  remove(id: number): Observable<void> {
    return this.http.delete<ApiResponse<null>>(`${this.base}/appointments/${id}`).pipe(map(() => undefined));
  }

  /** §C2.6 */
  slots(doctorId: number, date: string): Observable<DaySlots> {
    return this.http.get<ApiResponse<DaySlots>>(`${this.base}/doctors/${doctorId}/slots`, { params: { date } }).pipe(map((r) => r.data));
  }

  /** §C2.2 – active doctors for selects. */
  activeDoctors(): Observable<Doctor[]> {
    return this.http.get<ApiResponse<Doctor[]>>(`${this.base}/doctors`, { params: { is_active: true, per_page: 100 } }).pipe(map((r) => r.data));
  }

  /** §C3.2 – patient lookup for pickers. */
  searchPatients(search: string): Observable<Patient[]> {
    return this.http.get<ApiResponse<Patient[]>>(`${this.base}/patients`, { params: { search, per_page: 8 } }).pipe(map((r) => r.data));
  }

  patient(id: number): Observable<Patient> {
    return this.http.get<ApiResponse<Patient>>(`${this.base}/patients/${id}`).pipe(map((r) => r.data));
  }

  /** §C5.1 walk-in token. */
  createWalkIn(patient_id: number, doctor_id: number, priority = 0): Observable<QueueToken> {
    return this.http.post<ApiResponse<QueueToken>>(`${this.base}/queue/tokens`, { patient_id, doctor_id, priority }).pipe(map((r) => r.data));
  }
}
