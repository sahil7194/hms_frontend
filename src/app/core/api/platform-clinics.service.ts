import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, switchMap } from 'rxjs';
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

/**
 * The API reports a half-finished onboarding only as status = provisioning. Setup runs inside the request, so
 * such a clinic is one whose schema step failed: roles, subscription and admin are saved before it.
 */
const toDetail = (c: Omit<ClinicDetail, 'provisioning'>): ClinicDetail => ({
  ...c,
  provisioning: c.status === 'provisioning' ? { done: ['seed_roles', 'start_subscription', 'create_admin'], failed_step: 'create_schema' } : null,
});

/** §B1 clinics (SSS). Writes answer without `stats`, so they are followed by a read of the full detail. */
@Injectable({ providedIn: 'root' })
export class PlatformClinicsService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/platform/clinics`;

  list(f: ClinicFilters & { per_page?: number }): Observable<ApiResponse<Clinic[]>> {
    return this.http.get<ApiResponse<Clinic[]>>(this.base, { params: toParams(f) });
  }

  get(id: number): Observable<ClinicDetail> {
    return this.http.get<ApiResponse<Omit<ClinicDetail, 'provisioning'>>>(`${this.base}/${id}`).pipe(map((r) => toDetail(r.data)));
  }

  create(body: ClinicCreateInput): Observable<ClinicDetail> {
    return this.http.post<ApiResponse<Clinic>>(this.base, body).pipe(switchMap((r) => this.get(r.data.id)));
  }

  update(id: number, body: ClinicUpdateInput): Observable<ClinicDetail> {
    return this.http.put<ApiResponse<Clinic>>(`${this.base}/${id}`, body).pipe(switchMap(() => this.get(id)));
  }

  setStatus(id: number, status: ClinicStatus, reason?: string): Observable<ClinicDetail> {
    return this.http.patch<ApiResponse<Clinic>>(`${this.base}/${id}/status`, { status, reason }).pipe(switchMap(() => this.get(id)));
  }

  retryProvisioning(id: number): Observable<ClinicDetail> {
    return this.http.post<ApiResponse<Clinic>>(`${this.base}/${id}/retry-provisioning`, {}).pipe(switchMap(() => this.get(id)));
  }

  remove(id: number): Observable<unknown> {
    return this.http.delete(`${this.base}/${id}`);
  }

  users(id: number): Observable<PlatformUser[]> {
    return this.http.get<ApiResponse<PlatformUser[]>>(`${this.base}/${id}/users`, { params: { per_page: 100 } }).pipe(map((r) => r.data));
  }
}
