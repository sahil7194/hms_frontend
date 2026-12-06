import { DayOfWeek, Doctor, DoctorInput, DoctorLeave, DoctorLeaveInput, DoctorSchedule, DoctorScheduleInput } from '../../models';
import { currentSubOf } from '../billing-store';
import { MockRoute, body, cmpDmy, fail, fromDmy, invalid, nextId, notFound, nowIso, ok, okPage, q, todayDmy, userById, userRef } from '../kit';
import { db } from '../store';

/** C2 Doctors, schedules, leaves (slots live in another handler file). */

/** Active-doctor limit from Sunrise's current subscription snapshot (null = unlimited). */
const maxDoctors = () => currentSubOf(3)?.max_doctors ?? Infinity;
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DMY_RE = /^\d{2}-\d{2}-\d{4}$/;

type Errors = Record<string, string[]>;
const add = (e: Errors, k: string, msg: string) => (e[k] ??= []).push(msg);
const has = (e: Errors) => Object.keys(e).length > 0;
const mins = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
const isDmy = (s: unknown): s is string => typeof s === 'string' && DMY_RE.test(s) && !Number.isNaN(fromDmy(s).getTime());
const round2 = (n: number) => Math.round(n * 100) / 100;

const findDoctor = (id: string | number) => db.doctors.find((d) => d.id === Number(id));
const activeCount = (exceptId?: number) => db.doctors.filter((d) => d.is_active && d.id !== exceptId).length;
const planLimit = () => fail(409, 'PLAN_LIMIT_REACHED', `your plan allows ${maxDoctors()} active doctors. Deactivate one or upgrade the plan`);

/** Recompute derived schedule fields (default slot may have changed in settings). */
const present = (s: DoctorSchedule): DoctorSchedule => ({
  ...s,
  day_name: DAY_NAMES[s.day_of_week],
  effective_slot_minutes: s.slot_minutes ?? db.settings.default_slot_minutes,
});
const schedulesOf = (doctorId: number) =>
  db.schedules
    .filter((s) => s.doctor_id === doctorId)
    .sort((a, b) => a.day_of_week - b.day_of_week || a.start_time.localeCompare(b.start_time))
    .map(present);

// ── doctor validation ──
function validateDoctor(b: Partial<DoctorInput>, selfId?: number): Errors {
  const e: Errors = {};
  const str = (k: keyof DoctorInput, label: string, max = 120) => {
    const v = b[k];
    if (typeof v !== 'string' || !v.trim()) add(e, k, `${label} is required`);
    else if (v.length > max) add(e, k, `${label} must be at most ${max} characters`);
  };
  str('name', 'name');
  str('specialization', 'specialization');
  str('qualification', 'qualification');
  str('registration_number', 'registration number', 50);
  if (typeof b.phone_number !== 'string' || !/^\+\d{10,15}$/.test(b.phone_number)) add(e, 'phone_number', 'phone number must be in E.164 format, e.g. +919812345678');
  if (b.email != null && b.email !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)) add(e, 'email', 'enter a valid email');
  for (const k of ['consultation_fee', 'follow_up_fee'] as const) {
    if (typeof b[k] !== 'number' || !Number.isFinite(b[k]) || b[k] < 0) add(e, k, `${k.replace(/_/g, ' ')} must be a number ≥ 0`);
  }
  if (!Number.isInteger(b.follow_up_days) || b.follow_up_days! < 0 || b.follow_up_days! > 365) add(e, 'follow_up_days', 'follow-up days must be a whole number between 0 and 365');
  if (typeof b.registration_number === 'string' && db.doctors.some((d) => d.id !== selfId && d.registration_number.toLowerCase() === b.registration_number!.trim().toLowerCase()))
    add(e, 'registration_number', 'registration number is already used by another doctor');
  if (b.user_id != null) {
    if (!userById(b.user_id)?.clinic) add(e, 'user_id', 'login not found in this clinic');
    else if (db.doctors.some((d) => d.id !== selfId && d.user?.id === b.user_id)) add(e, 'user_id', 'this login is already linked to another doctor');
  }
  return e;
}

function applyDoctor(target: Partial<Doctor>, b: DoctorInput): void {
  const u = b.user_id != null ? userById(b.user_id) : null;
  Object.assign(target, {
    name: b.name.trim(),
    phone_number: b.phone_number,
    email: b.email?.trim() || null,
    specialization: b.specialization.trim(),
    qualification: b.qualification.trim(),
    registration_number: b.registration_number.trim(),
    consultation_fee: round2(b.consultation_fee),
    follow_up_fee: round2(b.follow_up_fee),
    follow_up_days: b.follow_up_days,
    is_active: b.is_active ?? true,
    user: u ? { id: u.id, name: u.name, email: u.email } : null,
    updated_at: nowIso(),
  });
}

// ── schedule validation ──
function validateRows(rows: Partial<DoctorScheduleInput>[], prefix: (i: number) => string): Errors {
  const e: Errors = {};
  rows.forEach((r, i) => {
    const p = prefix(i);
    if (!Number.isInteger(r.day_of_week) || r.day_of_week! < 0 || r.day_of_week! > 6) add(e, `${p}day_of_week`, 'day_of_week must be 0–6');
    if (typeof r.start_time !== 'string' || !TIME_RE.test(r.start_time)) add(e, `${p}start_time`, 'start time must be HH:mm');
    if (typeof r.end_time !== 'string' || !TIME_RE.test(r.end_time)) add(e, `${p}end_time`, 'end time must be HH:mm');
    else if (typeof r.start_time === 'string' && TIME_RE.test(r.start_time) && mins(r.end_time) <= mins(r.start_time))
      add(e, `${p}end_time`, 'end time must be after start time');
    if (r.slot_minutes != null && (!Number.isInteger(r.slot_minutes) || r.slot_minutes < 5 || r.slot_minutes > 120)) add(e, `${p}slot_minutes`, 'slot minutes must be 5–120');
    if (r.max_patients != null && (!Number.isInteger(r.max_patients) || r.max_patients < 1)) add(e, `${p}max_patients`, 'max patients must be at least 1');
  });
  return e;
}

/** Overlap check per day; `rows` carry their index in the request for error keys. */
function overlapErrors(rows: { i: number; r: DoctorScheduleInput }[], prefix: (i: number) => string): Errors {
  const e: Errors = {};
  for (let day = 0; day <= 6; day++) {
    const list = rows.filter((x) => x.r.day_of_week === day).sort((a, b) => mins(a.r.start_time) - mins(b.r.start_time));
    for (let k = 1; k < list.length; k++) {
      const prev = list[k - 1].r;
      const cur = list[k].r;
      if (mins(cur.start_time) < mins(prev.end_time)) {
        const end = mins(cur.end_time) < mins(prev.end_time) ? cur.end_time : prev.end_time;
        add(e, `${prefix(list[k].i)}start_time`, `sessions on ${DAY_NAMES[day]} overlap (${cur.start_time}–${end})`);
      }
    }
  }
  return e;
}

const toRow = (doctorId: number, r: DoctorScheduleInput, id: number, created = nowIso()): DoctorSchedule =>
  present({
    id, doctor_id: doctorId, day_of_week: r.day_of_week as DayOfWeek, day_name: '', start_time: r.start_time, end_time: r.end_time,
    slot_minutes: r.slot_minutes ?? null, max_patients: r.max_patients ?? null, is_active: r.is_active ?? true,
    effective_slot_minutes: 0, created_at: created, updated_at: nowIso(),
  });

// ── leaves ──
function validateLeave(b: Partial<DoctorLeaveInput>): Errors {
  const e: Errors = {};
  if (!isDmy(b.leave_date)) add(e, 'leave_date', 'leave date must be DD-MM-YYYY');
  else if (cmpDmy(b.leave_date, todayDmy()) < 0) add(e, 'leave_date', 'leave date cannot be in the past');
  const s = b.start_time ?? null;
  const en = b.end_time ?? null;
  if ((s == null) !== (en == null)) add(e, s == null ? 'start_time' : 'end_time', 'give both start and end time, or neither for a full day');
  else if (s != null && en != null) {
    if (!TIME_RE.test(s)) add(e, 'start_time', 'start time must be HH:mm');
    if (!TIME_RE.test(en)) add(e, 'end_time', 'end time must be HH:mm');
    else if (TIME_RE.test(s) && mins(en) <= mins(s)) add(e, 'end_time', 'end time must be after start time');
  }
  if (b.reason != null && b.reason.length > 200) add(e, 'reason', 'reason must be at most 200 characters');
  return e;
}

/** Booked appointments that fall in the leave window (not cancelled automatically). */
function affected(doctorId: number, l: DoctorLeaveInput): number {
  return db.appointments.filter((a) => {
    if (a.doctor.id !== doctorId || a.status !== 'booked' || a.appointment_date !== l.leave_date) return false;
    if (l.start_time == null || l.end_time == null || !a.start_time) return true;
    const aStart = mins(a.start_time);
    const aEnd = a.end_time ? mins(a.end_time) : aStart + 1;
    return aStart < mins(l.end_time) && aEnd > mins(l.start_time);
  }).length;
}

function inRange(l: DoctorLeave, from: string, to: string, date: string): boolean {
  if (date && isDmy(date) && l.leave_date !== date) return false;
  if (from && isDmy(from) && cmpDmy(l.leave_date, from) < 0) return false;
  if (to && isDmy(to) && cmpDmy(l.leave_date, to) > 0) return false;
  return true;
}
const byDate = (a: DoctorLeave, b: DoctorLeave) => cmpDmy(a.leave_date, b.leave_date) || (a.start_time ?? '').localeCompare(b.start_time ?? '');

export const DOCTOR_MOCKS: MockRoute[] = [
  // ── doctors ──
  {
    method: 'GET', pattern: /^\/doctors$/, scope: 'clinic', permission: ['doctor.view', 'appointment.view', 'queue.view'],
    handle: ({ req }) => {
      const search = q(req, 'search').toLowerCase();
      const active = q(req, 'is_active');
      const spec = q(req, 'specialization');
      const rows = db.doctors.filter(
        (d) =>
          (!search || [d.name, d.phone_number, d.registration_number].some((v) => v.toLowerCase().includes(search))) &&
          (!active || String(d.is_active) === active) &&
          (!spec || d.specialization === spec),
      );
      return okPage(rows, req, 'doctors fetched', 50);
    },
  },
  {
    method: 'POST', pattern: /^\/doctors$/, scope: 'clinic', permission: 'doctor.create',
    handle: ({ req }) => {
      const b = body<DoctorInput>(req);
      const e = validateDoctor(b);
      if (has(e)) return invalid(e);
      if ((b.is_active ?? true) && activeCount() >= maxDoctors()) return planLimit();
      const now = nowIso();
      const d = { id: nextId(db.doctors), created_at: now } as Doctor;
      applyDoctor(d, b);
      db.doctors.push(d);
      return ok({ ...d, schedules: [] }, 'doctor created', 201);
    },
  },
  {
    method: 'GET', pattern: /^\/doctors\/(\d+)$/, scope: 'clinic', permission: 'doctor.view',
    handle: ({ params }) => {
      const d = findDoctor(params[0]);
      return d ? ok({ ...d, schedules: schedulesOf(d.id) }, 'doctor fetched') : notFound('doctor');
    },
  },
  {
    method: 'PUT', pattern: /^\/doctors\/(\d+)$/, scope: 'clinic', permission: 'doctor.update',
    handle: ({ req, params }) => {
      const d = findDoctor(params[0]);
      if (!d) return notFound('doctor');
      const b = body<DoctorInput>(req);
      const e = validateDoctor(b, d.id);
      if (has(e)) return invalid(e);
      if ((b.is_active ?? true) && !d.is_active && activeCount(d.id) >= maxDoctors()) return planLimit();
      applyDoctor(d, b);
      return ok({ ...d, schedules: schedulesOf(d.id) }, 'doctor updated');
    },
  },
  {
    method: 'PATCH', pattern: /^\/doctors\/(\d+)\/status$/, scope: 'clinic', permission: 'doctor.update',
    handle: ({ req, params }) => {
      const d = findDoctor(params[0]);
      if (!d) return notFound('doctor');
      const { is_active } = body<{ is_active: boolean }>(req);
      if (typeof is_active !== 'boolean') return invalid({ is_active: ['is_active must be true or false'] });
      if (is_active && !d.is_active && activeCount(d.id) >= maxDoctors()) return planLimit();
      d.is_active = is_active;
      d.updated_at = nowIso();
      return ok(d, is_active ? 'doctor activated' : 'doctor deactivated');
    },
  },
  {
    method: 'DELETE', pattern: /^\/doctors\/(\d+)$/, scope: 'clinic', permission: 'doctor.delete',
    handle: ({ params }) => {
      const d = findDoctor(params[0]);
      if (!d) return notFound('doctor');
      const today = todayDmy();
      const future = db.appointments.filter((a) => a.doctor.id === d.id && a.status === 'booked' && cmpDmy(a.appointment_date, today) >= 0).length;
      if (future) return fail(409, 'CONFLICT', `doctor has ${future} upcoming booked appointment${future === 1 ? '' : 's'}. Cancel or move them first`);
      db.doctors.splice(db.doctors.indexOf(d), 1);
      return ok(null, 'doctor deleted');
    },
  },

  // ── schedules ──
  {
    method: 'GET', pattern: /^\/doctors\/(\d+)\/schedules$/, scope: 'clinic', permission: 'doctor.view',
    handle: ({ params }) => {
      const d = findDoctor(params[0]);
      return d ? ok(schedulesOf(d.id), 'schedules fetched') : notFound('doctor');
    },
  },
  {
    method: 'PUT', pattern: /^\/doctors\/(\d+)\/schedules$/, scope: 'clinic', permission: 'doctor.schedule',
    handle: ({ req, params }) => {
      const d = findDoctor(params[0]);
      if (!d) return notFound('doctor');
      const rows = body<{ schedules?: DoctorScheduleInput[] }>(req).schedules;
      if (!Array.isArray(rows)) return invalid({ schedules: ['schedules must be a list'] });
      const prefix = (i: number) => `schedules.${i}.`;
      const e = validateRows(rows, prefix);
      if (has(e)) return invalid(e);
      const o = overlapErrors(rows.map((r, i) => ({ i, r })), prefix);
      if (has(o)) return invalid(o);
      for (let k = db.schedules.length - 1; k >= 0; k--) if (db.schedules[k].doctor_id === d.id) db.schedules.splice(k, 1);
      let id = nextId(db.schedules);
      for (const r of rows) db.schedules.push(toRow(d.id, r, id++));
      return ok(schedulesOf(d.id), 'schedule saved');
    },
  },
  {
    method: 'POST', pattern: /^\/doctors\/(\d+)\/schedules$/, scope: 'clinic', permission: 'doctor.schedule',
    handle: ({ req, params }) => {
      const d = findDoctor(params[0]);
      if (!d) return notFound('doctor');
      const r = body<DoctorScheduleInput>(req);
      const e = validateRows([r], () => '');
      if (has(e)) return invalid(e);
      const existing = db.schedules.filter((s) => s.doctor_id === d.id).map((s) => ({ i: -1, r: s as DoctorScheduleInput }));
      const o = overlapErrors([...existing, { i: 0, r }], () => '');
      if (has(o)) return invalid(o);
      const row = toRow(d.id, r, nextId(db.schedules));
      db.schedules.push(row);
      return ok(row, 'schedule created', 201);
    },
  },
  {
    method: 'PUT', pattern: /^\/doctors\/(\d+)\/schedules\/(\d+)$/, scope: 'clinic', permission: 'doctor.schedule',
    handle: ({ req, params }) => {
      const d = findDoctor(params[0]);
      const s = db.schedules.find((x) => x.id === Number(params[1]) && x.doctor_id === Number(params[0]));
      if (!d || !s) return notFound('schedule');
      const r = body<DoctorScheduleInput>(req);
      const e = validateRows([r], () => '');
      if (has(e)) return invalid(e);
      const others = db.schedules.filter((x) => x.doctor_id === d.id && x.id !== s.id).map((x) => ({ i: -1, r: x as DoctorScheduleInput }));
      const o = overlapErrors([...others, { i: 0, r }], () => '');
      if (has(o)) return invalid(o);
      Object.assign(s, toRow(d.id, r, s.id, s.created_at));
      return ok(present(s), 'schedule updated');
    },
  },
  {
    method: 'DELETE', pattern: /^\/doctors\/(\d+)\/schedules\/(\d+)$/, scope: 'clinic', permission: 'doctor.schedule',
    handle: ({ params }) => {
      const k = db.schedules.findIndex((x) => x.id === Number(params[1]) && x.doctor_id === Number(params[0]));
      if (k < 0) return notFound('schedule');
      db.schedules.splice(k, 1);
      return ok(null, 'schedule deleted');
    },
  },

  // ── leaves ──
  {
    method: 'GET', pattern: /^\/doctors\/(\d+)\/leaves$/, scope: 'clinic', permission: 'doctor.view',
    handle: ({ req, params }) => {
      const d = findDoctor(params[0]);
      if (!d) return notFound('doctor');
      const rows = db.leaves.filter((l) => l.doctor_id === d.id && inRange(l, q(req, 'from'), q(req, 'to'), '')).sort(byDate);
      return ok(rows, 'leaves fetched');
    },
  },
  {
    method: 'POST', pattern: /^\/doctors\/(\d+)\/leaves$/, scope: 'clinic', permission: 'doctor.leave',
    handle: ({ req, params, user }) => {
      const d = findDoctor(params[0]);
      if (!d) return notFound('doctor');
      const b = body<DoctorLeaveInput>(req);
      const e = validateLeave(b);
      if (has(e)) return invalid(e);
      const input: DoctorLeaveInput = { leave_date: b.leave_date, start_time: b.start_time ?? null, end_time: b.end_time ?? null, reason: b.reason?.trim() || null };
      const leave: DoctorLeave = { id: nextId(db.leaves), doctor_id: d.id, ...input, created_at: nowIso(), created_by: userRef(user) };
      db.leaves.push(leave);
      return ok(leave, 'leave added', 201, { affected_appointments: affected(d.id, input) });
    },
  },
  {
    method: 'PUT', pattern: /^\/doctors\/(\d+)\/leaves\/(\d+)$/, scope: 'clinic', permission: 'doctor.leave',
    handle: ({ req, params }) => {
      const l = db.leaves.find((x) => x.id === Number(params[1]) && x.doctor_id === Number(params[0]));
      if (!l) return notFound('leave');
      if (cmpDmy(l.leave_date, todayDmy()) < 0) return fail(409, 'CONFLICT', 'only future leaves can be changed');
      const b = body<DoctorLeaveInput>(req);
      const e = validateLeave(b);
      if (has(e)) return invalid(e);
      Object.assign(l, { leave_date: b.leave_date, start_time: b.start_time ?? null, end_time: b.end_time ?? null, reason: b.reason?.trim() || null });
      return ok(l, 'leave updated', 200, { affected_appointments: affected(l.doctor_id, l) });
    },
  },
  {
    method: 'DELETE', pattern: /^\/doctors\/(\d+)\/leaves\/(\d+)$/, scope: 'clinic', permission: 'doctor.leave',
    handle: ({ params }) => {
      const k = db.leaves.findIndex((x) => x.id === Number(params[1]) && x.doctor_id === Number(params[0]));
      if (k < 0) return notFound('leave');
      db.leaves.splice(k, 1);
      return ok(null, 'leave deleted');
    },
  },
  {
    method: 'GET', pattern: /^\/doctor-leaves$/, scope: 'clinic', permission: ['doctor.view', 'appointment.view'],
    handle: ({ req }) => {
      const rows = db.leaves
        .filter((l) => inRange(l, q(req, 'from'), q(req, 'to'), q(req, 'date')))
        .sort(byDate)
        .map((l) => {
          const d = findDoctor(l.doctor_id);
          return { ...l, doctor: d ? { id: d.id, name: d.name } : null };
        });
      return ok(rows, 'leaves fetched');
    },
  },
];
