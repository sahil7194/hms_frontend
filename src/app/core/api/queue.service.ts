import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../environment';
import { ApiResponse, Doctor, IdName, LiveQueue, QueueCounter, QueueDisplay, QueueStatus, QueueToken } from '../models';
import { toParams } from './params';

export interface TokenHistoryFilters {
  doctor_id?: number | '';
  patient_id?: number | '';
  status?: QueueStatus | '';
  from?: string;
  to?: string;
  page?: number;
}

/** §C5 queue. */
@Injectable({ providedIn: 'root' })
export class QueueService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl;

  /** Active doctors for the queue tabs. */
  doctors(): Observable<IdName[]> {
    return this.http
      .get<ApiResponse<Doctor[]>>(`${this.base}/doctors`, { params: { is_active: true, per_page: 100 } })
      .pipe(map((r) => r.data.map(({ id, name }) => ({ id, name }))));
  }

  live(doctorId: number, date?: string): Observable<LiveQueue> {
    let params = new HttpParams().set('doctor_id', doctorId);
    if (date) params = params.set('date', date);
    return this.http.get<ApiResponse<LiveQueue>>(`${this.base}/queue`, { params }).pipe(map((r) => r.data));
  }

  /** §C5.8 waiting-room TV. */
  display(date?: string): Observable<QueueDisplay> {
    return this.http.get<ApiResponse<QueueDisplay>>(`${this.base}/queue/display`, { params: toParams({ date }) }).pipe(map((r) => r.data));
  }

  /** §C5.7 */
  counters(date?: string): Observable<QueueCounter[]> {
    return this.http.get<ApiResponse<QueueCounter[]>>(`${this.base}/queue/counters`, { params: toParams({ date }) }).pipe(map((r) => r.data));
  }

  /** §C5.6 paginated token history. */
  history(f: TokenHistoryFilters): Observable<ApiResponse<QueueToken[]>> {
    return this.http.get<ApiResponse<QueueToken[]>>(`${this.base}/queue/tokens`, { params: toParams(f) });
  }

  callNext(doctorId: number): Observable<QueueToken | null> {
    return this.http.post<ApiResponse<QueueToken | null>>(`${this.base}/queue/call-next`, { doctor_id: doctorId }).pipe(map((r) => r.data));
  }

  setStatus(id: number, status: QueueStatus): Observable<QueueToken> {
    return this.http.patch<ApiResponse<QueueToken>>(`${this.base}/queue/tokens/${id}/status`, { status }).pipe(map((r) => r.data));
  }

  /** §C5.5 — 0 = normal; higher is called first. */
  setPriority(id: number, priority: number): Observable<QueueToken> {
    return this.http.patch<ApiResponse<QueueToken>>(`${this.base}/queue/tokens/${id}/priority`, { priority }).pipe(map((r) => r.data));
  }

  /** Move a waiting token to another doctor; it gets a new number. */
  moveToDoctor(id: number, doctorId: number): Observable<QueueToken> {
    return this.http.patch<ApiResponse<QueueToken>>(`${this.base}/queue/tokens/${id}/doctor`, { doctor_id: doctorId }).pipe(map((r) => r.data));
  }
}
