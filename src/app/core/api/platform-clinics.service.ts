import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../environment';
import { ApiResponse, Clinic, ClinicCreateInput, ClinicDetail, ClinicFilters, ClinicStatus, ClinicUpdateInput, RoleRef } from '../models';
import { toParams } from './params';

/** A user row as /platform/clinics/{id}/users and /platform/users return it (§A2.2). */
export interface PlatformUser {
  id: number;
  name: string;
  email: string;
  phone_number: string | null;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
  clinic: { id: number; name: string } | null;
  roles: RoleRef[];
}

/** §B1 clinics (SSS). */
@Injectable({ providedIn: 'root' })
export class PlatformClinicsService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/platform/clinics`;

  list(f: ClinicFilters & { per_page?: number }): Observable<ApiResponse<Clinic[]>> {
    return this.http.get<ApiResponse<Clinic[]>>(this.base, { params: toParams(f) });
  }

  get(id: number): Observable<ClinicDetail> {
    return this.http.get<ApiResponse<ClinicDetail>>(`${this.base}/${id}`).pipe(map((r) => r.data));
  }

  create(body: ClinicCreateInput): Observable<ClinicDetail> {
    return this.http.post<ApiResponse<ClinicDetail>>(this.base, body).pipe(map((r) => r.data));
  }

  update(id: number, body: ClinicUpdateInput): Observable<ClinicDetail> {
    return this.http.put<ApiResponse<ClinicDetail>>(`${this.base}/${id}`, body).pipe(map((r) => r.data));
  }

  setStatus(id: number, status: ClinicStatus, reason?: string): Observable<ApiResponse<ClinicDetail>> {
    return this.http.patch<ApiResponse<ClinicDetail>>(`${this.base}/${id}/status`, { status, reason });
  }

  retryProvisioning(id: number): Observable<ClinicDetail> {
    return this.http.post<ApiResponse<ClinicDetail>>(`${this.base}/${id}/retry-provisioning`, {}).pipe(map((r) => r.data));
  }

  remove(id: number): Observable<unknown> {
    return this.http.delete(`${this.base}/${id}`);
  }

  users(id: number): Observable<PlatformUser[]> {
    return this.http.get<ApiResponse<PlatformUser[]>>(`${this.base}/${id}/users`, { params: { per_page: 100 } }).pipe(map((r) => r.data));
  }
}
