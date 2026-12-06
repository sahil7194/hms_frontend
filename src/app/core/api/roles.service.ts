import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { environment } from '../environment';
import { ApiResponse } from '../models';
import { PermissionGroup, Role, RoleInput } from '../../features/clinic/users/user.models';

/** §A3 roles & permissions. Clinic users use /roles, platform (SSS) users /platform/roles; /permissions follows the token's scope. */
@Injectable({ providedIn: 'root' })
export class RolesService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly base = environment.apiBaseUrl;
  private get roles(): string {
    return `${this.base}${this.auth.isPlatformUser() ? '/platform' : ''}/roles`;
  }

  list(): Observable<Role[]> {
    return this.http.get<ApiResponse<Role[]>>(this.roles, { params: { per_page: 100 } }).pipe(map((r) => r.data));
  }

  permissions(): Observable<PermissionGroup[]> {
    return this.http.get<ApiResponse<PermissionGroup[]>>(`${this.base}/permissions`).pipe(map((r) => r.data));
  }

  create(body: RoleInput): Observable<Role> {
    return this.http.post<ApiResponse<Role>>(this.roles, body).pipe(map((r) => r.data));
  }

  update(id: number, body: RoleInput): Observable<Role> {
    return this.http.put<ApiResponse<Role>>(`${this.roles}/${id}`, body).pipe(map((r) => r.data));
  }

  remove(id: number): Observable<unknown> {
    return this.http.delete(`${this.roles}/${id}`);
  }
}
