import { InvoiceInput, PaymentInput, PaymentStatus, Plan, PlanInput, SubscriptionInput } from '../../models';
import { MockRoute, addDays, body, cmpDmy, fail, invalid, notFound, nowIso, ok, okPage, q, todayDmy } from '../kit';
import {
  addMonths, billing, clinicById, createSubscription, overlaps, planById, recalcInvoice, runNightlyJob, syncCurrent, toInvoice, toPayment, toSubscription,
} from '../billing-store';

/** §B2 plans · §B3 subscriptions · §B4 invoices · §B5 payments (SSS only). */

const DMY = /^\d{2}-\d{2}-\d{4}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;
const MODES = ['cash', 'upi', 'card', 'net_banking', 'cheque', 'bank_transfer'];
const money = (n: number) => Math.round(n * 100) / 100;
const isMoney = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && Math.round(n * 100) === n * 100;
const clinicsOn = (planId: number) => new Set(billing.subscriptions.filter((s) => s.plan_id === planId && (s.status === 'active' || s.status === 'trial')).map((s) => s.clinic_id)).size;
const withCount = (p: Plan) => ({ ...p, clinics_count: clinicsOn(p.id) });
const daysLeft = (dmy: string) => Math.round((new Date(dmy.split('-').reverse().join('-')).getTime() - new Date(todayDmy().split('-').reverse().join('-')).getTime()) / 86_400_000);
/** "15-12-2026" from "2026-12-15T…" */
const isoDay = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;

function validatePlan(b: Partial<PlanInput>, selfId: number | null): Record<string, string[]> {
  const e: Record<string, string[]> = {};
  if (selfId === null) {
    if (!b.code) e['code'] = ['code is required'];
    else if (!/^[a-z][a-z0-9_]{1,49}$/.test(b.code)) e['code'] = ['code must be lower snake_case'];
    else if (billing.plans.some((p) => p.code === b.code)) e['code'] = ['code already exists'];
  }
  if (!b.name?.trim()) e['name'] = ['name is required'];
  if (!isMoney(b.price)) e['price'] = ['price must be 0 or more, with at most 2 decimals'];
  if (!Number.isInteger(b.validity_months) || b.validity_months! < 1 || b.validity_months! > 60) e['validity_months'] = ['validity_months must be 1–60'];
  for (const k of ['max_doctors', 'max_users'] as const) {
    const v = b[k];
    if (v !== null && v !== undefined && (!Number.isInteger(v) || v < 1)) e[k] = [`${k} must be a whole number of 1 or more, or empty for unlimited`];
  }
  if (b.max_doctors && b.max_users && b.max_users < b.max_doctors) e['max_users'] = ['max_users must be at least max_doctors'];
  return e;
}

const findPlan = (id: string) => billing.plans.find((p) => p.id === Number(id));
const findSub = (id: string) => billing.subscriptions.find((s) => s.id === Number(id));
const findInvoice = (id: string) => billing.invoices.find((i) => i.id === Number(id));
const findPayment = (id: string) => billing.payments.find((p) => p.id === Number(id));

export const PLATFORM_BILLING_MOCKS: MockRoute[] = [
  // ── §B2 plans ──
  {
    method: 'GET', pattern: /^\/platform\/subscription-plans$/, scope: 'platform', permission: 'platform.plan.view',
    handle: ({ req }) => {
      runNightlyJob();
      const active = q(req, 'is_active');
      return okPage(billing.plans.filter((p) => !active || String(p.is_active) === active).map(withCount), req, 'plans fetched', 50);
    },
  },
  {
    method: 'GET', pattern: /^\/platform\/subscription-plans\/(\d+)$/, scope: 'platform', permission: 'platform.plan.view',
    handle: ({ params }) => {
      const p = findPlan(params[0]);
      return p ? ok(withCount(p), 'plan fetched') : notFound('plan');
    },
  },
  {
    method: 'POST', pattern: /^\/platform\/subscription-plans$/, scope: 'platform', permission: 'platform.plan.create',
    handle: ({ req }) => {
      const b = body<PlanInput>(req);
      const e = validatePlan(b, null);
      if (e['code']?.[0] === 'code already exists') return fail(409, 'CONFLICT', 'code already exists', e);
      if (Object.keys(e).length) return invalid(e);
      const now = nowIso();
      const p: Plan = {
        id: billing.next.plan++, code: b.code, name: b.name.trim(), description: b.description?.trim() || null, price: b.price, validity_months: b.validity_months,
        max_doctors: b.max_doctors ?? null, max_users: b.max_users ?? null, features: b.features ?? {}, is_active: b.is_active ?? true, created_at: now, updated_at: now,
      };
      billing.plans.push(p);
      return ok(withCount(p), 'plan created', 201);
    },
  },
  {
    method: 'PUT', pattern: /^\/platform\/subscription-plans\/(\d+)$/, scope: 'platform', permission: 'platform.plan.update',
    handle: ({ req, params }) => {
      const p = findPlan(params[0]);
      if (!p) return notFound('plan');
      const b = body<PlanInput>(req);
      if (b.code && b.code !== p.code) return invalid({ code: ['code cannot change after create'] });
      const e = validatePlan(b, p.id);
      if (Object.keys(e).length) return invalid(e);
      Object.assign(p, {
        name: b.name.trim(), description: b.description?.trim() || null, price: b.price, validity_months: b.validity_months, max_doctors: b.max_doctors ?? null,
        max_users: b.max_users ?? null, features: b.features ?? {}, is_active: b.is_active ?? p.is_active, updated_at: nowIso(),
      } satisfies Partial<Plan>);
      return ok(withCount(p), 'plan updated · existing subscriptions keep their snapshot');
    },
  },
  {
    method: 'DELETE', pattern: /^\/platform\/subscription-plans\/(\d+)$/, scope: 'platform', permission: 'platform.plan.delete',
    handle: ({ params }) => {
      const p = findPlan(params[0]);
      if (!p) return notFound('plan');
      const n = billing.subscriptions.filter((s) => s.plan_id === p.id).length;
      if (n) return fail(409, 'CONFLICT', `${n} subscription${n === 1 ? ' uses' : 's use'} this plan. Make it inactive instead`);
      billing.plans.splice(billing.plans.indexOf(p), 1);
      return ok(null, 'plan deleted');
    },
  },

  // ── §B3 subscriptions ──
  {
    method: 'GET', pattern: /^\/platform\/subscriptions$/, scope: 'platform', permission: 'platform.subscription.manage',
    handle: ({ req }) => {
      runNightlyJob();
      const clinicId = Number(q(req, 'clinic_id')) || null;
      const status = q(req, 'status');
      const planId = Number(q(req, 'plan_id')) || null;
      const expiring = q(req, 'expiring_in_days');
      const rows = billing.subscriptions
        .filter((s) => clinicById(s.clinic_id))
        .filter((s) => (!clinicId || s.clinic_id === clinicId) && (!status || s.status === status) && (!planId || s.plan_id === planId))
        .filter((s) => !expiring || ((s.status === 'active' || s.status === 'trial') && daysLeft(s.valid_till) >= 0 && daysLeft(s.valid_till) <= Number(expiring)))
        .sort((a, b) => (expiring ? cmpDmy(a.valid_till, b.valid_till) : b.id - a.id))
        .map(toSubscription);
      return okPage(rows, req, 'subscriptions fetched');
    },
  },
  {
    method: 'GET', pattern: /^\/platform\/subscriptions\/(\d+)$/, scope: 'platform', permission: 'platform.subscription.manage',
    handle: ({ params }) => {
      const s = findSub(params[0]);
      if (!s) return notFound('subscription');
      return ok({ ...toSubscription(s), invoices: billing.invoices.filter((i) => i.clinic_subscription_id === s.id).map((i) => toInvoice(i)) }, 'subscription fetched');
    },
  },
  {
    method: 'GET', pattern: /^\/platform\/clinics\/(\d+)\/subscriptions$/, scope: 'platform', permission: 'platform.subscription.manage',
    handle: ({ req, params }) => {
      runNightlyJob();
      if (!clinicById(Number(params[0]))) return notFound('clinic');
      const rows = billing.subscriptions.filter((s) => s.clinic_id === Number(params[0])).sort((a, b) => cmpDmy(b.valid_from, a.valid_from)).map(toSubscription);
      return okPage(rows, req, 'subscriptions fetched');
    },
  },
  {
    method: 'POST', pattern: /^\/platform\/clinics\/(\d+)\/subscriptions$/, scope: 'platform', permission: 'platform.subscription.manage',
    handle: ({ req, params }) => {
      runNightlyJob();
      const c = clinicById(Number(params[0]));
      if (!c) return notFound('clinic');
      if (c.status === 'closed' || c.status === 'provisioning') return fail(409, 'CONFLICT', `cannot assign a plan to a ${c.status} clinic`);
      const b = body<SubscriptionInput>(req);
      const e: Record<string, string[]> = {};
      const plan = planById(b.subscription_plan_id);
      if (!plan) e['subscription_plan_id'] = ['plan is required'];
      else if (!plan.is_active) e['subscription_plan_id'] = ['plan is inactive'];
      if (!['active', 'trial'].includes(b.status)) e['status'] = ['status must be active or trial'];
      if (!b.valid_from || !DMY.test(b.valid_from)) e['valid_from'] = ['valid_from must be in DD-MM-YYYY format'];
      if (Object.keys(e).length) return invalid(e);
      const till = addDays(addMonths(b.valid_from, plan!.validity_months), -1);
      const clash = billing.subscriptions.find(
        (s) => s.clinic_id === c.id && (s.status === 'active' || s.status === 'trial') && overlaps(b.valid_from, till, s.valid_from, s.valid_till),
      );
      if (clash) {
        return fail(409, 'CONFLICT', `overlaps the current ${clash.status} subscription (ends ${clash.valid_till}). Start on ${addDays(clash.valid_till, 1)} or later`, {
          valid_from: [`start on ${addDays(clash.valid_till, 1)} or later`],
        });
      }
      const s = createSubscription(c.id, plan!.id, b.status, b.valid_from, !!b.auto_renew);
      return ok(toSubscription(s), 'subscription created · invoice raised', 201);
    },
  },
  {
    method: 'PATCH', pattern: /^\/platform\/subscriptions\/(\d+)$/, scope: 'platform', permission: 'platform.subscription.manage',
    handle: ({ req, params }) => {
      const s = findSub(params[0]);
      if (!s) return notFound('subscription');
      const b = body<{ auto_renew?: boolean; valid_till?: string }>(req);
      if (b.valid_till !== undefined) {
        if (s.status !== 'active' && s.status !== 'trial') return invalid({ valid_till: ['only active or trial subscriptions can be extended'] });
        if (!DMY.test(b.valid_till)) return invalid({ valid_till: ['valid_till must be in DD-MM-YYYY format'] });
        if (cmpDmy(b.valid_till, s.valid_till) <= 0) return invalid({ valid_till: [`must be after the current end date ${s.valid_till}`] });
        const clash = billing.subscriptions.find(
          (x) => x.id !== s.id && x.clinic_id === s.clinic_id && (x.status === 'active' || x.status === 'trial') && overlaps(s.valid_from, b.valid_till!, x.valid_from, x.valid_till),
        );
        if (clash) return fail(409, 'CONFLICT', `would overlap subscription #${clash.id} starting ${clash.valid_from}`);
        s.valid_till = b.valid_till;
      }
      if (typeof b.auto_renew === 'boolean') s.auto_renew = b.auto_renew;
      s.updated_at = nowIso();
      syncCurrent(s.clinic_id);
      return ok(toSubscription(s), b.valid_till ? 'subscription extended' : 'subscription updated');
    },
  },
  {
    method: 'POST', pattern: /^\/platform\/subscriptions\/(\d+)\/cancel$/, scope: 'platform', permission: 'platform.subscription.manage',
    handle: ({ params }) => {
      const s = findSub(params[0]);
      if (!s) return notFound('subscription');
      if (s.status !== 'active' && s.status !== 'trial') return fail(409, 'CONFLICT', `a ${s.status} subscription cannot be cancelled`);
      Object.assign(s, { status: 'cancelled', cancelled_at: nowIso(), auto_renew: false, updated_at: nowIso() });
      syncCurrent(s.clinic_id);
      return ok(toSubscription(s), 'subscription cancelled');
    },
  },

  // ── §B4 invoices ──
  {
    method: 'GET', pattern: /^\/platform\/invoices$/, scope: 'platform', permission: 'platform.invoice.view',
    handle: ({ req }) => {
      const clinicId = Number(q(req, 'clinic_id')) || null;
      const status = q(req, 'status');
      const from = q(req, 'from');
      const to = q(req, 'to');
      const overdue = q(req, 'overdue') === 'true';
      const rows = billing.invoices
        .filter((i) => clinicById(i.clinic_id))
        .filter((i) => (!clinicId || i.clinic_id === clinicId) && (!status || i.status === status))
        .filter((i) => !from || (i.issued_at && cmpDmy(isoDay(i.issued_at), from) >= 0))
        .filter((i) => !to || (i.issued_at && cmpDmy(isoDay(i.issued_at), to) <= 0))
        .filter((i) => !overdue || ((i.status === 'issued' || i.status === 'partially_paid') && !!i.due_date && cmpDmy(i.due_date, todayDmy()) < 0))
        .sort((a, b) => b.id - a.id)
        .map((i) => toInvoice(i));
      return okPage(rows, req, 'invoices fetched');
    },
  },
  {
    method: 'GET', pattern: /^\/platform\/invoices\/(\d+)$/, scope: 'platform', permission: 'platform.invoice.view',
    handle: ({ params }) => {
      const i = findInvoice(params[0]);
      return i ? ok(toInvoice(i, { withLines: true, withPayload: true }), 'invoice fetched') : notFound('invoice');
    },
  },
  {
    method: 'POST', pattern: /^\/platform\/invoices$/, scope: 'platform', permission: 'platform.invoice.manage',
    handle: ({ req }) => {
      const b = body<InvoiceInput & { note?: string }>(req);
      const s = billing.subscriptions.find((x) => x.id === b.clinic_subscription_id);
      const e: Record<string, string[]> = {};
      if (!s) e['clinic_subscription_id'] = ['subscription is required'];
      if (!isMoney(b.subtotal)) e['subtotal'] = ['subtotal must be 0 or more, with at most 2 decimals'];
      if (!isMoney(b.tax_amount)) e['tax_amount'] = ['tax_amount must be 0 or more, with at most 2 decimals'];
      if (!b.due_date || !DMY.test(b.due_date)) e['due_date'] = ['due_date must be in DD-MM-YYYY format'];
      if (!['draft', 'issued'].includes(b.status)) e['status'] = ['status must be draft or issued'];
      if (Object.keys(e).length) return invalid(e);
      const c = clinicById(s!.clinic_id)!;
      const now = nowIso();
      const row = {
        id: billing.next.invoice++, clinic_id: c.id, clinic_subscription_id: s!.id, billing_name: c.name, billing_gstin: c.gstin, subtotal: b.subtotal,
        tax_amount: b.tax_amount, total_amount: money(b.subtotal + b.tax_amount), status: b.status, issued_at: b.status === 'issued' ? now : null,
        due_date: b.due_date, note: b.note?.trim() || null, created_at: now, updated_at: now,
      };
      billing.invoices.push(row);
      return ok(toInvoice(row, { withLines: true }), 'invoice created', 201);
    },
  },
  {
    method: 'PUT', pattern: /^\/platform\/invoices\/(\d+)$/, scope: 'platform', permission: 'platform.invoice.manage',
    handle: ({ req, params }) => {
      const i = findInvoice(params[0]);
      if (!i) return notFound('invoice');
      if (i.status !== 'draft') return fail(409, 'CONFLICT', 'only draft invoices can be edited');
      const b = body<InvoiceInput & { note?: string }>(req);
      const e: Record<string, string[]> = {};
      if (!isMoney(b.subtotal)) e['subtotal'] = ['subtotal must be 0 or more, with at most 2 decimals'];
      if (!isMoney(b.tax_amount)) e['tax_amount'] = ['tax_amount must be 0 or more, with at most 2 decimals'];
      if (!b.due_date || !DMY.test(b.due_date)) e['due_date'] = ['due_date must be in DD-MM-YYYY format'];
      if (Object.keys(e).length) return invalid(e);
      Object.assign(i, { subtotal: b.subtotal, tax_amount: b.tax_amount, total_amount: money(b.subtotal + b.tax_amount), due_date: b.due_date, note: b.note?.trim() || i.note, updated_at: nowIso() });
      return ok(toInvoice(i, { withLines: true }), 'invoice updated');
    },
  },
  {
    method: 'POST', pattern: /^\/platform\/invoices\/(\d+)\/issue$/, scope: 'platform', permission: 'platform.invoice.manage',
    handle: ({ params }) => {
      const i = findInvoice(params[0]);
      if (!i) return notFound('invoice');
      if (i.status !== 'draft') return fail(409, 'CONFLICT', 'only draft invoices can be issued');
      Object.assign(i, { status: 'issued', issued_at: nowIso(), updated_at: nowIso() });
      recalcInvoice(i);
      return ok(toInvoice(i, { withLines: true, withPayload: true }), 'invoice issued');
    },
  },
  {
    method: 'POST', pattern: /^\/platform\/invoices\/(\d+)\/void$/, scope: 'platform', permission: 'platform.invoice.manage',
    handle: ({ params }) => {
      const i = findInvoice(params[0]);
      if (!i) return notFound('invoice');
      if (i.status === 'void') return fail(409, 'CONFLICT', 'invoice is already void');
      if (billing.payments.some((p) => p.invoice_id === i.id && p.payment_status === 'success')) {
        return fail(409, 'CONFLICT', 'invoice has a successful payment. Refund it first');
      }
      Object.assign(i, { status: 'void', updated_at: nowIso() });
      return ok(toInvoice(i, { withLines: true, withPayload: true }), 'invoice voided');
    },
  },

  // ── §B5 payments ──
  {
    method: 'GET', pattern: /^\/platform\/payments$/, scope: 'platform', permission: 'platform.invoice.view',
    handle: ({ req }) => {
      const invoiceId = Number(q(req, 'invoice_id')) || null;
      const clinicId = Number(q(req, 'clinic_id')) || null;
      const status = q(req, 'payment_status');
      const mode = q(req, 'payment_mode');
      const from = q(req, 'from');
      const to = q(req, 'to');
      const rows = billing.payments
        .map((p) => ({ p, i: billing.invoices.find((x) => x.id === p.invoice_id)! }))
        .filter(({ i }) => i && clinicById(i.clinic_id))
        .filter(({ p, i }) => (!invoiceId || p.invoice_id === invoiceId) && (!clinicId || i.clinic_id === clinicId))
        .filter(({ p }) => (!status || p.payment_status === status) && (!mode || p.payment_mode === mode))
        .filter(({ p }) => !from || cmpDmy(isoDay(p.paid_at ?? p.created_at), from) >= 0)
        .filter(({ p }) => !to || cmpDmy(isoDay(p.paid_at ?? p.created_at), to) <= 0)
        .sort((a, b) => (b.p.paid_at ?? b.p.created_at).localeCompare(a.p.paid_at ?? a.p.created_at))
        .map(({ p }) => toPayment(p));
      return okPage(rows, req, 'payments fetched');
    },
  },
  {
    method: 'GET', pattern: /^\/platform\/payments\/(\d+)$/, scope: 'platform', permission: 'platform.invoice.view',
    handle: ({ params }) => {
      const p = findPayment(params[0]);
      return p ? ok({ ...toPayment(p, true), status_reason: p.status_reason }, 'payment fetched') : notFound('payment');
    },
  },
  {
    method: 'POST', pattern: /^\/platform\/invoices\/(\d+)\/payments$/, scope: 'platform', permission: 'platform.invoice.manage',
    handle: ({ req, params }) => {
      const i = findInvoice(params[0]);
      if (!i) return notFound('invoice');
      if (i.status === 'draft' || i.status === 'void') return fail(409, 'CONFLICT', `cannot record a payment on a ${i.status} invoice`);
      const b = body<PaymentInput>(req);
      const balance = toInvoice(i).balance;
      const e: Record<string, string[]> = {};
      if (!isMoney(b.amount) || b.amount <= 0) e['amount'] = ['amount must be more than 0, with at most 2 decimals'];
      else if (b.amount > balance) e['amount'] = [`amount cannot exceed the balance ₹${balance.toFixed(2)}`];
      if (!MODES.includes(b.payment_mode)) e['payment_mode'] = ['payment_mode is required'];
      if (!b.paid_at || !ISO.test(b.paid_at)) e['paid_at'] = ['paid_at must be a timestamp YYYY-MM-DDTHH:mm:ss'];
      else if (b.paid_at.slice(0, 16) > nowIso().slice(0, 16)) e['paid_at'] = ['paid_at cannot be in the future'];
      if (b.gateway_ref && billing.payments.some((p) => p.gateway === 'manual' && p.gateway_ref === b.gateway_ref!.trim())) e['gateway_ref'] = ['this reference is already recorded'];
      if (Object.keys(e).length) return invalid(e);
      const row = {
        id: billing.next.payment++, invoice_id: i.id, amount: b.amount, payment_mode: b.payment_mode, payment_status: 'success' as PaymentStatus, gateway: 'manual',
        gateway_ref: b.gateway_ref?.trim() || null, paid_at: b.paid_at.length === 16 ? `${b.paid_at}:00` : b.paid_at, gateway_payload: null, status_reason: null, created_at: nowIso(),
      };
      billing.payments.push(row);
      recalcInvoice(i);
      return ok(toPayment(row), 'payment recorded', 201);
    },
  },
  {
    method: 'PATCH', pattern: /^\/platform\/payments\/(\d+)\/status$/, scope: 'platform', permission: 'platform.invoice.manage',
    handle: ({ req, params }) => {
      const p = findPayment(params[0]);
      if (!p) return notFound('payment');
      const { payment_status, reason } = body<{ payment_status: PaymentStatus; reason?: string }>(req);
      const allowed = (p.payment_status === 'pending' && (payment_status === 'success' || payment_status === 'failed')) || (p.payment_status === 'success' && payment_status === 'refunded');
      if (!allowed) return invalid({ payment_status: [`cannot change ${p.payment_status} → ${payment_status}`] });
      if (payment_status !== 'success' && !reason?.trim()) return invalid({ reason: ['reason is required'] });
      Object.assign(p, { payment_status, status_reason: reason?.trim() || null, paid_at: payment_status === 'success' ? (p.paid_at ?? nowIso()) : p.paid_at });
      const i = billing.invoices.find((x) => x.id === p.invoice_id);
      if (i) recalcInvoice(i);
      return ok({ ...toPayment(p, true), status_reason: p.status_reason }, `payment marked ${payment_status}`);
    },
  },
];

