import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../environment';
import { ApiResponse, Clinic, InvoiceCouponPreview } from '../models';
import {
  ClinicProfileInput, CurrentSubscription, Invoice, Plan, Subscription,
} from '../../features/clinic/billing/billing.models';

/** Clinic-facing billing endpoints (§B1–B5). */
@Injectable({ providedIn: 'root' })
export class BillingService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl;

  current(): Observable<CurrentSubscription | null> {
    return this.http.get<ApiResponse<CurrentSubscription | null>>(`${this.base}/clinic/subscription`).pipe(map((r) => r.data));
  }

  history(): Observable<Subscription[]> {
    return this.http.get<ApiResponse<Subscription[]>>(`${this.base}/clinic/subscriptions`).pipe(map((r) => r.data));
  }

  plans(): Observable<Plan[]> {
    return this.http.get<ApiResponse<Plan[]>>(`${this.base}/subscription-plans`).pipe(map((r) => r.data));
  }

  invoices(): Observable<Invoice[]> {
    return this.http.get<ApiResponse<Invoice[]>>(`${this.base}/clinic/invoices`, { params: { per_page: 100 } }).pipe(map((r) => r.data));
  }

  invoice(id: number): Observable<Invoice> {
    return this.http.get<ApiResponse<Invoice>>(`${this.base}/clinic/invoices/${id}`).pipe(map((r) => r.data));
  }

  /** Prices the invoice with a coupon; saves nothing. */
  previewCoupon(id: number, code: string): Observable<InvoiceCouponPreview> {
    return this.http.post<ApiResponse<InvoiceCouponPreview>>(`${this.base}/clinic/invoices/${id}/coupon/preview`, { coupon_code: code }).pipe(map((r) => r.data));
  }

  /** Uses the coupon. The invoice comes back paid when nothing is left to pay. */
  applyCoupon(id: number, code: string): Observable<Invoice> {
    return this.http.post<ApiResponse<Invoice>>(`${this.base}/clinic/invoices/${id}/coupon`, { coupon_code: code }).pipe(map((r) => r.data));
  }

  /** application/pdf (§B4.3). Callers fall back to the print view if it fails. */
  invoicePdf(id: number): Observable<Blob> {
    return this.http.get(`${this.base}/clinic/invoices/${id}/pdf`, { responseType: 'blob' });
  }

  profile(): Observable<Clinic> {
    return this.http.get<ApiResponse<Clinic>>(`${this.base}/clinic/profile`).pipe(map((r) => r.data));
  }

  saveProfile(body: ClinicProfileInput): Observable<Clinic> {
    return this.http.put<ApiResponse<Clinic>>(`${this.base}/clinic/profile`, body).pipe(map((r) => r.data));
  }
}
