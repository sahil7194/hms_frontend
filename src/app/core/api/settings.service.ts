import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../environment';
import { ApiResponse, ClinicSettings, ClinicSettingsInput } from '../models';

@Injectable({ providedIn: 'root' })
export class SettingsService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiBaseUrl}/clinic/settings`;

  get(): Observable<ClinicSettings> {
    return this.http.get<ApiResponse<ClinicSettings>>(this.url).pipe(map((r) => r.data));
  }

  save(input: ClinicSettingsInput): Observable<ClinicSettings> {
    return this.http.put<ApiResponse<ClinicSettings>>(this.url, input).pipe(map((r) => r.data));
  }
}
