/** Part B billing: §B2 plans, §B2a coupons, §B3 subscriptions, §B4 invoices, §B5 payments. Shared by clinic and platform screens. */
import { IdName } from './api';
import { SubscriptionStatus } from './clinic';


export interface Plan {
  id: number;
  code: string;
  name: string;
  description: string | null;
  price: number;
  validity_months: number;
  /** null = unlimited */
  max_doctors: number | null;
  max_users: number | null;
  features: Record<string, boolean>;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Subscription {
  id: number;
  clinic: IdName;
  plan: { id: number; code: string; name: string };
  status: SubscriptionStatus;
  price: number;
  max_doctors: number | null;
  max_users: number | null;
  valid_from: string;
  valid_till: string;
  auto_renew: boolean;
  cancelled_at: string | null;
  is_current: boolean;
  created_at: string;
  updated_at: string;
}

/** GET /clinic/subscription — current plan plus live usage counts. */
export interface CurrentSubscription extends Subscription {
  usage: { doctors: number; users: number };
}

export type InvoiceStatus = 'draft' | 'issued' | 'partially_paid' | 'paid' | 'void';
export type PaymentMode = 'cash' | 'upi' | 'card' | 'net_banking' | 'cheque' | 'bank_transfer';
export type PaymentStatus = 'pending' | 'success' | 'failed' | 'refunded';

export interface Payment {
  id: number;
  invoice_id: number;
  amount: number;
  payment_mode: PaymentMode;
  payment_status: PaymentStatus;
  gateway: string | null;
  gateway_ref: string | null;
  paid_at: string | null;
  created_at: string;
  /** Platform only (§B5.3 detail): raw gateway webhook body. */
  gateway_payload?: Record<string, unknown> | null;
  /** Platform list: which invoice / clinic the payment belongs to. */
  invoice?: { id: number; invoice_number: string };
  clinic?: IdName;
}

export type CouponStatus = 'active' | 'scheduled' | 'used_up' | 'expired' | 'inactive';
export type DiscountType = 'percent' | 'flat';

/** §B2a. discount_value is a percentage or rupees, by discount_type. */
export interface Coupon {
  id: number;
  code: string;
  description: string | null;
  discount_type: DiscountType;
  discount_value: number;
  /** Percentage only; null = no maximum. */
  max_discount: number | null;
  valid_from: string;
  /** null = no end date */
  valid_till: string | null;
  /** null = no limit */
  max_uses: number | null;
  max_uses_per_clinic: number | null;
  used_count: number;
  /** Empty = every plan. */
  plans: { id: number; code: string; name: string }[];
  is_active: boolean;
  status: CouponStatus;
  created_at: string;
  updated_at: string;
}

/** §B2a.1 body. */
export interface CouponInput {
  code: string;
  description: string | null;
  discount_type: DiscountType;
  discount_value: number;
  max_discount: number | null;
  valid_from: string;
  valid_till: string | null;
  max_uses: number | null;
  max_uses_per_clinic: number | null;
  plan_ids: number[];
  is_active: boolean;
}

/** POST /platform/coupons/preview: the invoice a plan would get with the code. */
export interface CouponPreview {
  code: string;
  /** "20% off, up to ₹3,000" */
  detail: string;
  plan_price: number;
  discount_amount: number;
  subtotal: number;
  tax_amount: number;
  total_amount: number;
}

/** POST /clinic/invoices/{id}/coupon/preview (§B4.4): an unpaid invoice as it would be with the code. */
export interface InvoiceCouponPreview {
  code: string;
  /** "20% off, up to ₹3,000" */
  detail: string;
  discount_amount: number;
  subtotal: number;
  tax_amount: number;
  total_amount: number;
  /** Less payments made or still being confirmed. */
  to_pay: number;
}

export interface InvoiceLine {
  description: string;
  detail: string | null;
  amount: number;
}

export interface Invoice {
  id: number;
  invoice_number: string;
  clinic: IdName;
  clinic_subscription_id: number | null;
  billing_name: string;
  billing_gstin: string | null;
  subtotal: number;
  tax_amount: number;
  total_amount: number;
  /** GST included, already taken off total_amount. */
  discount_amount: number;
  coupon_code: string | null;
  amount_paid: number;
  balance: number;
  currency: 'INR';
  status: InvoiceStatus;
  issued_at: string | null;
  due_date: string | null;
  paid_at: string | null;
  payments: Payment[];
  /** Detail only. */
  line_items?: InvoiceLine[];
  created_at: string;
  updated_at: string;
}


/** §B2.1 body. */
export interface PlanInput {
  code: string;
  name: string;
  description: string | null;
  price: number;
  validity_months: number;
  max_doctors: number | null;
  max_users: number | null;
  features: Record<string, boolean>;
  is_active: boolean;
}

/** Plan detail adds how many clinics are on it. */
export interface PlanWithCount extends Plan {
  clinics_count: number;
}

/** §B3.1 assign / renew body. */
export interface SubscriptionInput {
  subscription_plan_id: number;
  status: 'active' | 'trial';
  valid_from: string;
  auto_renew: boolean;
  /** Discounts the invoice this raises. */
  coupon_code: string | null;
}

/** §B4.2 manual invoice body. */
export interface InvoiceInput {
  clinic_subscription_id: number;
  subtotal: number;
  tax_amount: number;
  due_date: string;
  status: 'draft' | 'issued';
}

/** §B5.1 manual payment body. */
export interface PaymentInput {
  amount: number;
  payment_mode: PaymentMode;
  gateway_ref: string | null;
  paid_at: string;
}
