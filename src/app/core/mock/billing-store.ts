/**
 * Part B mock state (dev only): plans, clinic subscriptions, invoices and payments for every clinic.
 * Read by the platform handlers and by the clinic-facing billing handlers, so a payment recorded by the
 * platform shows up on the clinic's Billing page. Dates are relative to today so "expiring soon" stays true.
 */
import { Clinic, ClinicStatus, InvoiceLine, InvoiceStatus, Payment, PaymentMode, PaymentStatus, Plan, ProvisioningStep, Subscription, SubscriptionStatus } from '../models';
import { addDays, cmpDmy, isoOn, nowIso, todayDmy } from './kit';
import { db, keep } from './store';

// ── rows ──
export interface SubscriptionRow {
  id: number;
  clinic_id: number;
  plan_id: number;
  status: SubscriptionStatus;
  price: number;
  max_doctors: number | null;
  max_users: number | null;
  valid_from: string;
  valid_till: string;
  auto_renew: boolean;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface InvoiceRow {
  id: number;
  clinic_id: number;
  clinic_subscription_id: number | null;
  billing_name: string;
  billing_gstin: string | null;
  subtotal: number;
  tax_amount: number;
  total_amount: number;
  status: InvoiceStatus;
  issued_at: string | null;
  due_date: string | null;
  /** Manual / corrected invoices carry their own line text. */
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface PaymentRow {
  id: number;
  invoice_id: number;
  amount: number;
  payment_mode: PaymentMode;
  payment_status: PaymentStatus;
  gateway: string;
  gateway_ref: string | null;
  paid_at: string | null;
  gateway_payload: Record<string, unknown> | null;
  status_reason: string | null;
  created_at: string;
}

export interface ClinicMeta {
  deleted: boolean;
  status_history: { from: ClinicStatus; to: ClinicStatus; reason: string | null; at: string; by: string }[];
  /** While provisioning: steps done so far, the step that failed (if any) and when the next step runs. */
  provisioning: {
    done: ProvisioningStep[];
    failed_step: ProvisioningStep | null;
    /** Step that will fail on the first run (demo: slug starting with "fail"). */
    fail_at: ProvisioningStep | null;
    started_at: number;
    plan_id: number;
    admin: { name: string; email: string; phone_number: string | null; password: string };
  } | null;
  /** Staff / patient counts for clinics other than Sunrise (whose data is real). */
  stats: { users: number; doctors: number; patients: number };
}

export const PROVISIONING_STEPS: ProvisioningStep[] = ['create_schema', 'seed_roles', 'seed_settings', 'start_subscription', 'create_admin'];

// ── seed ──
const T = todayDmy();
const d = (days: number) => addDays(T, days);
const at = (days: number, hhmm = '10:00') => isoOn(d(days), hhmm);
const money = (n: number) => Math.round(n * 100) / 100;
export const gstSplit = (total: number) => {
  const subtotal = money(total / 1.18);
  return { subtotal, tax_amount: money(total - subtotal) };
};

const plan = (id: number, code: string, name: string, description: string, price: number, validity_months: number, max_doctors: number | null, max_users: number | null, features: Record<string, boolean>, is_active = true): Plan => ({
  id, code, name, description, price, validity_months, max_doctors, max_users, features, is_active, created_at: '2026-01-01T10:00:00', updated_at: '2026-01-01T10:00:00',
});
const F = (online_booking: boolean, sms_reminders: boolean, multi_doctor_queue: boolean, priority_support: boolean) => ({ online_booking, sms_reminders, multi_doctor_queue, priority_support });

const sub = (id: number, clinic_id: number, plan_id: number, from: number, till: number, status: SubscriptionStatus, extra: Partial<SubscriptionRow> = {}): SubscriptionRow => {
  const p = seedPlans.find((x) => x.id === plan_id)!;
  return {
    id, clinic_id, plan_id, status, price: p.price, max_doctors: p.max_doctors, max_users: p.max_users, valid_from: d(from), valid_till: d(till),
    auto_renew: false, cancelled_at: null, created_at: at(from), updated_at: at(from), ...extra,
  };
};

const inv = (id: number, clinic_id: number, subId: number | null, total: number, status: InvoiceStatus, issued: number | null, due: number | null, note: string | null = null): InvoiceRow => {
  const c = db.clinics.find((x) => x.id === clinic_id)!;
  return {
    id, clinic_id, clinic_subscription_id: subId, billing_name: c.name, billing_gstin: c.gstin, ...gstSplit(total), total_amount: total, status,
    issued_at: issued === null ? null : at(issued), due_date: due === null ? null : d(due), note, created_at: at(issued ?? -1), updated_at: at(issued ?? -1),
  };
};

const pay = (id: number, invoice_id: number, amount: number, payment_mode: PaymentMode, payment_status: PaymentStatus, gateway: string, gateway_ref: string, when: number, hhmm: string, status_reason: string | null = null): PaymentRow => ({
  id, invoice_id, amount, payment_mode, payment_status, gateway, gateway_ref, paid_at: payment_status === 'pending' ? null : at(when, hhmm), status_reason,
  gateway_payload: gateway === 'manual' ? null : { event: 'payment.captured', id: gateway_ref, amount: amount * 100, currency: 'INR', method: payment_mode, status: payment_status === 'failed' ? 'failed' : 'captured' },
  created_at: at(when, hhmm),
});

const seedPlans: Plan[] = [
  plan(1, 'starter', 'Starter', 'Single-doctor clinics', 4999, 12, 1, 4, F(false, false, false, false)),
  plan(2, 'pro', 'Pro', 'Up to 5 doctors', 11999, 12, 5, 15, F(true, false, true, false)),
  plan(3, 'enterprise', 'Enterprise', 'Unlimited doctors and users', 29999, 12, null, null, F(true, true, true, true)),
  plan(4, 'trial', 'Trial', 'All features, 30 days', 0, 1, 1, 3, F(true, true, true, false)),
  plan(5, 'legacy_basic', 'Basic (2025)', 'Retired plan', 3499, 12, 1, 3, F(false, false, false, false), false),
];

const seedSubs: SubscriptionRow[] = [
  sub(8, 3, 4, -36, -6, 'expired'),
  sub(9, 3, 2, -5, 359, 'active'),
  sub(11, 4, 3, -113, 252, 'active', { auto_renew: true }),
  sub(12, 5, 4, -16, 14, 'trial'),
  sub(13, 6, 1, -369, -4, 'expired'),
  sub(14, 7, 2, -356, 9, 'active'),
  sub(15, 8, 2, -340, 25, 'active', { auto_renew: true }),
  sub(16, 9, 1, -336, 29, 'active', { auto_renew: true }),
  sub(17, 10, 5, -400, -35, 'cancelled', { cancelled_at: at(-60) }),
];

const seedInvoices: InvoiceRow[] = [
  inv(12, 3, 8, 0, 'paid', -36, -22),
  inv(31, 10, 17, 3499, 'paid', -400, -386),
  inv(33, 3, 9, 11999, 'void', -8, 6, 'Replaced by INV-2026-000041 (wrong GSTIN)'),
  inv(34, 4, 11, 29999, 'paid', -113, -99),
  inv(35, 7, 14, 11999, 'issued', -3, 11),
  inv(36, 8, 15, 11999, 'paid', -340, -326),
  inv(37, 5, 12, 11999, 'draft', null, 14, 'Pro plan upgrade after trial'),
  inv(38, 9, 16, 4999, 'paid', -336, -322),
  inv(39, 6, 13, 4999, 'issued', -18, -4, 'Renewal · Starter plan'),
  inv(41, 3, 9, 11999, 'partially_paid', -5, 9),
];

const seedPayments: PaymentRow[] = [
  pay(66, 31, 3499, 'upi', 'success', 'manual', 'UTR778812', -399, '11:00'),
  pay(70, 34, 29999, 'net_banking', 'success', 'razorpay', 'pay_Nz12ab', -112, '11:04'),
  pay(71, 36, 11999, 'upi', 'refunded', 'razorpay', 'pay_Nv77td', -339, '09:15', 'duplicate payment'),
  pay(72, 36, 11999, 'upi', 'success', 'razorpay', 'pay_Nv77tc', -339, '09:14'),
  pay(73, 38, 4999, 'card', 'success', 'razorpay', 'pay_Nq55rd', -335, '16:40'),
  pay(76, 35, 3000, 'cheque', 'pending', 'manual', 'CHQ 004512', -1, '10:20'),
  pay(77, 41, 5000, 'upi', 'success', 'manual', 'UTR123456789', -3, '12:30'),
  pay(78, 41, 6999, 'card', 'failed', 'razorpay', 'pay_Nx81kq', -1, '18:02'),
];

const stats = (users: number, doctors: number, patients: number) => ({ users, doctors, patients });
const meta = (s: ClinicMeta['stats'], extra: Partial<ClinicMeta> = {}): ClinicMeta => ({ deleted: false, status_history: [], provisioning: null, stats: s, ...extra });

export const billing = keep('billing', {
  plans: seedPlans,
  subscriptions: seedSubs,
  invoices: seedInvoices,
  payments: seedPayments,
  clinics: {
    3: meta(stats(0, 0, 0)),
    4: meta(stats(28, 9, 1840)),
    5: meta(stats(3, 1, 64)),
    6: meta(stats(6, 2, 412), {
      status_history: [{ from: 'active', to: 'suspended', reason: 'Invoice INV-2026-000039 overdue', at: at(-3, '09:30'), by: 'Platform Admin' }],
    }),
    7: meta(stats(11, 4, 903)),
    8: meta(stats(9, 3, 655)),
    9: meta(stats(4, 1, 288)),
    10: meta(stats(5, 2, 340), { status_history: [{ from: 'active', to: 'closed', reason: 'Clinic shut down by owner', at: at(-60, '15:00'), by: 'Platform Admin' }] }),
    11: meta(stats(0, 0, 0), {
      provisioning: {
        done: ['create_schema'], failed_step: 'seed_roles', fail_at: null, started_at: 0, plan_id: 2,
        admin: { name: 'Dr. Om Patil', email: 'om.patil@omsai.test', phone_number: '+919822011112', password: 'OmSai@123' },
      },
    }),
  } as Record<number, ClinicMeta>,
  next: { plan: 6, subscription: 18, invoice: 42, payment: 79, clinic: 12 },
});

// Om Sai Hospital: stuck in provisioning (failed at "Seed default roles") — demo for retry-provisioning.
if (!db.clinics.some((c) => c.id === 11)) {
  db.clinics.push({
    id: 11, name: 'Om Sai Hospital', slug: 'omsai', org_type: 'small_hospital', status: 'provisioning', timezone: 'Asia/Kolkata',
    email: 'admin@omsai.in', phone_number: '+919822011111', address: 'Station Road', city: 'Kolhapur', state: 'Maharashtra', pin_code: '416001',
    gstin: null, current_subscription: null, created_at: at(0, '08:40'), updated_at: at(0, '08:41'),
  });
}

// ── lookups ──
export const planById = (id: number) => billing.plans.find((p) => p.id === id) ?? null;
export const clinicById = (id: number) => db.clinics.find((c) => c.id === id && !clinicMeta(id).deleted) ?? null;
export function clinicMeta(id: number): ClinicMeta {
  return (billing.clinics[id] ??= meta(stats(0, 0, 0)));
}
const ref = (c: Clinic | undefined | null) => ({ id: c?.id ?? 0, name: c?.name ?? '—' });
const planRef = (id: number) => {
  const p = planById(id);
  return { id, code: p?.code ?? '', name: p?.name ?? '—' };
};

/** Nightly job (§B3.2): trial / active rows past valid_till become expired. Run before every read. */
export function runNightlyJob(): void {
  const today = todayDmy();
  for (const s of billing.subscriptions) {
    if ((s.status === 'active' || s.status === 'trial') && cmpDmy(s.valid_till, today) < 0) {
      s.status = 'expired';
      s.updated_at = nowIso();
    }
  }
  db.clinics.forEach((c) => syncCurrent(c.id));
}

/** The clinic's current subscription: live one covering today, else the latest live one, else the latest. */
export function currentSubOf(clinicId: number): SubscriptionRow | null {
  const today = todayDmy();
  const rows = billing.subscriptions.filter((s) => s.clinic_id === clinicId).sort((a, b) => cmpDmy(b.valid_from, a.valid_from));
  const live = rows.filter((s) => s.status === 'active' || s.status === 'trial');
  return live.find((s) => cmpDmy(s.valid_from, today) <= 0 && cmpDmy(s.valid_till, today) >= 0) ?? live[live.length - 1] ?? rows[0] ?? null;
}

/** Refresh clinics.current_subscription from the subscription rows. */
export function syncCurrent(clinicId: number): void {
  const c = db.clinics.find((x) => x.id === clinicId);
  if (!c) return;
  const s = currentSubOf(clinicId);
  c.current_subscription = s ? { id: s.id, plan: planRef(s.plan_id), status: s.status, valid_from: s.valid_from, valid_till: s.valid_till } : null;
}

export function toSubscription(s: SubscriptionRow): Subscription {
  return {
    id: s.id, clinic: ref(db.clinics.find((c) => c.id === s.clinic_id)), plan: planRef(s.plan_id), status: s.status, price: s.price,
    max_doctors: s.max_doctors, max_users: s.max_users, valid_from: s.valid_from, valid_till: s.valid_till, auto_renew: s.auto_renew,
    cancelled_at: s.cancelled_at, is_current: currentSubOf(s.clinic_id)?.id === s.id, created_at: s.created_at, updated_at: s.updated_at,
  };
}

// ── invoices & payments ──
const paymentsOf = (invoiceId: number) => billing.payments.filter((p) => p.invoice_id === invoiceId).sort((a, b) => b.created_at.localeCompare(a.created_at));
export const invoiceNumber = (id: number) => `INV-2026-${String(id).padStart(6, '0')}`;

export function toPayment(p: PaymentRow, withPayload = false): Payment {
  const i = billing.invoices.find((x) => x.id === p.invoice_id);
  const { gateway_payload, status_reason: _r, ...rest } = p;
  return {
    ...rest,
    ...(withPayload ? { gateway_payload } : {}),
    invoice: { id: p.invoice_id, invoice_number: invoiceNumber(p.invoice_id) },
    clinic: ref(db.clinics.find((c) => c.id === i?.clinic_id)),
  };
}

function lineItems(i: InvoiceRow): InvoiceLine[] {
  const s = billing.subscriptions.find((x) => x.id === i.clinic_subscription_id);
  const p = s ? planById(s.plan_id) : null;
  const desc = s && p ? `${p.name} plan · ${s.valid_from} to ${s.valid_till}` : 'Subscription charges';
  const limits = s ? `${s.max_doctors ?? 'Unlimited'} doctors · ${s.max_users ?? 'unlimited'} users · ${p?.validity_months ?? 12} months` : null;
  return [{ description: i.note && !i.note.startsWith('Replaced') ? i.note : desc, detail: i.note?.startsWith('Replaced') ? i.note : limits, amount: i.subtotal }];
}

export function toInvoice(i: InvoiceRow, opts: { withLines?: boolean; withPayload?: boolean } = {}) {
  const pays = paymentsOf(i.id);
  const ok = pays.filter((p) => p.payment_status === 'success');
  const amount_paid = money(ok.reduce((n, p) => n + p.amount, 0));
  const lastPaid = ok.map((p) => p.paid_at ?? p.created_at).sort().pop() ?? null;
  return {
    id: i.id, invoice_number: invoiceNumber(i.id), clinic: ref(db.clinics.find((c) => c.id === i.clinic_id)), clinic_subscription_id: i.clinic_subscription_id,
    billing_name: i.billing_name, billing_gstin: i.billing_gstin, subtotal: i.subtotal, tax_amount: i.tax_amount, total_amount: i.total_amount,
    amount_paid, balance: i.status === 'void' ? 0 : money(i.total_amount - amount_paid), currency: 'INR' as const, status: i.status,
    issued_at: i.issued_at, due_date: i.due_date, paid_at: i.status === 'paid' ? lastPaid : null,
    payments: pays.map((p) => toPayment(p, opts.withPayload)),
    ...(opts.withLines ? { line_items: lineItems(i) } : {}),
    created_at: i.created_at, updated_at: i.updated_at,
  };
}

/** After a payment changes: recompute status (§B5.1) unless draft / void. */
export function recalcInvoice(i: InvoiceRow): void {
  if (i.status === 'draft' || i.status === 'void') return;
  const paid = money(paymentsOf(i.id).filter((p) => p.payment_status === 'success').reduce((n, p) => n + p.amount, 0));
  i.status = paid >= i.total_amount && i.total_amount >= 0 && (paid > 0 || i.total_amount === 0) ? 'paid' : paid > 0 ? 'partially_paid' : 'issued';
  i.updated_at = nowIso();
}

/** §B3.1: snapshot the plan, create the subscription and its invoice. */
export function createSubscription(clinicId: number, planId: number, status: 'active' | 'trial', validFrom: string, autoRenew: boolean): SubscriptionRow {
  const p = planById(planId)!;
  const from = validFrom;
  const till = addDays(addMonths(from, p.validity_months), -1);
  const now = nowIso();
  const s: SubscriptionRow = {
    id: billing.next.subscription++, clinic_id: clinicId, plan_id: p.id, status, price: p.price, max_doctors: p.max_doctors, max_users: p.max_users,
    valid_from: from, valid_till: till, auto_renew: autoRenew, cancelled_at: null, created_at: now, updated_at: now,
  };
  billing.subscriptions.push(s);
  const c = db.clinics.find((x) => x.id === clinicId)!;
  billing.invoices.push({
    id: billing.next.invoice++, clinic_id: clinicId, clinic_subscription_id: s.id, billing_name: c.name, billing_gstin: c.gstin, ...gstSplit(p.price),
    total_amount: p.price, status: p.price === 0 ? 'paid' : 'issued', issued_at: now, due_date: addDays(todayDmy(), 14), note: null, created_at: now, updated_at: now,
  });
  syncCurrent(clinicId);
  return s;
}

/** DD-MM-YYYY + n months (day clamped to month end). */
export function addMonths(dmy: string, months: number): string {
  const [dd, mm, yy] = dmy.split('-').map(Number);
  const target = new Date(yy, mm - 1 + months, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(dd, last));
  const p2 = (n: number) => String(n).padStart(2, '0');
  return `${p2(target.getDate())}-${p2(target.getMonth() + 1)}-${target.getFullYear()}`;
}

/** Do two DD-MM-YYYY ranges overlap? */
export const overlaps = (aFrom: string, aTill: string, bFrom: string, bTill: string) => cmpDmy(aFrom, bTill) <= 0 && cmpDmy(bFrom, aTill) <= 0;

runNightlyJob();
