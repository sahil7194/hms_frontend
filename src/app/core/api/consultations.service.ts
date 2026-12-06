import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, throwError } from 'rxjs';
import { environment } from '../environment';
import {
  ApiResponse, ClinicSettings, Consultation, ConsultationInput, ConsultationStatus, PageMeta, Vitals, VitalsInput,
} from '../models';

export interface ConsultationFilters {
  doctor_id?: number | null;
  patient_id?: number | null;
  status?: ConsultationStatus | '';
  date?: string | null;
  from?: string | null;
  to?: string | null;
  search?: string;
  page?: number;
  per_page?: number;
}

export interface Paged<T> {
  data: T[];
  meta: PageMeta | undefined;
}

/** C6 Consultations, vitals and prescriptions. */
@Injectable({ providedIn: 'root' })
export class ConsultationsService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiBaseUrl;
  private readonly base = `${environment.apiBaseUrl}/consultations`;

  /**
   * Start (or resume) the consultation for a queue token.
   * POST /consultations; on 409 (one already exists) falls back to GET /queue/tokens/{id}/consultation.
   */
  start(queueTokenId: number): Observable<Consultation> {
    return this.http.post<ApiResponse<Consultation>>(this.base, { queue_token_id: queueTokenId }).pipe(
      map((r) => r.data),
      catchError((e: unknown) =>
        e instanceof HttpErrorResponse && e.status === 409 ? this.byToken(queueTokenId) : throwError(() => e),
      ),
    );
  }

  byToken(queueTokenId: number): Observable<Consultation> {
    return this.http.get<ApiResponse<Consultation>>(`${this.api}/queue/tokens/${queueTokenId}/consultation`).pipe(map((r) => r.data));
  }

  list(f: ConsultationFilters = {}): Observable<Paged<Consultation>> {
    return this.http
      .get<ApiResponse<Consultation[]>>(this.base, { params: toParams(f) })
      .pipe(map((r) => ({ data: r.data, meta: r.meta })));
  }

  followUps(f: { from?: string | null; to?: string | null; doctor_id?: number | null; page?: number } = {}): Observable<Paged<Consultation>> {
    return this.http
      .get<ApiResponse<Consultation[]>>(`${this.base}/follow-ups`, { params: toParams(f) })
      .pipe(map((r) => ({ data: r.data, meta: r.meta })));
  }

  get(id: number): Observable<Consultation> {
    return this.http.get<ApiResponse<Consultation>>(`${this.base}/${id}`).pipe(map((r) => r.data));
  }

  /** Full-body autosave (§C6.2). */
  update(id: number, body: ConsultationInput): Observable<Consultation> {
    return this.http.put<ApiResponse<Consultation>>(`${this.base}/${id}`, body).pipe(map((r) => r.data));
  }

  saveVitals(id: number, body: VitalsInput): Observable<Vitals> {
    return this.http.put<ApiResponse<Vitals>>(`${this.base}/${id}/vitals`, body).pipe(map((r) => r.data));
  }

  complete(id: number): Observable<Consultation> {
    return this.http.post<ApiResponse<Consultation>>(`${this.base}/${id}/complete`, {}).pipe(map((r) => r.data));
  }

  cancel(id: number, reason: string): Observable<Consultation> {
    return this.http.post<ApiResponse<Consultation>>(`${this.base}/${id}/cancel`, { reason }).pipe(map((r) => r.data));
  }

  copyPrescription(id: number, fromConsultationId: number): Observable<Consultation> {
    return this.http
      .post<ApiResponse<Consultation>>(`${this.base}/${id}/copy-prescription`, { from_consultation_id: fromConsultationId })
      .pipe(map((r) => r.data));
  }

  /** Clinic settings for the print header (C1.1). */
  settings(): Observable<ClinicSettings> {
    return this.http.get<ApiResponse<ClinicSettings>>(`${this.api}/clinic/settings`).pipe(map((r) => r.data));
  }
}

function toParams(f: object): HttpParams {
  let p = new HttpParams();
  for (const [k, v] of Object.entries(f)) {
    if (v === null || v === undefined || v === '') continue;
    p = p.set(k, String(v).trim());
  }
  return p;
}
