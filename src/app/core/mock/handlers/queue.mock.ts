import { LiveQueue, QueueCounter, QueueDisplay, QueueStatus, QueueToken, QUEUE_TRANSITIONS } from '../../models';
import { MockRoute, body, cmpDmy, fail, invalid, nextId, notFound, nowIso, ok, okPage, q, todayDmy } from '../kit';
import { db } from '../store';

/** C5 Queue. Other modules (appointments check-in, consultations) also write db.queue. */

const OPEN: QueueStatus[] = ['waiting', 'called', 'in_consultation'];
const byQueueOrder = (a: QueueToken, b: QueueToken) => b.priority - a.priority || a.token_number - b.token_number;

function summarize(tokens: QueueToken[]) {
  const s: Record<QueueStatus, number> = { waiting: 0, called: 0, in_consultation: 0, completed: 0, skipped: 0, cancelled: 0 };
  tokens.forEach((t) => s[t.status]++);
  return s;
}

function withWait(t: QueueToken): QueueToken {
  if (t.status !== 'waiting' && t.status !== 'called') return t;
  const mins = Math.max(0, Math.round((Date.now() - new Date(t.checked_in_at).getTime()) / 60000));
  return { ...t, wait_minutes: Math.min(mins, 600) };
}

/** Linked appointment follows the token (§C5.4). */
export function syncAppointment(t: QueueToken): void {
  const a = t.appointment_id ? db.appointments.find((x) => x.id === t.appointment_id) : undefined;
  if (!a) return;
  a.queue_token = { id: t.id, token_number: t.token_number, status: t.status };
  if (t.status === 'in_consultation' || t.status === 'completed' || t.status === 'cancelled') a.status = t.status;
  a.updated_at = nowIso();
}

/** Race-free counter emulation: next number per doctor per day (settings.token_reset = daily_per_doctor). */
export function createToken(patientId: number, doctorId: number, priority = 0, appointmentId: number | null = null): QueueToken | string {
  const p = db.patients.find((x) => x.id === patientId);
  const d = db.doctors.find((x) => x.id === doctorId);
  if (!p) return 'patient not found';
  if (!d || !d.is_active) return 'doctor not found';
  const date = todayDmy();
  if (db.queue.some((t) => t.patient.id === p.id && t.doctor.id === d.id && t.queue_date === date && OPEN.includes(t.status)))
    return 'patient already has an open token with this doctor today';
  const sameDay = db.queue.filter((t) => (db.settings.token_reset === 'daily_clinic' || t.doctor.id === d.id) && t.queue_date === date);
  const stamp = nowIso();
  const token: QueueToken = {
    id: nextId(db.queue, 3001), queue_date: date, token_number: Math.max(0, ...sameDay.map((t) => t.token_number)) + 1,
    priority, status: 'waiting',
    patient: { id: p.id, patient_code: p.patient_code, full_name: p.full_name, age_years: p.age_years, gender: p.gender },
    doctor: { id: d.id, name: d.name }, appointment_id: appointmentId, consultation_id: null,
    checked_in_at: stamp, called_at: null, started_at: null, completed_at: null, wait_minutes: 0, created_at: stamp, updated_at: stamp,
  };
  db.queue.push(token);
  return token;
}

export const QUEUE_MOCKS: MockRoute[] = [
  {
    method: 'GET', pattern: /^\/queue$/, scope: 'clinic', permission: 'queue.view',
    handle: ({ req }) => {
      const doctor = db.doctors.find((d) => d.id === Number(q(req, 'doctor_id'))) ?? db.doctors[0];
      const date = q(req, 'date') || todayDmy();
      const status = q(req, 'status');
      const all = db.queue.filter((t) => t.doctor.id === doctor.id && t.queue_date === date).map(withWait);
      const tokens = all.filter((t) => !status || t.status === status).sort(byQueueOrder);
      const current = all.find((t) => t.status === 'in_consultation') ?? all.find((t) => t.status === 'called') ?? null;
      return ok<LiveQueue>({ doctor: { id: doctor.id, name: doctor.name }, queue_date: date, summary: summarize(all), current, tokens }, 'queue fetched');
    },
  },
  {
    method: 'GET', pattern: /^\/queue\/tokens$/, scope: 'clinic', permission: 'queue.view',
    handle: ({ req }) => {
      const patientId = Number(q(req, 'patient_id')) || null;
      const doctorId = Number(q(req, 'doctor_id')) || null;
      const status = q(req, 'status');
      const from = q(req, 'from');
      const to = q(req, 'to');
      const rows = db.queue
        .filter((t) => (!patientId || t.patient.id === patientId) && (!doctorId || t.doctor.id === doctorId) && (!status || t.status === status))
        .filter((t) => (!from || cmpDmy(t.queue_date, from) >= 0) && (!to || cmpDmy(t.queue_date, to) <= 0))
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
      return okPage(rows.map(withWait), req, 'tokens fetched');
    },
  },
  {
    method: 'GET', pattern: /^\/queue\/tokens\/(\d+)$/, scope: 'clinic', permission: 'queue.view',
    handle: ({ params: [id] }) => {
      const t = db.queue.find((x) => x.id === +id);
      return t ? ok(withWait(t), 'token fetched') : notFound('token');
    },
  },
  {
    method: 'POST', pattern: /^\/queue\/tokens$/, scope: 'clinic', permission: 'queue.manage',
    handle: ({ req }) => {
      const { patient_id, doctor_id, priority = 0 } = body<{ patient_id?: number; doctor_id?: number; priority?: number }>(req);
      const errors: Record<string, string[]> = {};
      if (!patient_id) errors['patient_id'] = ['patient_id is required'];
      if (!doctor_id) errors['doctor_id'] = ['doctor_id is required'];
      if (Object.keys(errors).length) return invalid(errors);
      const res = createToken(patient_id!, doctor_id!, priority);
      if (typeof res === 'string') return res.includes('open token') ? fail(409, 'CONFLICT', res) : invalid({ patient_id: [res] });
      return ok(res, 'token created', 201);
    },
  },
  {
    method: 'POST', pattern: /^\/queue\/call-next$/, scope: 'clinic', permission: 'queue.call_next',
    handle: ({ req }) => {
      const { doctor_id } = body<{ doctor_id: number }>(req);
      const next = db.queue.filter((t) => t.doctor.id === doctor_id && t.queue_date === todayDmy() && t.status === 'waiting').sort(byQueueOrder)[0];
      if (!next) return ok(null, 'queue empty');
      Object.assign(next, { status: 'called', called_at: nowIso(), updated_at: nowIso() });
      syncAppointment(next);
      return ok(next, 'token called');
    },
  },
  {
    method: 'PATCH', pattern: /^\/queue\/tokens\/(\d+)\/status$/, scope: 'clinic', permission: ['queue.manage', 'queue.call_next'],
    handle: ({ req, params: [id] }) => {
      const t = db.queue.find((x) => x.id === +id);
      if (!t) return notFound('token');
      const { status } = body<{ status: QueueStatus }>(req);
      if (!QUEUE_TRANSITIONS[t.status].includes(status)) return invalid({ status: [`cannot move token from ${t.status} to ${status}`] });
      const stamp = nowIso();
      Object.assign(t, {
        status,
        updated_at: stamp,
        ...(status === 'called' && { called_at: stamp }),
        ...(status === 'in_consultation' && { started_at: stamp }),
        ...(status === 'completed' && { completed_at: stamp }),
      });
      syncAppointment(t);
      return ok(t, 'token updated');
    },
  },
  {
    method: 'PATCH', pattern: /^\/queue\/tokens\/(\d+)\/priority$/, scope: 'clinic', permission: 'queue.manage',
    handle: ({ req, params: [id] }) => {
      const t = db.queue.find((x) => x.id === +id);
      if (!t) return notFound('token');
      t.priority = Number(body<{ priority: number }>(req).priority) || 0;
      t.updated_at = nowIso();
      return ok(t, 'priority updated');
    },
  },
  {
    method: 'GET', pattern: /^\/queue\/display$/, scope: 'clinic', permission: 'queue.view',
    handle: ({ req }) => {
      const date = q(req, 'date') || todayDmy();
      const short = (n: string) => {
        const [first, ...rest] = n.trim().split(/\s+/);
        return rest.length ? `${first} ${rest[rest.length - 1][0]}.` : first;
      };
      const onLeave = (id: number) => db.leaves.some((l) => l.doctor_id === id && l.leave_date === date && !l.start_time);
      const panels = db.doctors
        .filter((d) => d.is_active)
        .map((d) => {
          const mine = db.queue.filter((t) => t.doctor.id === d.id && t.queue_date === date);
          const cur = mine.find((t) => t.status === 'in_consultation') ?? mine.filter((t) => t.status === 'called').sort((a, b) => (b.called_at ?? '').localeCompare(a.called_at ?? ''))[0];
          const waiting = mine.filter((t) => t.status === 'waiting').sort(byQueueOrder);
          return {
            doctor: { id: d.id, name: d.name, specialization: d.specialization },
            current: cur ? { token_number: cur.token_number, patient_name: short(cur.patient.full_name), status: cur.status as 'called' | 'in_consultation' } : null,
            next: waiting.slice(0, 3).map((t) => ({ token_number: t.token_number, priority: t.priority })),
            waiting: waiting.length,
            on_leave: onLeave(d.id),
          };
        });
      return ok<QueueDisplay>({ queue_date: date, generated_at: nowIso(), panels }, 'display fetched');
    },
  },
  {
    method: 'GET', pattern: /^\/queue\/counters$/, scope: 'clinic', permission: 'queue.view',
    handle: ({ req }) => {
      const date = q(req, 'date') || todayDmy();
      const day = db.queue.filter((t) => t.queue_date === date);
      const last = (rows: QueueToken[]) => Math.max(0, ...rows.map((t) => t.token_number));
      const rows: QueueCounter[] =
        db.settings.token_reset === 'daily_clinic'
          ? [{ doctor: null, queue_date: date, last_token: last(day), next_token: last(day) + 1 }]
          : db.doctors
              .filter((d) => d.is_active || day.some((t) => t.doctor.id === d.id))
              .map((d) => {
                const n = last(day.filter((t) => t.doctor.id === d.id));
                return { doctor: { id: d.id, name: d.name }, queue_date: date, last_token: n, next_token: n + 1 };
              });
      return ok(rows, 'counters fetched');
    },
  },
  {
    method: 'PATCH', pattern: /^\/queue\/tokens\/(\d+)\/doctor$/, scope: 'clinic', permission: 'queue.manage',
    handle: ({ req, params: [id] }) => {
      const t = db.queue.find((x) => x.id === +id);
      if (!t) return notFound('token');
      const { doctor_id } = body<{ doctor_id?: number }>(req);
      const d = db.doctors.find((x) => x.id === Number(doctor_id) && x.is_active);
      if (!d) return invalid({ doctor_id: ['choose an active doctor'] });
      if (t.status !== 'waiting') return invalid({ doctor_id: ['only a waiting token can move to another doctor'] });
      if (d.id === t.doctor.id) return invalid({ doctor_id: ['token is already with this doctor'] });
      if (db.queue.some((x) => x.patient.id === t.patient.id && x.doctor.id === d.id && x.queue_date === t.queue_date && OPEN.includes(x.status)))
        return fail(409, 'CONFLICT', 'patient already has an open token with this doctor today');
      const sameDay = db.queue.filter((x) => (db.settings.token_reset === 'daily_clinic' || x.doctor.id === d.id) && x.queue_date === t.queue_date);
      t.token_number = Math.max(0, ...sameDay.map((x) => x.token_number)) + 1;
      t.doctor = { id: d.id, name: d.name };
      t.updated_at = nowIso();
      const a = t.appointment_id ? db.appointments.find((x) => x.id === t.appointment_id) : undefined;
      if (a) syncAppointment(t);
      return ok(withWait(t), 'token moved');
    },
  },
];
