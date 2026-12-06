import { Clinic } from '../../models';
import { MockRoute, body, invalid, notFound, nowIso, ok, okPage } from '../kit';
import { db } from '../store';
import { activeUserCount } from './users.mock';
import type { ClinicProfileInput } from '../../../features/clinic/billing/billing.models';
import { billing, currentSubOf, runNightlyJob, toInvoice, toPayment, toSubscription } from '../billing-store';

/** Clinic-facing billing: /clinic/profile, /clinic/subscription(s), /clinic/invoices, /subscription-plans. */

const CLINIC_ID = 3;
const sunrise = () => db.clinics.find((c) => c.id === CLINIC_ID)!;

const PHONE = /^\+[1-9]\d{7,14}$/;
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const BILLING_MOCKS: MockRoute[] = [
  {
    method: 'GET', pattern: /^\/clinic\/profile$/, scope: 'clinic', permission: 'settings.view',
    handle: () => ok(sunrise(), 'clinic profile fetched'),
  },
  {
    method: 'PUT', pattern: /^\/clinic\/profile$/, scope: 'clinic', permission: 'settings.update',
    handle: ({ req }) => {
      const b = body<ClinicProfileInput>(req);
      const errors: Record<string, string[]> = {};
      if (!b.name?.trim()) errors['name'] = ['name is required'];
      if (!b.email?.trim()) errors['email'] = ['email is required'];
      if (!b.phone_number || !PHONE.test(b.phone_number)) errors['phone_number'] = ['phone_number must be in E.164 format, e.g. +919812345678'];
      if (!b.address?.trim()) errors['address'] = ['address is required'];
      if (!b.city?.trim()) errors['city'] = ['city is required'];
      if (!b.state?.trim()) errors['state'] = ['state is required'];
      if (!/^\d{6}$/.test(b.pin_code ?? '')) errors['pin_code'] = ['pin_code must be 6 digits'];
      if (b.gstin && !GSTIN.test(b.gstin)) errors['gstin'] = ['gstin is not a valid GSTIN'];
      if (Object.keys(errors).length) return invalid(errors);
      const c = sunrise();
      const patch: Partial<Clinic> = {
        name: b.name.trim(), timezone: b.timezone || c.timezone, email: b.email.trim(), phone_number: b.phone_number, address: b.address.trim(),
        city: b.city.trim(), state: b.state.trim(), pin_code: b.pin_code, gstin: b.gstin || null, updated_at: nowIso(),
      };
      Object.assign(c, patch);
      return ok(c, 'clinic profile updated');
    },
  },
  {
    method: 'GET', pattern: /^\/clinic\/subscription$/, scope: 'clinic', permission: 'billing.view',
    handle: () => {
      runNightlyJob();
      const cur = currentSubOf(CLINIC_ID);
      if (!cur) return ok(null, 'no current subscription');
      const doctors = db.doctors.filter((d) => d.is_active).length;
      return ok({ ...toSubscription(cur), usage: { doctors, users: activeUserCount() } }, 'subscription fetched');
    },
  },
  {
    method: 'GET', pattern: /^\/clinic\/subscriptions$/, scope: 'clinic', permission: 'billing.view',
    handle: ({ req }) => {
      runNightlyJob();
      const rows = billing.subscriptions.filter((x) => x.clinic_id === CLINIC_ID).sort((a, b) => b.id - a.id).map(toSubscription);
      return okPage(rows, req, 'subscriptions fetched');
    },
  },
  {
    method: 'GET', pattern: /^\/clinic\/invoices$/, scope: 'clinic', permission: 'billing.view',
    handle: ({ req }) => {
      const status = req.params.get('status');
      // Drafts are internal to the platform until issued.
      const rows = billing.invoices
        .filter((i) => i.clinic_id === CLINIC_ID && i.status !== 'draft' && (!status || i.status === status))
        .sort((a, b) => b.id - a.id)
        .map((i) => toInvoice(i));
      return okPage(rows, req, 'invoices fetched');
    },
  },
  {
    method: 'GET', pattern: /^\/clinic\/invoices\/(\d+)$/, scope: 'clinic', permission: 'billing.view',
    handle: ({ params }) => {
      const inv = billing.invoices.find((i) => i.id === Number(params[0]) && i.clinic_id === CLINIC_ID && i.status !== 'draft');
      return inv ? ok(toInvoice(inv, { withLines: true }), 'invoice fetched') : notFound('invoice');
    },
  },
  {
    method: 'GET', pattern: /^\/clinic\/invoices\/(\d+)\/payments$/, scope: 'clinic', permission: 'billing.view',
    handle: ({ params }) => {
      const inv = billing.invoices.find((i) => i.id === Number(params[0]) && i.clinic_id === CLINIC_ID);
      return inv ? ok(billing.payments.filter((p) => p.invoice_id === inv.id).map((p) => toPayment(p)), 'payments fetched') : notFound('invoice');
    },
  },
  {
    method: 'GET', pattern: /^\/subscription-plans$/, scope: 'clinic', permission: 'billing.view',
    handle: () => ok(billing.plans.filter((p) => p.is_active && p.code !== 'trial'), 'plans fetched'),
  },
];
