import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../environment';
import {
  ApiResponse, Coupon, CouponInput, CouponPreview, CouponStatus, Invoice, InvoiceInput, InvoiceStatus, Payment, PaymentInput, PaymentMode, PaymentStatus, PlanInput, PlanWithCount, Subscription,
  SubscriptionInput, SubscriptionStatus,
} from '../models';
import { toParams } from './params';

export interface CouponFilters {
  status?: CouponStatus | '';
  search?: string;
  page?: number;
  per_page?: number;
}

export interface SubscriptionFilters {
  clinic_id?: number | '';
  status?: SubscriptionStatus | '';
  plan_id?: number | '';
  expiring_in_days?: number | '';
  page?: number;
  per_page?: number;
}

export interface InvoiceFilters {
  clinic_id?: number | '';
  status?: InvoiceStatus | '';
  from?: string;
  to?: string;
  /** Issued / partially paid past the due date. */
  overdue?: boolean | '';
  page?: number;
  per_page?: number;
}

export interface PaymentFilters {
  invoice_id?: number | '';
  clinic_id?: number | '';
  payment_status?: PaymentStatus | '';
  payment_mode?: PaymentMode | '';
  from?: string;
  to?: string;
  page?: number;
  per_page?: number;
}

/** Payment detail (§B5.3) — with gateway_payload and the reason of the last status change. */
export type PaymentDetail = Payment & { status_reason: string | null };

/** §B2 plans · §B2a coupons · §B3 subscriptions · §B4 invoices · §B5 payments (SSS). */
@Injectable({ providedIn: 'root' })
export class PlatformBillingService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/platform`;

  // ── plans ──
  plans(isActive: '' | 'true' | 'false' = ''): Observable<PlanWithCount[]> {
    return this.http
      .get<ApiResponse<PlanWithCount[]>>(`${this.base}/subscription-plans`, { params: toParams({ is_active: isActive, per_page: 100 }) })
      .pipe(map((r) => r.data));
  }
  createPlan(body: PlanInput): Observable<PlanWithCount> {
    return this.http.post<ApiResponse<PlanWithCount>>(`${this.base}/subscription-plans`, body).pipe(map((r) => r.data));
  }
  updatePlan(id: number, body: PlanInput): Observable<PlanWithCount> {
    return this.http.put<ApiResponse<PlanWithCount>>(`${this.base}/subscription-plans/${id}`, body).pipe(map((r) => r.data));
  }
  deletePlan(id: number): Observable<unknown> {
    return this.http.delete(`${this.base}/subscription-plans/${id}`);
  }

  // ── coupons ──
  coupons(f: CouponFilters): Observable<ApiResponse<Coupon[]>> {
    return this.http.get<ApiResponse<Coupon[]>>(`${this.base}/coupons`, { params: toParams(f) });
  }
  couponCounts(search: string): Observable<Record<CouponStatus | 'all', number>> {
    return this.http.get<ApiResponse<Record<CouponStatus | 'all', number>>>(`${this.base}/coupons/counts`, { params: toParams({ search }) }).pipe(map((r) => r.data));
  }
  coupon(id: number): Observable<Coupon> {
    return this.http.get<ApiResponse<Coupon>>(`${this.base}/coupons/${id}`).pipe(map((r) => r.data));
  }
  createCoupon(body: CouponInput): Observable<Coupon> {
    return this.http.post<ApiResponse<Coupon>>(`${this.base}/coupons`, body).pipe(map((r) => r.data));
  }
  updateCoupon(id: number, body: CouponInput): Observable<Coupon> {
    return this.http.put<ApiResponse<Coupon>>(`${this.base}/coupons/${id}`, body).pipe(map((r) => r.data));
  }
  deleteCoupon(id: number): Observable<unknown> {
    return this.http.delete(`${this.base}/coupons/${id}`);
  }
  /** Checks a code and prices the invoice; saves nothing. No clinic yet while onboarding. */
  previewCoupon(code: string, planId: number, clinicId: number | null): Observable<CouponPreview> {
    return this.http
      .post<ApiResponse<CouponPreview>>(`${this.base}/coupons/preview`, { coupon_code: code, subscription_plan_id: planId, clinic_id: clinicId })
      .pipe(map((r) => r.data));
  }

  // ── subscriptions ──
  subscriptions(f: SubscriptionFilters): Observable<ApiResponse<Subscription[]>> {
    return this.http.get<ApiResponse<Subscription[]>>(`${this.base}/subscriptions`, { params: toParams(f) });
  }
  clinicSubscriptions(clinicId: number): Observable<Subscription[]> {
    return this.http.get<ApiResponse<Subscription[]>>(`${this.base}/clinics/${clinicId}/subscriptions`, { params: { per_page: 100 } }).pipe(map((r) => r.data));
  }
  assign(clinicId: number, body: SubscriptionInput): Observable<Subscription> {
    return this.http.post<ApiResponse<Subscription>>(`${this.base}/clinics/${clinicId}/subscriptions`, body).pipe(map((r) => r.data));
  }
  patchSubscription(id: number, body: { auto_renew?: boolean; valid_till?: string }): Observable<Subscription> {
    return this.http.patch<ApiResponse<Subscription>>(`${this.base}/subscriptions/${id}`, body).pipe(map((r) => r.data));
  }
  cancelSubscription(id: number): Observable<Subscription> {
    return this.http.post<ApiResponse<Subscription>>(`${this.base}/subscriptions/${id}/cancel`, {}).pipe(map((r) => r.data));
  }

  // ── invoices ──
  invoices(f: InvoiceFilters): Observable<ApiResponse<Invoice[]>> {
    return this.http.get<ApiResponse<Invoice[]>>(`${this.base}/invoices`, { params: toParams(f) });
  }
  invoice(id: number): Observable<Invoice> {
    return this.http.get<ApiResponse<Invoice>>(`${this.base}/invoices/${id}`).pipe(map((r) => r.data));
  }
  createInvoice(body: InvoiceInput & { note?: string }): Observable<Invoice> {
    return this.http.post<ApiResponse<Invoice>>(`${this.base}/invoices`, body).pipe(map((r) => r.data));
  }
  updateInvoice(id: number, body: InvoiceInput & { note?: string }): Observable<Invoice> {
    return this.http.put<ApiResponse<Invoice>>(`${this.base}/invoices/${id}`, body).pipe(map((r) => r.data));
  }
  issueInvoice(id: number): Observable<Invoice> {
    return this.http.post<ApiResponse<Invoice>>(`${this.base}/invoices/${id}/issue`, {}).pipe(map((r) => r.data));
  }
  voidInvoice(id: number): Observable<Invoice> {
    return this.http.post<ApiResponse<Invoice>>(`${this.base}/invoices/${id}/void`, {}).pipe(map((r) => r.data));
  }

  // ── payments ──
  payments(f: PaymentFilters): Observable<ApiResponse<Payment[]>> {
    return this.http.get<ApiResponse<Payment[]>>(`${this.base}/payments`, { params: toParams(f) });
  }
  payment(id: number): Observable<PaymentDetail> {
    return this.http.get<ApiResponse<PaymentDetail>>(`${this.base}/payments/${id}`).pipe(map((r) => r.data));
  }
  recordPayment(invoiceId: number, body: PaymentInput): Observable<Payment> {
    return this.http.post<ApiResponse<Payment>>(`${this.base}/invoices/${invoiceId}/payments`, body).pipe(map((r) => r.data));
  }
  setPaymentStatus(id: number, payment_status: PaymentStatus, reason?: string): Observable<PaymentDetail> {
    return this.http.patch<ApiResponse<PaymentDetail>>(`${this.base}/payments/${id}/status`, { payment_status, reason }).pipe(map((r) => r.data));
  }
}
