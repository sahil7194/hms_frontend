import { Clinic, ClinicCreateInput, ClinicDetail, ClinicStatus, ClinicUpdateInput } from '../../models';
import { MockRoute, body, fail, invalid, notFound, nowIso, ok, okPage, q, todayDmy } from '../kit';
import { PROVISIONING_STEPS, clinicById, clinicMeta, createSubscription, currentSubOf, planById, runNightlyJob } from '../billing-store';
import { addClinicAdmin, findByLogin, revokeAll, usersOfClinic } from '../identity';
import { db } from '../store';

/** §B1 Clinics (SSS only). Provisioning is simulated: one step every ~0.8 s, checked on each read. */

const STEP_MS = 800;
const E164 = /^\+[1-9]\d{7,14}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const SLUG = /^[a-z][a-z0-9-]{2,39}$/;
const TIMEZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'America/New_York'];

const liveClinics = () => db.clinics.filter((c) => !clinicMeta(c.id).deleted);
const by = (name: string | undefined) => name ?? 'Platform';

/** Move provisioning clinics forward; finish setup when every step is done. */
function advanceProvisioning(): void {
  for (const c of liveClinics().filter((x) => x.status === 'provisioning')) {
    const m = clinicMeta(c.id);
    const p = m.provisioning;
    if (!p || p.failed_step) continue;
    const due = Math.min(PROVISIONING_STEPS.length, Math.floor((Date.now() - p.started_at) / STEP_MS) + 1);
    for (const step of PROVISIONING_STEPS.slice(0, due)) {
      if (p.done.includes(step)) continue;
      if (p.fail_at === step) {
        p.failed_step = step;
        break;
      }
      p.done.push(step);
    }
    if (p.done.length === PROVISIONING_STEPS.length) {
      const plan = planById(p.plan_id)!;
      createSubscription(c.id, plan.id, plan.code === 'trial' ? 'trial' : 'active', todayDmy(), false);
      addClinicAdmin(c.id, p.admin);
      m.provisioning = null;
      m.status_history.push({ from: 'provisioning', to: 'active', reason: 'Setup finished', at: nowIso(), by: 'System' });
      Object.assign(c, { status: 'active', updated_at: nowIso() } satisfies Partial<Clinic>);
    }
  }
}

function refresh(): void {
  advanceProvisioning();
  runNightlyJob();
}

function toDetail(c: Clinic): ClinicDetail {
  const m = clinicMeta(c.id);
  const staff = usersOfClinic(c.id);
  const sunrise = c.id === 3;
  const sub = currentSubOf(c.id);
  const admin = staff.find((u) => u.roles.some((r) => r.code === 'clinic_admin'));
  return {
    ...c,
    stats: {
      users: sunrise ? staff.filter((u) => u.is_active).length : Math.max(m.stats.users, staff.length),
      doctors: sunrise ? db.doctors.filter((d) => d.is_active).length : m.stats.doctors,
      patients: sunrise ? db.patients.length : m.stats.patients,
    },
    limits: sub ? { max_users: sub.max_users, max_doctors: sub.max_doctors } : null,
    admin: admin ? { id: admin.id, name: admin.name, email: admin.email } : null,
    provisioning: m.provisioning ? { done: [...m.provisioning.done], failed_step: m.provisioning.failed_step } : null,
    status_history: [...m.status_history].reverse(),
  };
}

function validateClinic(b: Partial<ClinicCreateInput>, creating: boolean, selfId: number | null): Record<string, string[]> {
  const e: Record<string, string[]> = {};
  const req = (k: keyof ClinicCreateInput, label = String(k)) => {
    if (!String(b[k] ?? '').trim()) e[k] = [`${label} is required`];
  };
  req('name');
  if (b.name && b.name.length > 150) e['name'] = ['name must be at most 150 characters'];
  if (!b.org_type || !['clinic', 'small_hospital'].includes(b.org_type)) e['org_type'] = ['org_type must be clinic or small_hospital'];
  if (!b.timezone || !TIMEZONES.includes(b.timezone)) e['timezone'] = ['timezone is not supported'];
  if (!b.email?.trim()) e['email'] = ['email is required'];
  else if (!EMAIL.test(b.email.trim())) e['email'] = ['email must be a valid email address'];
  if (!b.phone_number || !E164.test(b.phone_number)) e['phone_number'] = ['phone_number must be in E.164 format, e.g. +919812345678'];
  req('address');
  req('city');
  req('state');
  if (!/^\d{6}$/.test(b.pin_code ?? '')) e['pin_code'] = ['pin_code must be 6 digits'];
  if (b.gstin && !GSTIN.test(b.gstin)) e['gstin'] = ['gstin is not a valid GSTIN'];
  if (creating) {
    if (!b.slug) e['slug'] = ['slug is required'];
    else if (!SLUG.test(b.slug)) e['slug'] = ['slug must be 3–40 lower-case letters, digits or hyphens, starting with a letter'];
    else if (db.clinics.some((c) => c.slug === b.slug)) e['slug'] = ['slug already exists'];
    const plan = b.subscription_plan_id ? planById(b.subscription_plan_id) : null;
    if (!plan || !plan.is_active) e['subscription_plan_id'] = ['choose an active plan'];
    const a = b.admin_user;
    if (!a?.name?.trim()) e['admin_user.name'] = ['admin name is required'];
    if (!a?.email?.trim()) e['admin_user.email'] = ['admin email is required'];
    else if (!EMAIL.test(a.email.trim())) e['admin_user.email'] = ['admin email must be a valid email address'];
    else if (findByLogin(a.email)) e['admin_user.email'] = ['email already exists'];
    if (a?.phone_number && !E164.test(a.phone_number)) e['admin_user.phone_number'] = ['phone_number must be in E.164 format'];
    if (!a?.password || a.password.length < 8) e['admin_user.password'] = ['password must be at least 8 characters'];
  }
  if (b.name && liveClinics().some((c) => c.id !== selfId && c.name.toLowerCase() === b.name!.trim().toLowerCase())) e['name'] = ['a clinic with this name already exists'];
  return e;
}

const findClinic = (id: string) => liveClinics().find((c) => c.id === Number(id));

export const PLATFORM_MOCKS: MockRoute[] = [
  {
    method: 'GET', pattern: /^\/platform\/clinics$/, scope: 'platform', permission: 'platform.clinic.view',
    handle: ({ req }) => {
      refresh();
      const search = q(req, 'search').toLowerCase();
      const status = q(req, 'status');
      const orgType = q(req, 'org_type');
      const rows = liveClinics()
        .filter(
          (c) =>
            (!search || [c.name, c.slug, c.city, c.email].some((v) => v.toLowerCase().includes(search))) &&
            (!status || c.status === status) &&
            (!orgType || c.org_type === orgType),
        )
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
      return okPage(rows, req, 'clinics fetched');
    },
  },
  {
    method: 'GET', pattern: /^\/platform\/clinics\/(\d+)$/, scope: 'platform', permission: 'platform.clinic.view',
    handle: ({ params }) => {
      refresh();
      const c = findClinic(params[0]);
      return c ? ok(toDetail(c), 'clinic fetched') : notFound('clinic');
    },
  },
  {
    method: 'POST', pattern: /^\/platform\/clinics$/, scope: 'platform', permission: 'platform.clinic.create',
    handle: ({ req, user }) => {
      const b = body<ClinicCreateInput>(req);
      const e = validateClinic(b, true, null);
      if (e['slug']?.[0] === 'slug already exists') return fail(409, 'CONFLICT', 'slug already exists', e);
      if (Object.keys(e).length) return invalid(e);
      const now = nowIso();
      const id = Math.max(...db.clinics.map((c) => c.id)) + 1;
      const c: Clinic = {
        id, name: b.name.trim(), slug: b.slug, org_type: b.org_type, status: 'provisioning', timezone: b.timezone, email: b.email.trim(),
        phone_number: b.phone_number, address: b.address.trim(), city: b.city.trim(), state: b.state.trim(), pin_code: b.pin_code,
        gstin: b.gstin || null, current_subscription: null, created_at: now, updated_at: now,
      };
      db.clinics.push(c);
      const m = clinicMeta(id);
      m.provisioning = {
        done: [], failed_step: null, fail_at: b.slug.startsWith('fail') ? 'seed_roles' : null, started_at: Date.now(), plan_id: b.subscription_plan_id,
        admin: { name: b.admin_user.name.trim(), email: b.admin_user.email.trim().toLowerCase(), phone_number: b.admin_user.phone_number || null, password: b.admin_user.password },
      };
      m.status_history.push({ from: 'provisioning', to: 'provisioning', reason: 'Onboarded', at: now, by: by(user?.name) });
      return ok(toDetail(c), 'clinic created', 201);
    },
  },
  {
    method: 'PUT', pattern: /^\/platform\/clinics\/(\d+)$/, scope: 'platform', permission: 'platform.clinic.update',
    handle: ({ req, params }) => {
      const c = findClinic(params[0]);
      if (!c) return notFound('clinic');
      const b = body<ClinicUpdateInput>(req);
      const e = validateClinic(b, false, c.id);
      if (Object.keys(e).length) return invalid(e);
      Object.assign(c, {
        name: b.name.trim(), org_type: b.org_type, timezone: b.timezone, email: b.email.trim(), phone_number: b.phone_number, address: b.address.trim(),
        city: b.city.trim(), state: b.state.trim(), pin_code: b.pin_code, gstin: b.gstin || null, updated_at: nowIso(),
      } satisfies Partial<Clinic>);
      return ok(toDetail(c), 'clinic updated');
    },
  },
  {
    method: 'PATCH', pattern: /^\/platform\/clinics\/(\d+)\/status$/, scope: 'platform', permission: 'platform.clinic.update',
    handle: ({ req, params, user }) => {
      const c = findClinic(params[0]);
      if (!c) return notFound('clinic');
      const { status, reason } = body<{ status: ClinicStatus; reason?: string }>(req);
      if (status === c.status) return invalid({ status: [`clinic is already ${status}`] });
      const allowed = (status === 'closed' && c.status !== 'provisioning') || (c.status === 'active' && status === 'suspended') || (c.status === 'suspended' && status === 'active');
      if (!allowed) return invalid({ status: [`cannot change ${c.status} → ${status}`] });
      if (status !== 'active' && !reason?.trim()) return invalid({ reason: ['reason is required'] });
      clinicMeta(c.id).status_history.push({ from: c.status, to: status, reason: reason?.trim() || null, at: nowIso(), by: by(user?.name) });
      Object.assign(c, { status, updated_at: nowIso() } satisfies Partial<Clinic>);
      // Suspended / closed clinics: staff are refused on their next request (403 CLINIC_SUSPENDED); closing also ends sessions.
      if (status === 'closed') usersOfClinic(c.id).forEach((u) => revokeAll(u.id));
      return ok(toDetail(c), `clinic ${status === 'active' ? 'reactivated' : status}`);
    },
  },
  {
    method: 'POST', pattern: /^\/platform\/clinics\/(\d+)\/retry-provisioning$/, scope: 'platform', permission: 'platform.clinic.create',
    handle: ({ params }) => {
      refresh();
      const c = findClinic(params[0]);
      if (!c) return notFound('clinic');
      const p = clinicMeta(c.id).provisioning;
      if (c.status !== 'provisioning' || !p) return fail(409, 'CONFLICT', 'only clinics stuck in provisioning can be retried');
      if (!p.failed_step) return fail(409, 'CONFLICT', 'setup is still running');
      Object.assign(p, { failed_step: null, fail_at: null, started_at: Date.now() - p.done.length * STEP_MS });
      return ok(toDetail(c), 'provisioning restarted');
    },
  },
  {
    method: 'DELETE', pattern: /^\/platform\/clinics\/(\d+)$/, scope: 'platform', permission: 'platform.clinic.delete',
    handle: ({ params }) => {
      const c = findClinic(params[0]);
      if (!c) return notFound('clinic');
      if (c.status !== 'closed') return fail(409, 'CONFLICT', 'close the clinic before deleting it');
      clinicMeta(c.id).deleted = true;
      return ok(null, 'clinic deleted');
    },
  },
  {
    method: 'GET', pattern: /^\/platform\/clinics\/(\d+)\/users$/, scope: 'platform', permission: 'platform.user.view',
    handle: ({ req, params }) => {
      const c = clinicById(Number(params[0]));
      if (!c) return notFound('clinic');
      const rows = usersOfClinic(c.id).map(({ clinic_id: _c, permissions: _p, doctor_id: _d, ...u }) => ({ ...u, clinic: { id: c.id, name: c.name } }));
      return okPage(rows, req, 'users fetched', 50);
    },
  },
];

/** Used by platform-access.mock.ts to label clinic users. */
export const clinicName = (id: number | null) => (id === null ? null : (db.clinics.find((c) => c.id === id)?.name ?? null));
