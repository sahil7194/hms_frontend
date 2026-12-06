import { Appointment, Patient, PatientDetail, PatientInput } from '../../models';
import { MockContext, MockRoute, ageFromDob, body, cmpDmy, fail, fromDmy, invalid, notFound, nowIso, ok, okPage, q, todayDmy, userRef } from '../kit';
import { db } from '../store';

/** C3 Patients. */

const GENDERS = ['male', 'female', 'other'];
const BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const OPEN_TOKEN = ['waiting', 'called', 'in_consultation'];
const DMY = /^(\d{2})-(\d{2})-(\d{4})$/;
const PHONE = /^\+\d{10,15}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const findPatient = (ctx: MockContext) => db.patients.find((p) => p.id === Number(ctx.params[0]));
const digits = (s: string) => s.replace(/\D/g, '');
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
const orNull = (v: unknown) => str(v) || null;

function validDmy(s: string): boolean {
  const m = DMY.exec(s);
  if (!m) return false;
  const d = fromDmy(s);
  return d.getDate() === Number(m[1]) && d.getMonth() + 1 === Number(m[2]);
}

/** Validates a §C3.1 body; returns field errors or the cleaned input. */
function parseInput(raw: Partial<Record<keyof PatientInput, unknown>>): { errors: Record<string, string[]> } | { input: PatientInput } {
  const errors: Record<string, string[]> = {};
  const add = (f: string, m: string) => (errors[f] ??= []).push(m);

  const first_name = str(raw.first_name);
  if (!first_name) add('first_name', 'first_name is required');
  else if (first_name.length > 100) add('first_name', 'first_name must be at most 100 characters');

  const gender = str(raw.gender);
  if (!gender) add('gender', 'gender is required');
  else if (!GENDERS.includes(gender)) add('gender', 'gender must be one of male, female, other');

  const phone_number = str(raw.phone_number).replace(/\s/g, '');
  if (!phone_number) add('phone_number', 'phone_number is required');
  else if (!PHONE.test(phone_number)) add('phone_number', 'phone_number must be in E.164 format, e.g. +919812345678');

  const date_of_birth = orNull(raw.date_of_birth);
  const ageRaw = raw.age_years;
  const age_years = ageRaw === null || ageRaw === undefined || ageRaw === '' ? null : Number(ageRaw);
  if (!date_of_birth && age_years === null) add('date_of_birth', 'one of date_of_birth or age_years is required');
  if (date_of_birth) {
    if (!validDmy(date_of_birth)) add('date_of_birth', 'must be in DD-MM-YYYY format');
    else if (cmpDmy(date_of_birth, todayDmy()) > 0) add('date_of_birth', 'date_of_birth cannot be in the future');
    else if (ageFromDob(date_of_birth) > 130) add('date_of_birth', 'date_of_birth is too far in the past');
  } else if (age_years !== null && (!Number.isInteger(age_years) || age_years < 0 || age_years > 130)) {
    add('age_years', 'age_years must be a whole number between 0 and 130');
  }

  const email = orNull(raw.email);
  if (email && !EMAIL.test(email)) add('email', 'email is not valid');
  const blood_group = orNull(raw.blood_group);
  if (blood_group && !BLOOD.includes(blood_group)) add('blood_group', 'blood_group is not valid');
  const pin_code = orNull(raw.pin_code);
  if (pin_code && !/^\d{6}$/.test(pin_code)) add('pin_code', 'pin_code must be 6 digits');
  const emergency_contact_phone = orNull(raw.emergency_contact_phone)?.replace(/\s/g, '') ?? null;
  if (emergency_contact_phone && !PHONE.test(emergency_contact_phone))
    add('emergency_contact_phone', 'emergency_contact_phone must be in E.164 format');
  const abha_number = orNull(raw.abha_number);
  if (abha_number && digits(abha_number).length !== 14) add('abha_number', 'abha_number must have 14 digits');

  if (Object.keys(errors).length) return { errors };
  return {
    input: {
      first_name, last_name: orNull(raw.last_name), gender: gender as PatientInput['gender'],
      date_of_birth, age_years: date_of_birth ? ageFromDob(date_of_birth) : age_years,
      phone_number, email, blood_group: blood_group as PatientInput['blood_group'],
      address: orNull(raw.address), city: orNull(raw.city), pin_code, abha_number,
      emergency_contact_name: orNull(raw.emergency_contact_name), emergency_contact_phone,
      allergies: orNull(raw.allergies), notes: orNull(raw.notes),
    },
  };
}

const fullName = (i: PatientInput) => [i.first_name, i.last_name].filter(Boolean).join(' ');
/** age_years is computed from DOB when present (§C3.2). */
const fresh = (p: Patient): Patient => (p.date_of_birth ? { ...p, age_years: ageFromDob(p.date_of_birth) } : { ...p });

function matches(p: Patient, search: string): boolean {
  const s = search.trim().toLowerCase();
  if (!s) return true;
  if (p.patient_code.toLowerCase() === s) return true;
  if (p.full_name.toLowerCase().includes(s)) return true;
  const d = digits(s);
  if (d.length >= 3 && d.length === s.replace(/[\s+-]/g, '').length) {
    const ph = digits(p.phone_number);
    return ph.startsWith(d) || ph.slice(2).startsWith(d);
  }
  return false;
}

function sortRows(rows: Patient[], sort: string): Patient[] {
  const desc = sort.startsWith('-');
  const field = sort.replace(/^-/, '') || 'created_at';
  const dir = desc || !sort ? -1 : 1;
  return [...rows].sort((a, b) => {
    let c: number;
    if (field === 'full_name') c = a.full_name.localeCompare(b.full_name);
    else if (field === 'last_visit_date') c = (a.last_visit_date ? fromDmy(a.last_visit_date).getTime() : 0) - (b.last_visit_date ? fromDmy(b.last_visit_date).getTime() : 0);
    else c = a.created_at.localeCompare(b.created_at) || a.id - b.id;
    return c * dir;
  });
}

const byApptAsc = (a: Appointment, b: Appointment) => cmpDmy(a.appointment_date, b.appointment_date) || (a.start_time ?? '99:99').localeCompare(b.start_time ?? '99:99');

function detail(p: Patient): PatientDetail {
  const today = todayDmy();
  const t = db.queue.find((x) => x.patient.id === p.id && x.queue_date === today && OPEN_TOKEN.includes(x.status));
  return {
    ...fresh(p),
    open_queue_token: t ? { id: t.id, token_number: t.token_number, status: t.status, doctor: t.doctor } : null,
    upcoming_appointments: db.appointments
      .filter((a) => a.patient.id === p.id && a.status === 'booked' && cmpDmy(a.appointment_date, today) >= 0)
      .sort(byApptAsc),
  };
}

const consultationsOf = (id: number) =>
  db.consultations
    .filter((c) => c.patient.id === id)
    .sort((a, b) => cmpDmy(b.visit_date, a.visit_date) || b.created_at.localeCompare(a.created_at));

export const PATIENT_MOCKS: MockRoute[] = [
  {
    method: 'GET', pattern: /^\/patients\/by-code\/([^/]+)$/, scope: 'clinic', permission: 'patient.view',
    handle: (ctx) => {
      const code = decodeURIComponent(ctx.params[0]).toLowerCase();
      const p = db.patients.find((x) => x.patient_code.toLowerCase() === code);
      return p ? ok(detail(p), 'patient fetched') : notFound('patient');
    },
  },
  {
    method: 'GET', pattern: /^\/patients\/(\d+)\/consultations$/, scope: 'clinic', permission: 'consultation.view',
    handle: (ctx) => {
      const p = findPatient(ctx);
      if (!p) return notFound('patient');
      const rows = consultationsOf(p.id).map(({ prescription_items: _rx, ...c }) => c);
      return okPage(rows, ctx.req, 'consultations fetched');
    },
  },
  {
    method: 'GET', pattern: /^\/patients\/(\d+)\/appointments$/, scope: 'clinic', permission: 'appointment.view',
    handle: (ctx) => {
      const p = findPatient(ctx);
      if (!p) return notFound('patient');
      const status = q(ctx.req, 'status');
      const rows = db.appointments
        .filter((a) => a.patient.id === p.id && (!status || a.status === status))
        .sort((a, b) => byApptAsc(b, a));
      return okPage(rows, ctx.req, 'appointments fetched');
    },
  },
  {
    method: 'GET', pattern: /^\/patients\/(\d+)\/vitals$/, scope: 'clinic', permission: 'consultation.view',
    handle: (ctx) => {
      const p = findPatient(ctx);
      if (!p) return notFound('patient');
      const rows = consultationsOf(p.id)
        .filter((c) => c.vitals && c.status !== 'cancelled')
        .reverse()
        .map((c) => ({ visit_date: c.visit_date, consultation_id: c.id, ...c.vitals! }));
      return ok(rows, 'vitals fetched');
    },
  },
  {
    method: 'GET', pattern: /^\/patients\/(\d+)\/prescriptions$/, scope: 'clinic', permission: 'consultation.view',
    handle: (ctx) => {
      const p = findPatient(ctx);
      if (!p) return notFound('patient');
      const rows = consultationsOf(p.id).flatMap((c) =>
        (c.prescription_items ?? []).map((it) => ({ ...it, visit_date: c.visit_date, consultation_id: c.id, doctor: { id: c.doctor.id, name: c.doctor.name } })),
      );
      return ok(rows, 'prescriptions fetched');
    },
  },
  {
    method: 'GET', pattern: /^\/patients\/(\d+)$/, scope: 'clinic', permission: 'patient.view',
    handle: (ctx) => {
      const p = findPatient(ctx);
      return p ? ok(detail(p), 'patient fetched') : notFound('patient');
    },
  },
  {
    method: 'GET', pattern: /^\/patients$/, scope: 'clinic', permission: 'patient.view',
    handle: ({ req }) => {
      const search = q(req, 'search');
      const gender = q(req, 'gender');
      const phone = digits(q(req, 'phone_number'));
      const rows = db.patients.filter(
        (p) => matches(p, search) && (!gender || p.gender === gender) && (!phone || digits(p.phone_number) === phone || digits(p.phone_number).endsWith(phone)),
      );
      return okPage(sortRows(rows, q(req, 'sort')).map(fresh), req, 'patients fetched');
    },
  },
  {
    method: 'POST', pattern: /^\/patients$/, scope: 'clinic', permission: 'patient.create',
    handle: ({ req, user }) => {
      const r = parseInput(body(req));
      if ('errors' in r) return invalid(r.errors);
      const id = db.nextPatientId++;
      const stamp = nowIso();
      const input = r.input;
      const p: Patient = {
        ...input, id, patient_code: `${db.settings.patient_code_prefix}000${id}`, full_name: fullName(input),
        age_years: input.age_years ?? 0, last_visit_date: null, created_at: stamp, updated_at: stamp, created_by: userRef(user),
      };
      const fn = input.first_name.toLowerCase();
      const ln = input.last_name?.toLowerCase();
      const possible_duplicates = db.patients
        .filter((x) => x.phone_number === p.phone_number && (x.first_name.toLowerCase() === fn || (!!ln && x.last_name?.toLowerCase() === ln)))
        .map(({ id, patient_code, full_name, phone_number }) => ({ id, patient_code, full_name, phone_number }));
      db.patients.push(p);
      db.touched = stamp;
      return ok(fresh(p), 'patient created', 201, { possible_duplicates });
    },
  },
  {
    method: 'PUT', pattern: /^\/patients\/(\d+)$/, scope: 'clinic', permission: 'patient.update',
    handle: (ctx) => {
      const p = findPatient(ctx);
      if (!p) return notFound('patient');
      const r = parseInput(body(ctx.req));
      if ('errors' in r) return invalid(r.errors);
      Object.assign(p, r.input, { full_name: fullName(r.input), age_years: r.input.age_years ?? p.age_years, updated_at: nowIso() });
      db.touched = p.updated_at;
      return ok(detail(p), 'patient updated');
    },
  },
  {
    method: 'DELETE', pattern: /^\/patients\/(\d+)$/, scope: 'clinic', permission: 'patient.delete',
    handle: (ctx) => {
      const p = findPatient(ctx);
      if (!p) return notFound('patient');
      if (db.consultations.some((c) => c.patient.id === p.id))
        return fail(409, 'CONFLICT', 'patient has consultations and cannot be deleted');
      db.patients.splice(db.patients.indexOf(p), 1);
      db.touched = nowIso();
      return ok(null, 'patient deleted');
    },
  },
];
