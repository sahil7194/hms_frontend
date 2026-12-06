/**
 * Seed constants for the mock API. Dev/test values only — never real credentials.
 *
 * Every demo login has its own email and password (DEMO_ACCOUNTS). The user records themselves live in
 * ./identity.ts (platform users) and ./handlers/users.mock.ts (clinic users); this file only holds the
 * seed passwords, keyed by email. Passwords changed or reset in the app are stored in ./identity.ts.
 */
import { Clinic } from '../models';

export const CLINIC_PERMISSIONS = [
  'user.view', 'user.create', 'user.update', 'user.delete',
  'role.view', 'role.create', 'role.update', 'role.delete',
  'settings.view', 'settings.update', 'billing.view',
  'doctor.view', 'doctor.create', 'doctor.update', 'doctor.delete', 'doctor.schedule', 'doctor.leave',
  'patient.view', 'patient.create', 'patient.update', 'patient.delete',
  'appointment.view', 'appointment.create', 'appointment.update', 'appointment.cancel',
  'queue.view', 'queue.manage', 'queue.call_next',
  'consultation.view', 'consultation.create', 'consultation.update', 'consultation.cancel',
  'vitals.record', 'medicine.view', 'medicine.create', 'medicine.update',
];

export const PLATFORM_PERMISSIONS = [
  'platform.clinic.view', 'platform.clinic.create', 'platform.clinic.update', 'platform.clinic.delete',
  'platform.plan.view', 'platform.plan.create', 'platform.plan.update', 'platform.plan.delete',
  'platform.role.view', 'platform.role.create', 'platform.role.update', 'platform.role.delete',
  'platform.subscription.manage', 'platform.invoice.view', 'platform.invoice.manage',
  'platform.user.view', 'platform.user.create', 'platform.user.update', 'platform.user.delete',
];

export interface DemoAccount {
  group: 'Platform (SSS)' | 'Sunrise Clinic' | 'Other clinic';
  /** Who this login is, e.g. "Receptionist". */
  label: string;
  login: string;
  password: string;
  /** Shown under the label: what the login demonstrates. */
  note: string;
}

/** One login per role, each with its own password. Shown on the login screen in mock mode only. */
export const DEMO_ACCOUNTS: DemoAccount[] = [
  { group: 'Platform (SSS)', label: 'Platform admin', login: 'admin@platform.test', password: 'Platform@123', note: 'All platform permissions' },
  { group: 'Platform (SSS)', label: 'Platform support', login: 'support@platform.test', password: 'Support@123', note: 'View-only: clinics, plans, invoices, users' },
  { group: 'Platform (SSS)', label: 'Platform accounts', login: 'finance@platform.test', password: 'Finance@123', note: 'Plans, subscriptions, invoices, payments' },
  { group: 'Sunrise Clinic', label: 'Clinic admin + doctor', login: 'anil.mehta@sunrise.test', password: 'Clinic@123', note: 'Dr. Anil Mehta · full clinic access' },
  { group: 'Sunrise Clinic', label: 'Doctor', login: 'priya.shah@sunrise.test', password: 'Doctor@123', note: 'Dr. Priya Shah · own queue & consultations' },
  { group: 'Sunrise Clinic', label: 'Receptionist', login: 'reception@sunrise.test', password: 'Reception@123', note: 'Patients, appointments, queue' },
  { group: 'Sunrise Clinic', label: 'Nurse', login: 'nurse1@sunrise.test', password: 'Nurse@123', note: 'Vitals + queue' },
  { group: 'Sunrise Clinic', label: 'Accounts', login: 'accounts@sunrise.test', password: 'Accounts@123', note: 'Billing and clinic profile' },
  { group: 'Sunrise Clinic', label: 'Inactive user', login: 'frontdesk@sunrise.test', password: 'Frontdesk@123', note: 'Shows 403 USER_INACTIVE' },
  { group: 'Other clinic', label: 'Suspended clinic', login: 'kavya.rao@shanti.test', password: 'Shanti@123', note: 'Shows 403 CLINIC_SUSPENDED' },
];

/** Seed password per email (lower case). */
export const SEED_PASSWORDS: Record<string, string> = Object.fromEntries(DEMO_ACCOUNTS.map((a) => [a.login, a.password]));

const sub = (id: number, planId: number, code: string, name: string, from: string, till: string, status: 'active' | 'expired' = 'active') =>
  ({ id, plan: { id: planId, code, name }, status, valid_from: from, valid_till: till });

const clinic = (c: Partial<Clinic> & Pick<Clinic, 'id' | 'name' | 'slug' | 'city' | 'state'>): Clinic => ({
  org_type: 'clinic',
  status: 'active',
  timezone: 'Asia/Kolkata',
  email: `contact@${c.slug}.in`,
  phone_number: '+9198' + String(10000000 + c.id * 1234567).slice(0, 8),
  address: '—',
  pin_code: '400001',
  gstin: null,
  current_subscription: null,
  created_at: '2026-11-01T10:00:00',
  updated_at: '2026-11-01T10:00:00',
  ...c,
});

export const SEED_CLINICS: Clinic[] = [
  clinic({ id: 3, name: 'Sunrise Clinic', slug: 'sunrise', city: 'Pune', state: 'Maharashtra', address: '12, MG Road', pin_code: '411001', gstin: '27ABCDE1234F1Z5', phone_number: '+919812345678', current_subscription: sub(9, 2, 'pro', 'Pro', '01-12-2026', '30-11-2027'), created_at: '2026-12-01T10:00:00' }),
  clinic({ id: 4, name: 'CarePoint Hospital', slug: 'carepoint', org_type: 'small_hospital', city: 'Mumbai', state: 'Maharashtra', current_subscription: sub(11, 3, 'enterprise', 'Enterprise', '15-08-2026', '14-08-2027') }),
  clinic({ id: 5, name: 'Green Valley Diagnostics', slug: 'greenvalley', org_type: 'clinic', city: 'Nashik', state: 'Maharashtra', current_subscription: sub(12, 1, 'basic', 'Basic', '01-10-2026', '30-09-2027') }),
  clinic({ id: 6, name: 'Shanti Family Clinic', slug: 'shanti', city: 'Bengaluru', state: 'Karnataka', status: 'suspended', current_subscription: sub(13, 1, 'basic', 'Basic', '01-11-2025', '31-10-2026', 'expired') }),
  clinic({ id: 7, name: 'Lotus Child Care', slug: 'lotus', city: 'Hyderabad', state: 'Telangana', current_subscription: sub(14, 2, 'pro', 'Pro', '20-09-2026', '19-09-2027') }),
  clinic({ id: 8, name: 'Metro Ortho Centre', slug: 'metroortho', city: 'Delhi', state: 'Delhi', current_subscription: sub(15, 2, 'pro', 'Pro', '05-07-2026', '04-07-2027') }),
  clinic({ id: 9, name: 'Sai Dental Studio', slug: 'saidental', city: 'Ahmedabad', state: 'Gujarat', current_subscription: null }),
  clinic({ id: 10, name: 'Old Town Clinic', slug: 'oldtown', city: 'Kolkata', state: 'West Bengal', status: 'closed', current_subscription: null }),
];
