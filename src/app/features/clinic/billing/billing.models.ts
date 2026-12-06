/** Clinic-facing billing types live in core/models/billing.ts (shared with the platform screens). */
export type { CurrentSubscription, Invoice, InvoiceLine, InvoiceStatus, Payment, PaymentMode, PaymentStatus, Plan, Subscription } from '../../../core/models/billing';

/** §B1.2 body accepted by PUT /clinic/profile. */
export interface ClinicProfileInput {
  name: string;
  timezone: string;
  email: string;
  phone_number: string;
  address: string;
  city: string;
  state: string;
  pin_code: string;
  gstin: string | null;
}
