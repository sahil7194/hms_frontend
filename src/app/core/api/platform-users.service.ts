import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../environment';
import { ApiResponse, AuthSession } from '../models';
import { DevResetMeta } from './account.service';
import { toParams } from './params';
import { PlatformUser } from './platform-clinics.service';

export interface PlatformUserFilters {
  search?: string;
  is_active?: 'true' | 'false' | '';
  role_id?: number | '';
  /** Mock extension: platform (clinic = null) or clinic staff. */
  scope?: 'platform' | 'clinic' | '';
  clinic_id?: number | '';
  page?: number;
}

export interface PlatformUserInput {
  name: string;
  email: string;
  phone_number: string | null;
  password?: string;
  is_active: boolean;
  role_ids: number[];
  clinic_id: null;
}

/** §A2 under /platform/users (perm platform.user.*). */
@Injectable({ providedIn: 'root' })
export class PlatformUsersService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/platform/users`;

  list(f: PlatformUserFilters): Observable<ApiResponse<PlatformUser[]>> {
    return this.http.get<ApiResponse<PlatformUser[]>>(this.base, { params: toParams(f) });
  }
  create(body: PlatformUserInput): Observable<PlatformUser> {
    return this.http.post<ApiResponse<PlatformUser>>(this.base, body).pipe(map((r) => r.data));
  }
  update(id: number, body: PlatformUserInput): Observable<PlatformUser> {
    return this.http.put<ApiResponse<PlatformUser>>(`${this.base}/${id}`, body).pipe(map((r) => r.data));
  }
  setActive(id: number, is_active: boolean): Observable<PlatformUser> {
    return this.http.patch<ApiResponse<PlatformUser>>(`${this.base}/${id}/status`, { is_active }).pipe(map((r) => r.data));
  }
  remove(id: number): Observable<unknown> {
    return this.http.delete(`${this.base}/${id}`);
  }
  sessions(id: number): Observable<Omit<AuthSession, 'is_current'>[]> {
    return this.http.get<ApiResponse<Omit<AuthSession, 'is_current'>[]>>(`${this.base}/${id}/sessions`).pipe(map((r) => r.data));
  }
  revokeSessions(id: number): Observable<string> {
    return this.http.delete<ApiResponse<{ revoked: number }>>(`${this.base}/${id}/sessions`).pipe(map((r) => r.message));
  }
  sendResetLink(id: number): Observable<ApiResponse<null> & { meta?: DevResetMeta }> {
    return this.http.post<ApiResponse<null> & { meta?: DevResetMeta }>(`${this.base}/${id}/send-reset-link`, {});
  }
}
