import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../environment';
import { ApiResponse, Doctor, DoctorInput, DoctorLeave, DoctorLeaveInput, DoctorSchedule, DoctorScheduleInput, IdName } from '../models';

export interface DoctorFilters {
  search?: string;
  is_active?: '' | 'true' | 'false';
  specialization?: string;
  page?: number;
  per_page?: number;
}

/** Leave write responses carry `meta.affected_appointments` (§C2.5). */
export interface LeaveResult {
  leave: DoctorLeave;
  affected: number;
}

/** GET /doctor-leaves rows (calendar across doctors). */
export type ClinicLeave = DoctorLeave & { doctor?: IdName | null };

const params = (o: object) => {
  let p = new HttpParams();
  for (const [k, v] of Object.entries(o)) if (v !== '' && v != null) p = p.set(k, v);
  return p;
};

@Injectable({ providedIn: 'root' })
export class DoctorsService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/doctors`;

  list(f: DoctorFilters = {}): Observable<ApiResponse<Doctor[]>> {
    return this.http.get<ApiResponse<Doctor[]>>(this.base, { params: params(f) });
  }

  get(id: number): Observable<Doctor> {
    return this.http.get<ApiResponse<Doctor>>(`${this.base}/${id}`).pipe(map((r) => r.data));
  }

  create(input: DoctorInput): Observable<Doctor> {
    return this.http.post<ApiResponse<Doctor>>(this.base, input).pipe(map((r) => r.data));
  }

  update(id: number, input: DoctorInput): Observable<Doctor> {
    return this.http.put<ApiResponse<Doctor>>(`${this.base}/${id}`, input).pipe(map((r) => r.data));
  }

  setStatus(id: number, is_active: boolean): Observable<Doctor> {
    return this.http.patch<ApiResponse<Doctor>>(`${this.base}/${id}/status`, { is_active }).pipe(map((r) => r.data));
  }

  remove(id: number): Observable<void> {
    return this.http.delete<ApiResponse<null>>(`${this.base}/${id}`).pipe(map(() => undefined));
  }

  schedules(id: number): Observable<DoctorSchedule[]> {
    return this.http.get<ApiResponse<DoctorSchedule[]>>(`${this.base}/${id}/schedules`).pipe(map((r) => r.data));
  }

  /** Replace the full week (§C2.3). */
  saveWeek(id: number, schedules: DoctorScheduleInput[]): Observable<DoctorSchedule[]> {
    return this.http.put<ApiResponse<DoctorSchedule[]>>(`${this.base}/${id}/schedules`, { schedules }).pipe(map((r) => r.data));
  }

  leaves(id: number, from?: string, to?: string): Observable<DoctorLeave[]> {
    return this.http.get<ApiResponse<DoctorLeave[]>>(`${this.base}/${id}/leaves`, { params: params({ from, to }) }).pipe(map((r) => r.data));
  }

  addLeave(id: number, input: DoctorLeaveInput): Observable<LeaveResult> {
    return this.http.post<ApiResponse<DoctorLeave>>(`${this.base}/${id}/leaves`, input).pipe(map(toLeaveResult));
  }

  updateLeave(id: number, leaveId: number, input: DoctorLeaveInput): Observable<LeaveResult> {
    return this.http.put<ApiResponse<DoctorLeave>>(`${this.base}/${id}/leaves/${leaveId}`, input).pipe(map(toLeaveResult));
  }

  deleteLeave(id: number, leaveId: number): Observable<void> {
    return this.http.delete<ApiResponse<null>>(`${this.base}/${id}/leaves/${leaveId}`).pipe(map(() => undefined));
  }

  /** All doctors' leaves in a window (DD-MM-YYYY). */
  clinicLeaves(from: string, to: string): Observable<ClinicLeave[]> {
    return this.http
      .get<ApiResponse<ClinicLeave[]>>(`${environment.apiBaseUrl}/doctor-leaves`, { params: params({ from, to }) })
      .pipe(map((r) => r.data));
  }
}

function toLeaveResult(r: ApiResponse<DoctorLeave>): LeaveResult {
  const meta = r.meta as unknown as { affected_appointments?: number } | undefined;
  return { leave: r.data, affected: meta?.affected_appointments ?? 0 };
}
