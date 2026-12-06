import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../environment';
import { ApiResponse, Medicine, MedicineForm, MedicineInput, PageMeta } from '../models';

export interface MedicineFilters {
  search?: string;
  form?: MedicineForm | '';
  is_active?: boolean | null;
  page?: number;
  per_page?: number;
}

/** C7 Medicines (clinic formulary). */
@Injectable({ providedIn: 'root' })
export class MedicinesService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/medicines`;

  list(f: MedicineFilters = {}): Observable<{ data: Medicine[]; meta: PageMeta | undefined }> {
    let params = new HttpParams();
    if (f.search?.trim()) params = params.set('search', f.search.trim());
    if (f.form) params = params.set('form', f.form);
    if (f.is_active != null) params = params.set('is_active', f.is_active);
    if (f.page) params = params.set('page', f.page);
    if (f.per_page) params = params.set('per_page', f.per_page);
    return this.http.get<ApiResponse<Medicine[]>>(this.base, { params }).pipe(map((r) => ({ data: r.data, meta: r.meta })));
  }

  /** Autocomplete for the prescription builder: active only, 10 rows. */
  search(term: string): Observable<Medicine[]> {
    return this.list({ search: term, is_active: true, per_page: 10 }).pipe(map((r) => r.data));
  }

  create(body: MedicineInput): Observable<Medicine> {
    return this.http.post<ApiResponse<Medicine>>(this.base, body).pipe(map((r) => r.data));
  }

  update(id: number, body: MedicineInput): Observable<Medicine> {
    return this.http.put<ApiResponse<Medicine>>(`${this.base}/${id}`, body).pipe(map((r) => r.data));
  }

  /** DELETE = soft deactivate (is_active false). */
  deactivate(id: number): Observable<Medicine> {
    return this.http.delete<ApiResponse<Medicine>>(`${this.base}/${id}`).pipe(map((r) => r.data));
  }
}
