import { Consultation, ConsultationInput, PrescriptionItem, PrescriptionItemInput, QueueStatus, Vitals, VitalsInput } from '../../models';
import { MockContext, MockRoute, addDays, body, cmpDmy, fail, invalid, nowIso, ok, okPage, q, todayDmy, userRef } from '../kit';
import { db } from '../store';
import { syncAppointment } from './queue.mock';

/** C6 Consultations, vitals, prescriptions. */

type Stored = Consultation & { cancel_reason?: string | null };

const STARTABLE: QueueStatus[] = ['waiting', 'called', 'in_consultation'];
const DMY = /^\d{2}-\d{2}-\d{4}$/;

const find = (id: string | number) => db.consultations.find((c) => c.id === +id) as Stored | undefined;
const missing = () => fail(404, 'NOT_FOUND', 'consultation not found');
const locked = (c: Consultation) => fail(409, 'CONFLICT', `consultation is ${c.status}; it can no longer be changed`);

/** List / history rows never carry prescription_items. */
const summary = (c: Consultation): Consultation => {
  const { prescription_items: _drop, ...rest } = c;
  return rest;
};

const touch = (c: Consultation) => (c.updated_at = nowIso());

const nextRxId = () => db.consultations.reduce((m, c) => Math.max(m, ...(c.prescription_items ?? []).map((i) => i.id)), 0) + 1;

const sorted = (items: PrescriptionItem[]) => [...items].sort((a, b) => a.sort_order - b.sort_order);

// ── vitals ──
const VITAL_RANGES: Record<keyof VitalsInput, [number, number]> = {
  height_cm: [30, 250],
  weight_kg: [0.5, 350],
  temperature_c: [30, 45],
  pulse_bpm: [20, 250],
  bp_systolic: [50, 280],
  bp_diastolic: [20, 200],
  spo2_percent: [0, 100],
  respiratory_rate: [4, 80],
};

const num = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number(v));

function checkVitals(v: Partial<VitalsInput>, prefix = ''): Record<string, string[]> {
  const e: Record<string, string[]> = {};
  for (const [k, [lo, hi]] of Object.entries(VITAL_RANGES) as [keyof VitalsInput, [number, number]][]) {
    const n = num(v[k]);
    if (n === null) continue;
    if (Number.isNaN(n)) e[prefix + k] = ['must be a number'];
    else if (n < lo || n > hi) e[prefix + k] = [k === 'spo2_percent' ? 'spo2_percent must be between 0 and 100' : `must be between ${lo} and ${hi}`];
  }
  const s = num(v.bp_systolic);
  const d = num(v.bp_diastolic);
  if (s !== null && d !== null && d >= s) e[prefix + 'bp_diastolic'] = ['bp_diastolic must be lower than bp_systolic'];
  return e;
}

function upsertVitals(c: Consultation, v: Partial<VitalsInput>, ctx: MockContext): Vitals {
  const vals = Object.fromEntries(Object.keys(VITAL_RANGES).map((k) => [k, num(v[k as keyof VitalsInput])])) as unknown as VitalsInput;
  const h = vals.height_cm;
  const w = vals.weight_kg;
  const bmi = h && w ? Math.round((w / (h / 100) ** 2) * 10) / 10 : null;
  c.vitals = { ...vals, bmi, recorded_by: userRef(ctx.user), recorded_at: nowIso() };
  return c.vitals;
}

// ── prescription items ──
function checkItems(items: unknown, prefix = 'prescription_items'): Record<string, string[]> {
  const e: Record<string, string[]> = {};
  if (!Array.isArray(items)) return { [prefix]: ['must be a list'] };
  (items as Partial<PrescriptionItemInput>[]).forEach((it, i) => {
    const hasMed = it.medicine_id != null && db.medicines.some((m) => m.id === Number(it.medicine_id));
    if (it.medicine_id != null && !hasMed) e[`${prefix}.${i}.medicine_id`] = ['medicine not found'];
    if (!String(it.medicine_name ?? '').trim() && !hasMed) e[`${prefix}.${i}.medicine_name`] = ['medicine_name is required'];
    const d = num(it.duration_days);
    if (d !== null && (!Number.isInteger(d) || d < 1 || d > 365)) e[`${prefix}.${i}.duration_days`] = ['must be between 1 and 365'];
  });
  return e;
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

function toItem(it: Partial<PrescriptionItemInput>, id: number, sort: number): PrescriptionItem {
  const med = it.medicine_id != null ? db.medicines.find((m) => m.id === Number(it.medicine_id)) : undefined;
  return {
    id,
    medicine_id: med?.id ?? null,
    medicine_name: str(it.medicine_name) ?? med!.name,
    dosage: str(it.dosage),
    frequency: str(it.frequency),
    duration_days: num(it.duration_days),
    timing: str(it.timing),
    instructions: str(it.instructions),
    sort_order: num(it.sort_order) ?? sort,
  };
}

function replaceItems(c: Consultation, items: Partial<PrescriptionItemInput>[]): PrescriptionItem[] {
  let id = nextRxId();
  c.prescription_items = items.map((it, i) => toItem(it, id++, i + 1));
  return c.prescription_items;
}

const renumber = (c: Consultation) => sorted(c.prescription_items ?? []).forEach((it, i) => (it.sort_order = i + 1));

// ── consultation body ──
function checkBody(c: Consultation, b: Partial<ConsultationInput>): Record<string, string[]> {
  const e: Record<string, string[]> = {};
  if (b.fee != null && (Number.isNaN(Number(b.fee)) || Number(b.fee) < 0)) e['fee'] = ['fee must be 0 or more'];
  if (b.follow_up_date) {
    if (!DMY.test(b.follow_up_date)) e['follow_up_date'] = ['must be in DD-MM-YYYY format'];
    else if (cmpDmy(b.follow_up_date, c.visit_date) <= 0) e['follow_up_date'] = ['follow_up_date must be after the visit date'];
  }
  if (b.vitals) Object.assign(e, checkVitals(b.vitals, 'vitals.'));
  if (b.prescription_items !== undefined) Object.assign(e, checkItems(b.prescription_items));
  return e;
}

/** Follow-up fee if this patient completed a visit with this doctor within doctor.follow_up_days. */
function feeFor(patientId: number, doctorId: number, date: string): number {
  const d = db.doctors.find((x) => x.id === doctorId)!;
  const recent = db.consultations.some(
    (c) => c.status === 'completed' && c.patient.id === patientId && c.doctor.id === doctorId &&
      cmpDmy(c.visit_date, addDays(date, -d.follow_up_days)) >= 0 && cmpDmy(c.visit_date, date) <= 0,
  );
  return recent ? d.follow_up_fee : d.consultation_fee;
}

function byNewest(a: Consultation, b: Consultation) {
  return cmpDmy(b.visit_date, a.visit_date) || b.created_at.localeCompare(a.created_at) || b.id - a.id;
}

function inRange(date: string | null, from: string, to: string) {
  if (!date) return false;
  return (!from || cmpDmy(date, from) >= 0) && (!to || cmpDmy(date, to) <= 0);
}

export const CONSULTATION_MOCKS: MockRoute[] = [
  // ── by token ──
  {
    method: 'GET', pattern: /^\/queue\/tokens\/(\d+)\/consultation$/, scope: 'clinic', permission: 'consultation.view',
    handle: ({ params: [id] }) => {
      const c = db.consultations.find((x) => x.queue_token?.id === +id);
      return c ? ok(c, 'consultation fetched') : fail(404, 'NOT_FOUND', 'no consultation for this token');
    },
  },
  // ── follow-ups (before /:id) ──
  {
    method: 'GET', pattern: /^\/consultations\/follow-ups$/, scope: 'clinic', permission: 'consultation.view',
    handle: ({ req }) => {
      const from = q(req, 'from') || todayDmy();
      const to = q(req, 'to') || addDays(from, 7);
      const doctorId = Number(q(req, 'doctor_id')) || null;
      const rows = db.consultations
        .filter((c) => c.status === 'completed' && (!doctorId || c.doctor.id === doctorId) && inRange(c.follow_up_date, from, to))
        .sort((a, b) => cmpDmy(a.follow_up_date!, b.follow_up_date!))
        .map(summary);
      return okPage(rows, req, 'follow-ups fetched');
    },
  },
  // ── list ──
  {
    method: 'GET', pattern: /^\/consultations$/, scope: 'clinic', permission: 'consultation.view',
    handle: ({ req }) => {
      const doctorId = Number(q(req, 'doctor_id')) || null;
      const patientId = Number(q(req, 'patient_id')) || null;
      const date = q(req, 'date');
      const from = q(req, 'from');
      const to = q(req, 'to');
      const status = q(req, 'status');
      const fu = q(req, 'follow_up_date');
      const s = q(req, 'search').trim().toLowerCase();
      const rows = db.consultations
        .filter((c) =>
          (!doctorId || c.doctor.id === doctorId) &&
          (!patientId || c.patient.id === patientId) &&
          (!date || c.visit_date === date) &&
          ((!from && !to) || inRange(c.visit_date, from, to)) &&
          (!status || c.status === status) &&
          (!fu || c.follow_up_date === fu) &&
          (!s || c.patient.full_name.toLowerCase().includes(s) || c.patient.patient_code.toLowerCase().includes(s)),
        )
        .sort(byNewest)
        .map(summary);
      return okPage(rows, req, 'consultations fetched');
    },
  },
  // ── print (HTML print view is used instead) ──
  {
    method: 'GET', pattern: /^\/consultations\/(\d+)\/prescription\.pdf$/, scope: 'clinic', permission: 'consultation.view',
    handle: ({ params: [id] }) => (find(id) ? ok(null, 'use the print view') : missing()),
  },
  // ── vitals ──
  {
    method: 'GET', pattern: /^\/consultations\/(\d+)\/vitals$/, scope: 'clinic', permission: 'consultation.view',
    handle: ({ params: [id] }) => {
      const c = find(id);
      return c ? ok(c.vitals, 'vitals fetched') : missing();
    },
  },
  {
    method: 'PUT', pattern: /^\/consultations\/(\d+)\/vitals$/, scope: 'clinic', permission: 'vitals.record',
    handle: (ctx) => {
      const c = find(ctx.params[0]);
      if (!c) return missing();
      if (c.status !== 'draft') return locked(c);
      const b = body<Partial<VitalsInput>>(ctx.req);
      const e = checkVitals(b);
      if (Object.keys(e).length) return invalid(e);
      const v = upsertVitals(c, b, ctx);
      touch(c);
      return ok(v, 'vitals saved');
    },
  },
  // ── prescription items (order + item routes before the collection) ──
  {
    method: 'PATCH', pattern: /^\/consultations\/(\d+)\/prescription-items\/order$/, scope: 'clinic', permission: 'consultation.update',
    handle: ({ req, params: [id] }) => {
      const c = find(id);
      if (!c) return missing();
      if (c.status !== 'draft') return locked(c);
      const ids = body<{ item_ids: number[] }>(req).item_ids ?? [];
      const items = c.prescription_items ?? [];
      if (ids.length !== items.length || !items.every((it) => ids.includes(it.id))) return invalid({ item_ids: ['must list every item of this consultation once'] });
      ids.forEach((iid, i) => (items.find((it) => it.id === iid)!.sort_order = i + 1));
      touch(c);
      return ok(sorted(items), 'items reordered');
    },
  },
  {
    method: 'PUT', pattern: /^\/consultations\/(\d+)\/prescription-items\/(\d+)$/, scope: 'clinic', permission: 'consultation.update',
    handle: ({ req, params: [id, itemId] }) => {
      const c = find(id);
      if (!c) return missing();
      if (c.status !== 'draft') return locked(c);
      const items = c.prescription_items ?? [];
      const idx = items.findIndex((it) => it.id === +itemId);
      if (idx < 0) return fail(404, 'NOT_FOUND', 'prescription item not found');
      const b = body<Partial<PrescriptionItemInput>>(req);
      const e = checkItems([b], 'item');
      if (Object.keys(e).length) return invalid(Object.fromEntries(Object.entries(e).map(([k, v]) => [k.replace('item.0.', ''), v])));
      items[idx] = toItem(b, items[idx].id, items[idx].sort_order);
      touch(c);
      return ok(items[idx], 'item updated');
    },
  },
  {
    method: 'DELETE', pattern: /^\/consultations\/(\d+)\/prescription-items\/(\d+)$/, scope: 'clinic', permission: 'consultation.update',
    handle: ({ params: [id, itemId] }) => {
      const c = find(id);
      if (!c) return missing();
      if (c.status !== 'draft') return locked(c);
      const before = c.prescription_items?.length ?? 0;
      c.prescription_items = (c.prescription_items ?? []).filter((it) => it.id !== +itemId);
      if (c.prescription_items.length === before) return fail(404, 'NOT_FOUND', 'prescription item not found');
      renumber(c);
      touch(c);
      return ok(null, 'item deleted');
    },
  },
  {
    method: 'GET', pattern: /^\/consultations\/(\d+)\/prescription-items$/, scope: 'clinic', permission: 'consultation.view',
    handle: ({ params: [id] }) => {
      const c = find(id);
      return c ? ok(sorted(c.prescription_items ?? []), 'items fetched') : missing();
    },
  },
  {
    method: 'PUT', pattern: /^\/consultations\/(\d+)\/prescription-items$/, scope: 'clinic', permission: 'consultation.update',
    handle: ({ req, params: [id] }) => {
      const c = find(id);
      if (!c) return missing();
      if (c.status !== 'draft') return locked(c);
      const items = body<{ items: Partial<PrescriptionItemInput>[] }>(req).items;
      const e = checkItems(items, 'items');
      if (Object.keys(e).length) return invalid(e);
      const out = replaceItems(c, items);
      touch(c);
      return ok(sorted(out), 'items saved');
    },
  },
  {
    method: 'POST', pattern: /^\/consultations\/(\d+)\/prescription-items$/, scope: 'clinic', permission: 'consultation.update',
    handle: ({ req, params: [id] }) => {
      const c = find(id);
      if (!c) return missing();
      if (c.status !== 'draft') return locked(c);
      const b = body<Partial<PrescriptionItemInput>>(req);
      const e = checkItems([b], 'item');
      if (Object.keys(e).length) return invalid(Object.fromEntries(Object.entries(e).map(([k, v]) => [k.replace('item.0.', ''), v])));
      const items = (c.prescription_items ??= []);
      const item = toItem({ ...b, sort_order: b.sort_order ?? items.length + 1 }, nextRxId(), items.length + 1);
      items.push(item);
      touch(c);
      return ok(item, 'item added', 201);
    },
  },
  {
    method: 'POST', pattern: /^\/consultations\/(\d+)\/copy-prescription$/, scope: 'clinic', permission: 'consultation.update',
    handle: ({ req, params: [id] }) => {
      const c = find(id);
      if (!c) return missing();
      if (c.status !== 'draft') return locked(c);
      const src = find(body<{ from_consultation_id: number }>(req).from_consultation_id);
      if (!src || src.id === c.id) return invalid({ from_consultation_id: ['consultation not found'] });
      if (src.patient.id !== c.patient.id) return invalid({ from_consultation_id: ['must be a visit of the same patient'] });
      if (!src.prescription_items?.length) return invalid({ from_consultation_id: ['that visit has no prescription'] });
      replaceItems(c, sorted(src.prescription_items).map(({ id: _id, ...rest }) => rest));
      touch(c);
      return ok(c, 'prescription copied');
    },
  },
  // ── lifecycle ──
  {
    method: 'POST', pattern: /^\/consultations\/(\d+)\/complete$/, scope: 'clinic', permission: 'consultation.update',
    handle: ({ params: [id] }) => {
      const c = find(id);
      if (!c) return missing();
      if (c.status !== 'draft') return locked(c);
      if (!c.diagnosis?.trim()) return invalid({ diagnosis: ['diagnosis is required to complete the consultation'] });
      const stamp = nowIso();
      c.status = 'completed';
      c.completed_at = stamp;
      c.updated_at = stamp;
      const t = c.queue_token ? db.queue.find((x) => x.id === c.queue_token!.id) : undefined;
      if (t && t.status !== 'completed') {
        Object.assign(t, { status: 'completed', completed_at: stamp, updated_at: stamp });
        syncAppointment(t);
      } else if (c.appointment) {
        const a = db.appointments.find((x) => x.id === c.appointment!.id);
        if (a) Object.assign(a, { status: 'completed', updated_at: stamp });
      }
      const p = db.patients.find((x) => x.id === c.patient.id);
      if (p && (!p.last_visit_date || cmpDmy(p.last_visit_date, c.visit_date) < 0)) p.last_visit_date = c.visit_date;
      return ok(c, 'consultation completed');
    },
  },
  {
    method: 'POST', pattern: /^\/consultations\/(\d+)\/cancel$/, scope: 'clinic', permission: 'consultation.cancel',
    handle: ({ req, params: [id] }) => {
      const c = find(id);
      if (!c) return missing();
      if (c.status !== 'draft') return locked(c);
      const reason = String(body<{ reason?: string }>(req).reason ?? '').trim();
      if (!reason) return invalid({ reason: ['reason is required'] });
      c.status = 'cancelled';
      c.cancel_reason = reason;
      touch(c);
      return ok(c, 'consultation cancelled');
    },
  },
  {
    method: 'GET', pattern: /^\/consultations\/(\d+)$/, scope: 'clinic', permission: 'consultation.view',
    handle: ({ params: [id] }) => {
      const c = find(id);
      if (!c) return missing();
      c.prescription_items = sorted(c.prescription_items ?? []);
      return ok(c, 'consultation fetched');
    },
  },
  {
    method: 'PUT', pattern: /^\/consultations\/(\d+)$/, scope: 'clinic', permission: 'consultation.update',
    handle: (ctx) => {
      const c = find(ctx.params[0]);
      if (!c) return missing();
      if (c.status !== 'draft') return locked(c);
      const b = body<Partial<ConsultationInput>>(ctx.req);
      const e = checkBody(c, b);
      if (Object.keys(e).length) return invalid(e);
      for (const k of ['chief_complaint', 'history', 'examination', 'diagnosis', 'advice'] as const) if (k in b) c[k] = str(b[k]);
      if ('follow_up_date' in b) c.follow_up_date = b.follow_up_date || null;
      if (b.fee != null) c.fee = Math.round(Number(b.fee) * 100) / 100;
      if (b.vitals) upsertVitals(c, b.vitals, ctx);
      if (b.prescription_items) replaceItems(c, b.prescription_items);
      touch(c);
      return ok({ ...c, prescription_items: sorted(c.prescription_items ?? []) }, 'consultation saved');
    },
  },
  {
    method: 'POST', pattern: /^\/consultations$/, scope: 'clinic', permission: 'consultation.create',
    handle: ({ req, user }) => {
      const tokenId = Number(body<{ queue_token_id?: number }>(req).queue_token_id);
      if (!tokenId) return invalid({ queue_token_id: ['queue_token_id is required'] });
      const t = db.queue.find((x) => x.id === tokenId);
      if (!t) return invalid({ queue_token_id: ['token not found'] });
      const existing = db.consultations.find((c) => c.queue_token?.id === t.id);
      if (existing) return fail(409, 'CONFLICT', 'a consultation already exists for this token', { consultation_id: [String(existing.id)] });
      if (!STARTABLE.includes(t.status)) return invalid({ queue_token_id: [`cannot start a consultation for a ${t.status} token`] });
      const p = db.patients.find((x) => x.id === t.patient.id);
      const d = db.doctors.find((x) => x.id === t.doctor.id);
      if (!p || !d) return invalid({ queue_token_id: ['token patient or doctor no longer exists'] });
      const appt = t.appointment_id ? db.appointments.find((a) => a.id === t.appointment_id) : undefined;
      const stamp = nowIso();
      const c: Consultation = {
        id: db.consultations.reduce((m, x) => Math.max(m, x.id), 7000) + 1,
        visit_date: t.queue_date,
        status: 'draft',
        chief_complaint: appt?.reason ?? null, history: null, examination: null, diagnosis: null, advice: null, follow_up_date: null,
        fee: feeFor(p.id, d.id, t.queue_date),
        completed_at: null,
        patient: { id: p.id, patient_code: p.patient_code, full_name: p.full_name, age_years: p.age_years, gender: p.gender, allergies: p.allergies },
        doctor: { id: d.id, name: d.name, qualification: d.qualification, registration_number: d.registration_number },
        queue_token: { id: t.id, token_number: t.token_number, queue_date: t.queue_date },
        appointment: appt ? { id: appt.id, type: appt.type } : null,
        vitals: null,
        prescription_items: [],
        created_at: stamp, updated_at: stamp, created_by: userRef(user),
      };
      db.consultations.push(c);
      Object.assign(t, { status: 'in_consultation', started_at: t.started_at ?? stamp, called_at: t.called_at ?? stamp, consultation_id: c.id, updated_at: stamp });
      syncAppointment(t);
      return ok(c, 'consultation started', 201);
    },
  },
];
