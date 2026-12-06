import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../environment';
import { ApiResponse, Appointment, Consultation, IdName, PageMeta, Patient, PatientDetail, PatientInput, PatientRef, PrescriptionItem, Vitals } from '../models';

export interface PatientListQuery {
  search?: string;
  gender?: string;
  phone_number?: string;
  sort?: string;
  page?: number;
  per_page?: number;
}

export interface Paged<T> {
  data: T[];
  meta: PageMeta | null;
}

/** GET /patients/{id}/vitals row. */
export type VisitVitals = Vitals & { visit_date: string; consultation_id: number };
/** GET /patients/{id}/prescriptions row. */
export type VisitPrescriptionItem = PrescriptionItem & { visit_date: string; consultation_id: number; doctor: IdName };
/** POST /patients answer: the patient plus meta.possible_duplicates. */
export interface CreatedPatient {
  patient: Patient;
  possibleDuplicates: PatientRef[];
}

const toParams = (o: object) =>
  Object.entries(o).reduce((p, [k, v]) => (v === undefined || v === null || v === '' ? p : p.set(k, String(v))), new HttpParams());

@Injectable({ providedIn: 'root' })
export class PatientsService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/patients`;

  list(query: PatientListQuery): Observable<Paged<Patient>> {
    return this.http.get<ApiResponse<Patient[]>>(this.base, { params: toParams(query) }).pipe(map((r) => ({ data: r.data, meta: r.meta ?? null })));
  }

  get(id: number | string): Observable<PatientDetail> {
    return this.http.get<ApiResponse<PatientDetail>>(`${this.base}/${id}`).pipe(map((r) => r.data));
  }

  byCode(code: string): Observable<PatientDetail> {
    return this.http.get<ApiResponse<PatientDetail>>(`${this.base}/by-code/${encodeURIComponent(code)}`).pipe(map((r) => r.data));
  }

  create(body: PatientInput): Observable<CreatedPatient> {
    return this.http.post<ApiResponse<Patient>>(this.base, body).pipe(
      map((r) => ({
        patient: r.data,
        possibleDuplicates: ((r.meta as unknown as { possible_duplicates?: PatientRef[] } | undefined)?.possible_duplicates ?? []),
      })),
    );
  }

  update(id: number | string, body: PatientInput): Observable<PatientDetail> {
    return this.http.put<ApiResponse<PatientDetail>>(`${this.base}/${id}`, body).pipe(map((r) => r.data));
  }

  delete(id: number | string): Observable<void> {
    return this.http.delete<ApiResponse<null>>(`${this.base}/${id}`).pipe(map(() => undefined));
  }

  consultations(id: number | string, page = 1, perPage = 20): Observable<Paged<Consultation>> {
    return this.http
      .get<ApiResponse<Consultation[]>>(`${this.base}/${id}/consultations`, { params: toParams({ page, per_page: perPage }) })
      .pipe(map((r) => ({ data: r.data, meta: r.meta ?? null })));
  }

  appointments(id: number | string, page = 1, perPage = 20): Observable<Paged<Appointment>> {
    return this.http
      .get<ApiResponse<Appointment[]>>(`${this.base}/${id}/appointments`, { params: toParams({ page, per_page: perPage }) })
      .pipe(map((r) => ({ data: r.data, meta: r.meta ?? null })));
  }

  vitals(id: number | string): Observable<VisitVitals[]> {
    return this.http.get<ApiResponse<VisitVitals[]>>(`${this.base}/${id}/vitals`).pipe(map((r) => r.data));
  }

  prescriptions(id: number | string): Observable<VisitPrescriptionItem[]> {
    return this.http.get<ApiResponse<VisitPrescriptionItem[]>>(`${this.base}/${id}/prescriptions`).pipe(map((r) => r.data));
  }
}
