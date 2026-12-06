import { Appointment, AppointmentInput, Doctor, Patient, AppointmentSource, AppointmentStatus, AppointmentType, DaySlots, Slot } from '../../models';
import { MockRoute, addMinutes, body, cmpDmy, fail, fromDmy, invalid, nextId, notFound, nowIso, ok, okPage, q, todayDmy, userRef } from '../kit';
import { db } from '../store';
import { createToken, syncAppointment } from './queue.mock';

/** C4 Appointments + C2.6 slots. */

const HOLDS: AppointmentStatus[] = ['booked', 'checked_in'];
const TYPES: AppointmentType[] = ['new_visit', 'follow_up'];
const SOURCES: AppointmentSource[] = ['walk_in', 'phone', 'online'];
const DMY = /^\d{2}-\d{2}-\d{4}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const mins = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
const nowMins = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};
const byWhen = (a: Appointment, b: Appointment) =>
  cmpDmy(a.appointment_date, b.appointment_date) || (a.start_time ?? '99:99').localeCompare(b.start_time ?? '99:99') || a.id - b.id;

const schedulesFor = (doctorId: number, date: string) => {
  const dow = fromDmy(date).getDay();
  return db.schedules.filter((s) => s.doctor_id === doctorId && s.day_of_week === dow && s.is_active).sort((a, b) => a.start_time.localeCompare(b.start_time));
};
const leavesFor = (doctorId: number, date: string) => db.leaves.filter((l) => l.doctor_id === doctorId && l.leave_date === date);
const fullDayLeave = (doctorId: number, date: string) => leavesFor(doctorId, date).find((l) => !l.start_time || !l.end_time);
const inLeave = (doctorId: number, date: string, start: string, end: string) =>
  leavesFor(doctorId, date).some((l) => !l.start_time || !l.end_time || (mins(start) < mins(l.end_time) && mins(end) > mins(l.start_time)));

function buildSlots(doctorId: number, date: string): DaySlots {
  if (fullDayLeave(doctorId, date)) return { date, on_leave: true, slots: [] };
  const today = todayDmy();
  const past = cmpDmy(date, today) < 0;
  const isToday = date === today;
  const taken = new Set(
    db.appointments.filter((a) => a.doctor.id === doctorId && a.appointment_date === date && HOLDS.includes(a.status) && a.start_time).map((a) => a.start_time),
  );
  const slots: Slot[] = [];
  for (const s of schedulesFor(doctorId, date)) {
    const step = s.effective_slot_minutes || db.settings.default_slot_minutes;
    for (let t = mins(s.start_time); t + step <= mins(s.end_time); t += step) {
      const start = addMinutes('00:00', t);
      const end = addMinutes('00:00', t + step);
      const available = !past && !(isToday && t <= nowMins()) && !taken.has(start) && !inLeave(doctorId, date, start, end);
      slots.push({ start_time: start, end_time: end, available });
    }
  }
  return { date, on_leave: false, slots };
}

/** Shared validation for POST/PUT. `selfId` skips the appointment being rescheduled in the clash check. */
type Checked =
  | { kind: 'errors'; errors: Record<string, string[]> }
  | { kind: 'conflict' }
  | { kind: 'ok'; patient: Patient; doctor: Doctor; date: string; start: string | null; end: string | null };

function validate(input: Partial<AppointmentInput>, selfId: number | null): Checked {
  const errors: Record<string, string[]> = {};
  const patient = db.patients.find((p) => p.id === Number(input.patient_id));
  const doctor = db.doctors.find((d) => d.id === Number(input.doctor_id));
  if (!input.patient_id) errors['patient_id'] = ['patient_id is required'];
  else if (!patient) errors['patient_id'] = ['patient not found'];
  if (!input.doctor_id) errors['doctor_id'] = ['doctor_id is required'];
  else if (!doctor || !doctor.is_active) errors['doctor_id'] = ['doctor not found or inactive'];
  const date = input.appointment_date ?? '';
  if (!date) errors['appointment_date'] = ['appointment_date is required'];
  else if (!DMY.test(date)) errors['appointment_date'] = ['must be in DD-MM-YYYY format'];
  else if (cmpDmy(date, todayDmy()) < 0) errors['appointment_date'] = ['appointment_date cannot be in the past'];
  if (input.type && !TYPES.includes(input.type)) errors['type'] = ['invalid type'];
  if (input.source && !SOURCES.includes(input.source)) errors['source'] = ['invalid source'];
  const start = input.start_time || null;
  let end = input.end_time || null;
  if (start && !HHMM.test(start)) errors['start_time'] = ['must be in HH:mm format'];
  if (end && !HHMM.test(end)) errors['end_time'] = ['must be in HH:mm format'];
  if (Object.keys(errors).length || !doctor || !patient) return { kind: 'errors', errors };

  if (fullDayLeave(doctor.id, date)) return { kind: 'errors', errors: { appointment_date: ['doctor is on leave on this date'] } };
  const rows = schedulesFor(doctor.id, date);
  if (!rows.length) return { kind: 'errors', errors: { appointment_date: ['doctor has no schedule on this day'] } };
  if (start) {
    const row = rows.find((r) => mins(start) >= mins(r.start_time) && mins(start) < mins(r.end_time));
    if (!row) return { kind: 'errors', errors: { start_time: ['outside doctor schedule'] } };
    end = end ?? addMinutes(start, row.effective_slot_minutes || db.settings.default_slot_minutes);
    if (mins(end) <= mins(start)) return { kind: 'errors', errors: { end_time: ['end_time must be after start_time'] } };
    if (mins(end) > mins(row.end_time)) return { kind: 'errors', errors: { end_time: ['outside doctor schedule'] } };
    if (date === todayDmy() && mins(start) <= nowMins()) return { kind: 'errors', errors: { start_time: ['this time has already passed'] } };
    if (inLeave(doctor.id, date, start, end)) return { kind: 'errors', errors: { start_time: ['doctor is on leave at this time'] } };
    const clash = db.appointments.some(
      (a) => a.id !== selfId && a.doctor.id === doctor.id && a.appointment_date === date && a.start_time === start && HOLDS.includes(a.status),
    );
    if (clash) return { kind: 'conflict' };
  } else end = null;
  return { kind: 'ok', patient, doctor, date, start, end };
}

const find = (id: string) => db.appointments.find((a) => a.id === +id);

export const APPOINTMENT_MOCKS: MockRoute[] = [
  {
    method: 'GET', pattern: /^\/doctors\/(\d+)\/slots$/, scope: 'clinic', permission: ['appointment.view', 'queue.manage'],
    handle: ({ req, params: [id] }) => {
      const d = db.doctors.find((x) => x.id === +id);
      if (!d) return notFound('doctor');
      const date = q(req, 'date') || todayDmy();
      if (!DMY.test(date)) return invalid({ date: ['must be in DD-MM-YYYY format'] });
      return ok(buildSlots(d.id, date), 'slots fetched');
    },
  },
  {
    method: 'GET', pattern: /^\/appointments\/calendar$/, scope: 'clinic', permission: 'appointment.view',
    handle: ({ req }) => {
      const from = q(req, 'from');
      const to = q(req, 'to');
      const doctorId = Number(q(req, 'doctor_id')) || null;
      const days = new Map<string, Record<AppointmentStatus, number>>();
      db.appointments
        .filter((a) => (!from || cmpDmy(a.appointment_date, from) >= 0) && (!to || cmpDmy(a.appointment_date, to) <= 0) && (!doctorId || a.doctor.id === doctorId))
        .forEach((a) => {
          const c = days.get(a.appointment_date) ?? { booked: 0, checked_in: 0, in_consultation: 0, completed: 0, cancelled: 0, no_show: 0 };
          c[a.status]++;
          days.set(a.appointment_date, c);
        });
      const rows = [...days.entries()].map(([date, c]) => ({ date, ...c })).sort((a, b) => cmpDmy(a.date, b.date));
      return ok(rows, 'calendar fetched');
    },
  },
  {
    method: 'GET', pattern: /^\/appointments$/, scope: 'clinic', permission: 'appointment.view',
    handle: ({ req }) => {
      const date = q(req, 'date');
      const from = q(req, 'from');
      const to = q(req, 'to');
      const doctorId = Number(q(req, 'doctor_id')) || null;
      const patientId = Number(q(req, 'patient_id')) || null;
      const status = q(req, 'status');
      const source = q(req, 'source');
      const rows = db.appointments
        .filter(
          (a) =>
            (!date || a.appointment_date === date) &&
            (!from || cmpDmy(a.appointment_date, from) >= 0) &&
            (!to || cmpDmy(a.appointment_date, to) <= 0) &&
            (!doctorId || a.doctor.id === doctorId) &&
            (!patientId || a.patient.id === patientId) &&
            (!status || a.status === status) &&
            (!source || a.source === source),
        )
        .sort(byWhen);
      return okPage(rows, req, 'appointments fetched', 100);
    },
  },
  {
    method: 'GET', pattern: /^\/appointments\/(\d+)$/, scope: 'clinic', permission: 'appointment.view',
    handle: ({ params: [id] }) => {
      const a = find(id);
      return a ? ok(a, 'appointment fetched') : notFound('appointment');
    },
  },
  {
    method: 'POST', pattern: /^\/appointments$/, scope: 'clinic', permission: 'appointment.create',
    handle: ({ req, user }) => {
      const input = body<Partial<AppointmentInput>>(req);
      const v = validate(input, null);
      if (v.kind === 'conflict') return fail(409, 'SLOT_TAKEN', 'this slot was just booked by someone else');
      if (v.kind === 'errors') return invalid(v.errors);
      const stamp = nowIso();
      const a: Appointment = {
        id: nextId(db.appointments, 900),
        appointment_date: v.date, start_time: v.start, end_time: v.end,
        type: input.type ?? 'new_visit', source: input.source ?? 'phone', status: 'booked',
        reason: input.reason?.trim() || null, cancel_reason: null,
        patient: { id: v.patient.id, patient_code: v.patient.patient_code, full_name: v.patient.full_name, phone_number: v.patient.phone_number },
        doctor: { id: v.doctor.id, name: v.doctor.name },
        queue_token: null, created_at: stamp, updated_at: stamp, created_by: userRef(user),
      };
      db.appointments.push(a);
      return ok(a, 'appointment created', 201);
    },
  },
  {
    method: 'PUT', pattern: /^\/appointments\/(\d+)$/, scope: 'clinic', permission: 'appointment.update',
    handle: ({ req, params: [id] }) => {
      const a = find(id);
      if (!a) return notFound('appointment');
      if (a.status !== 'booked') return invalid({ status: ['only booked appointments can be changed'] });
      const input = body<Partial<AppointmentInput>>(req);
      const v = validate(input, a.id);
      if (v.kind === 'conflict') return fail(409, 'SLOT_TAKEN', 'this slot was just booked by someone else');
      if (v.kind === 'errors') return invalid(v.errors);
      Object.assign(a, {
        appointment_date: v.date, start_time: v.start, end_time: v.end,
        type: input.type ?? a.type, source: input.source ?? a.source, reason: input.reason?.trim() || null,
        patient: { id: v.patient.id, patient_code: v.patient.patient_code, full_name: v.patient.full_name, phone_number: v.patient.phone_number },
        doctor: { id: v.doctor.id, name: v.doctor.name },
        updated_at: nowIso(),
      });
      return ok(a, 'appointment updated');
    },
  },
  {
    method: 'POST', pattern: /^\/appointments\/(\d+)\/cancel$/, scope: 'clinic', permission: 'appointment.cancel',
    handle: ({ req, params: [id] }) => {
      const a = find(id);
      if (!a) return notFound('appointment');
      if (a.status !== 'booked' && a.status !== 'checked_in') return invalid({ status: [`cannot cancel a ${a.status.replace(/_/g, ' ')} appointment`] });
      const reason = body<{ cancel_reason?: string }>(req).cancel_reason?.trim();
      if (!reason) return invalid({ cancel_reason: ['cancel_reason is required'] });
      const stamp = nowIso();
      const t = a.queue_token ? db.queue.find((x) => x.id === a.queue_token!.id) : undefined;
      if (t && t.status === 'waiting') {
        Object.assign(t, { status: 'cancelled', updated_at: stamp });
        syncAppointment(t);
      }
      Object.assign(a, { status: 'cancelled', cancel_reason: reason, updated_at: stamp });
      return ok(a, 'appointment cancelled');
    },
  },
  {
    method: 'POST', pattern: /^\/appointments\/(\d+)\/no-show$/, scope: 'clinic', permission: 'appointment.update',
    handle: ({ params: [id] }) => {
      const a = find(id);
      if (!a) return notFound('appointment');
      if (a.status !== 'booked') return invalid({ status: ['only booked appointments can be marked no-show'] });
      Object.assign(a, { status: 'no_show', updated_at: nowIso() });
      return ok(a, 'appointment marked no-show');
    },
  },
  {
    method: 'POST', pattern: /^\/appointments\/(\d+)\/check-in$/, scope: 'clinic', permission: 'queue.manage',
    handle: ({ req, params: [id] }) => {
      const a = find(id);
      if (!a) return notFound('appointment');
      if (a.status !== 'booked') return invalid({ status: ['only booked appointments can be checked in'] });
      if (a.appointment_date !== todayDmy()) return invalid({ appointment_date: ['only today’s appointments can be checked in'] });
      const priority = Number(body<{ priority?: number }>(req).priority) || 0;
      const res = createToken(a.patient.id, a.doctor.id, priority, a.id);
      if (typeof res === 'string') return res.includes('open token') ? fail(409, 'CONFLICT', res) : invalid({ patient_id: [res] });
      a.status = 'checked_in';
      syncAppointment(res);
      return ok(res, 'checked in', 201);
    },
  },
  {
    method: 'DELETE', pattern: /^\/appointments\/(\d+)$/, scope: 'clinic', permission: 'appointment.cancel',
    handle: ({ params: [id] }) => {
      const a = find(id);
      if (!a) return notFound('appointment');
      if ((a.status !== 'booked' && a.status !== 'cancelled') || a.queue_token)
        return fail(409, 'CONFLICT', 'only booked or cancelled appointments without a queue token can be deleted');
      db.appointments.splice(db.appointments.indexOf(a), 1);
      return ok(null, 'appointment deleted');
    },
  },
];
