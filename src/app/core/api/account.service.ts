import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../environment';
import { ApiResponse, AuthSession, ChangePasswordRequest, ResetPasswordRequest, ResetTokenInfo } from '../models';

/** §A1.5–A1.11 password recovery, change password and signed-in devices. */
@Injectable({ providedIn: 'root' })
export class AccountService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/auth`;

  forgotPassword(email: string): Observable<string> {
    return this.http.post<ApiResponse<null>>(`${this.base}/forgot-password`, { email }).pipe(map((r) => r.message));
  }

  checkResetToken(token: string): Observable<ResetTokenInfo> {
    return this.http.get<ApiResponse<ResetTokenInfo>>(`${this.base}/reset-password/${encodeURIComponent(token)}`).pipe(map((r) => r.data));
  }

  resetPassword(body: ResetPasswordRequest): Observable<string> {
    return this.http.post<ApiResponse<null>>(`${this.base}/reset-password`, body).pipe(map((r) => r.message));
  }

  changePassword(body: ChangePasswordRequest): Observable<string> {
    return this.http.post<ApiResponse<null>>(`${this.base}/change-password`, body).pipe(map((r) => r.message));
  }

  sessions(): Observable<AuthSession[]> {
    return this.http.get<ApiResponse<AuthSession[]>>(`${this.base}/sessions`).pipe(map((r) => r.data));
  }

  revokeSession(id: number): Observable<string> {
    return this.http.delete<ApiResponse<null>>(`${this.base}/sessions/${id}`).pipe(map((r) => r.message));
  }

  logoutOthers(): Observable<string> {
    return this.http.post<ApiResponse<{ revoked: number }>>(`${this.base}/logout-all`, {}).pipe(map((r) => r.message));
  }
}
