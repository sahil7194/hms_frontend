import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../environment';
import { ApiResponse } from '../models';
import { ClinicUser, UserFilters, UserInput } from '../../features/clinic/users/user.models';

/** §A2 clinic users. */
@Injectable({ providedIn: 'root' })
export class UsersService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/users`;

  list(f: UserFilters): Observable<ApiResponse<ClinicUser[]>> {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(f)) if (v !== '' && v != null) params = params.set(k, v);
    return this.http.get<ApiResponse<ClinicUser[]>>(this.base, { params });
  }

  create(body: UserInput): Observable<ClinicUser> {
    return this.http.post<ApiResponse<ClinicUser>>(this.base, body).pipe(map((r) => r.data));
  }

  update(id: number, body: UserInput): Observable<ClinicUser> {
    return this.http.put<ApiResponse<ClinicUser>>(`${this.base}/${id}`, body).pipe(map((r) => r.data));
  }

  setActive(id: number, is_active: boolean): Observable<ClinicUser> {
    return this.http.patch<ApiResponse<ClinicUser>>(`${this.base}/${id}/status`, { is_active }).pipe(map((r) => r.data));
  }

  remove(id: number): Observable<unknown> {
    return this.http.delete(`${this.base}/${id}`);
  }

  sendResetLink(id: number): Observable<unknown> {
    return this.http.post(`${this.base}/${id}/send-reset-link`, {});
  }
}
