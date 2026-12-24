/**
 * In-memory tables for the modules the backend does not have yet (one per contract table).
 * Handlers in ./handlers read and mutate these directly. Everything here is fake sample data.
 */
import {
  Appointment, AppointmentStatus, ClinicSettings, Consultation, Doctor, DoctorLeave, DoctorSchedule,
  Gender, Medicine, Patient, PrescriptionItem, QueueStatus, QueueToken, Vitals,
} from '../models';
import { addDays, addMinutes, cmpDmy, isoOn, nowIso, toIso, todayDmy } from './kit';

const RECEPTION = { id: 22, name: 'Reception One' };
const NURSE = { id: 23, name: 'Nurse One' };
const ADMIN = { id: 21, name: 'Dr. Anil Mehta' };
const CREATED = '2026-11-02T09:17:24';

// ── Doctors ─────────────────────────────────────────────
const doctor = (d: Partial<Doctor> & Pick<Doctor, 'id' | 'name' | 'specialization'>): Doctor => ({
  phone_number: '+9198000000' + String(d.id).padStart(2, '0'),
  email: null,
  qualification: 'MBBS',
  registration_number: `MMC-${100000 + d.id * 1111}`,
  consultation_fee: 500,
  follow_up_fee: 200,
  follow_up_days: 7,
  is_active: true,
  user: null,
  created_at: '2026-12-01T10:00:00',
  updated_at: '2026-12-01T10:00:00',
  ...d,
});

// Ids match the doctors `make seed-demo` creates, so a doctor's real doctor_id finds their sample queue.
const doctors: Doctor[] = [
  doctor({ id: 1, name: 'Dr. Anil Mehta', specialization: 'General Physician', qualification: 'MBBS, MD', registration_number: 'MMC-123456', email: 'mehta@sunrise.in', user: { id: 5, name: 'Dr. Anil Mehta', email: 'anil.mehta@sunrise.test' } }),
  doctor({ id: 2, name: 'Dr. Priya Shah', specialization: 'Paediatrician', qualification: 'MBBS, DCH', consultation_fee: 600, follow_up_fee: 250, email: 'priya@sunrise.in' }),
  doctor({ id: 3, name: 'Dr. R. Iyer', specialization: 'Orthopaedic', qualification: 'MBBS, MS (Ortho)', consultation_fee: 800, follow_up_fee: 300, follow_up_days: 10 }),
  doctor({ id: 4, name: 'Dr. S. Khan', specialization: 'Dermatologist', qualification: 'MBBS, DDVL', is_active: false }),
];

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
let scheduleId = 1;
const schedules: DoctorSchedule[] = doctors.flatMap((d) =>
  [1, 2, 3, 4, 5, 6].flatMap((dow) => {
    const rows: [string, string][] = d.id === 3 ? [['17:00', '20:00']] : dow === 6 ? [['09:00', '13:00']] : [['09:00', '13:00'], ['17:00', '20:00']];
    return rows.map(([start_time, end_time]) => ({
      id: scheduleId++, doctor_id: d.id, day_of_week: dow as DoctorSchedule['day_of_week'], day_name: DAY_NAMES[dow],
      start_time, end_time, slot_minutes: d.id === 3 ? 20 : null, effective_slot_minutes: d.id === 3 ? 20 : 15,
      max_patients: null, is_active: true, created_at: '2026-12-01T10:00:00', updated_at: '2026-12-01T10:00:00',
    }));
  }),
);

const leaves: DoctorLeave[] = [
  { id: 1, doctor_id: 1, leave_date: addDays(todayDmy(), 18), start_time: null, end_time: null, reason: 'Conference', created_at: CREATED, created_by: ADMIN },
  { id: 2, doctor_id: 2, leave_date: addDays(todayDmy(), 3), start_time: '17:00', end_time: '20:00', reason: 'Personal', created_at: CREATED, created_by: ADMIN },
];

// ── Patients ────────────────────────────────────────────
const PEOPLE: [first: string, last: string, age: number, gender: Gender, city: string, blood: Patient['blood_group'], allergies: string | null][] = [
  ['Ravi', 'Kumar', 27, 'male', 'Pune', 'B+', 'Penicillin'], ['Sneha', 'Patil', 34, 'female', 'Pune', 'O+', null],
  ['Amit', 'Joshi', 45, 'male', 'Pune', 'A+', null], ['Kavita', 'Rao', 52, 'female', 'Pimpri', 'AB+', 'Sulfa drugs'],
  ['Rahul', 'Deshmukh', 19, 'male', 'Pune', 'O-', null], ['Meera', 'Iyer', 61, 'female', 'Pune', 'B-', null],
  ['Sanjay', 'Gupta', 38, 'male', 'Hadapsar', 'A-', null], ['Pooja', 'Nair', 29, 'female', 'Pune', 'O+', 'Dust'],
  ['Vikram', 'Singh', 47, 'male', 'Kothrud', 'B+', null], ['Anjali', 'Kulkarni', 8, 'female', 'Pune', 'A+', null],
  ['Farhan', 'Shaikh', 33, 'male', 'Pune', 'O+', null], ['Lata', 'Pawar', 70, 'female', 'Wakad', 'AB-', 'Aspirin'],
  ['Nikhil', 'Jain', 24, 'male', 'Pune', 'B+', null], ['Divya', 'Menon', 41, 'female', 'Baner', 'A+', null],
  ['Arjun', 'Reddy', 36, 'male', 'Pune', 'O+', null], ['Neha', 'Bhosale', 31, 'female', 'Aundh', 'B+', null],
  ['Ishaan', 'Kumar', 4, 'male', 'Pune', 'B+', null], ['Geeta', 'Sharma', 58, 'female', 'Pune', 'O+', null],
];

const patients: Patient[] = PEOPLE.map(([first_name, last_name, age, gender, city, blood_group, allergies], i) => {
  const id = 501 + i;
  const dobYear = new Date().getFullYear() - age;
  return {
    id, patient_code: `P-000${id}`, first_name, last_name, full_name: `${first_name} ${last_name}`, gender,
    date_of_birth: i % 4 === 3 ? null : `${String((i * 7) % 28 + 1).padStart(2, '0')}-${String((i % 12) + 1).padStart(2, '0')}-${dobYear - 1}`,
    age_years: age,
    // Ravi (501) and Ishaan (517) share a family phone (phone is not unique, §C3.1).
    phone_number: id === 517 ? '+919812345678' : `+9198${String(12345678 + i * 4111).slice(0, 8)}`,
    email: i % 3 === 0 ? `${first_name.toLowerCase()}@example.com` : null,
    blood_group, address: `${10 + i}, ${['Shivaji Nagar', 'FC Road', 'Camp', 'Model Colony'][i % 4]}`, city,
    pin_code: `4110${String(i % 50).padStart(2, '0')}`, abha_number: i % 5 === 0 ? `12-3456-7890-${1000 + i}` : null,
    emergency_contact_name: i % 2 === 0 ? `Family of ${first_name}` : null, emergency_contact_phone: i % 2 === 0 ? '+919812300000' : null,
    allergies, notes: null, last_visit_date: null,
    created_at: CREATED, updated_at: CREATED, created_by: RECEPTION,
  };
});
// Patients without DOB still carry age_years (sent at registration).

// ── Medicines ───────────────────────────────────────────
const MEDS: [string, string, Medicine['form'], string, string, string, number][] = [
  ['Paracetamol 650 mg', 'Paracetamol', 'tablet', '650 mg', '650 mg', '1-1-1', 3],
  ['Paracetamol 500 mg', 'Paracetamol', 'tablet', '500 mg', '500 mg', '1-1-1', 3],
  ['Azithromycin 500 mg', 'Azithromycin', 'tablet', '500 mg', '500 mg', '1-0-0', 3],
  ['Amoxicillin 500 mg', 'Amoxicillin', 'capsule', '500 mg', '500 mg', '1-1-1', 5],
  ['Cetirizine 10 mg', 'Cetirizine', 'tablet', '10 mg', '10 mg', '0-0-1', 5],
  ['Pantoprazole 40 mg', 'Pantoprazole', 'tablet', '40 mg', '40 mg', '1-0-0', 7],
  ['Ondansetron 4 mg', 'Ondansetron', 'tablet', '4 mg', '4 mg', 'SOS', 3],
  ['ORS sachet', 'Oral rehydration salts', 'other', '21.8 g', '1 sachet', 'after each loose stool', 3],
  ['Ibuprofen 400 mg', 'Ibuprofen', 'tablet', '400 mg', '400 mg', '1-0-1', 3],
  ['Metformin 500 mg', 'Metformin', 'tablet', '500 mg', '500 mg', '1-0-1', 30],
  ['Amlodipine 5 mg', 'Amlodipine', 'tablet', '5 mg', '5 mg', '1-0-0', 30],
  ['Salbutamol inhaler', 'Salbutamol', 'inhaler', '100 mcg', '2 puffs', 'SOS', 30],
  ['Paracetamol syrup 250 mg/5 ml', 'Paracetamol', 'syrup', '250 mg/5 ml', '5 ml', '1-1-1', 3],
  ['Cough syrup (Dextromethorphan)', 'Dextromethorphan', 'syrup', '10 mg/5 ml', '10 ml', '1-1-1', 5],
  ['Vitamin D3 60000 IU', 'Cholecalciferol', 'capsule', '60000 IU', '1 cap', 'weekly', 56],
  ['Diclofenac gel', 'Diclofenac', 'ointment', '1%', 'apply locally', '1-1-1', 7],
  ['Ciprofloxacin eye drops', 'Ciprofloxacin', 'drops', '0.3%', '1 drop', '1-1-1-1', 5],
  ['Montelukast 10 mg', 'Montelukast', 'tablet', '10 mg', '10 mg', '0-0-1', 14],
  ['Calcium + D3', 'Calcium carbonate', 'tablet', '500 mg', '1 tab', '0-1-0', 30],
  ['Old cough mixture', 'Mixed', 'syrup', '—', '10 ml', '1-1-1', 5],
];
const medicines: Medicine[] = MEDS.map(([name, generic_name, form, strength, default_dosage, default_frequency, default_duration_days], i) => ({
  id: 11 + i, name, generic_name, form, strength, default_dosage, default_frequency, default_duration_days,
  is_active: i !== MEDS.length - 1, created_at: '2026-12-01T10:00:00', updated_at: '2026-12-01T10:00:00',
}));

// ── Consultations, queue, appointments ──────────────────
const consultations: Consultation[] = [];
const queue: QueueToken[] = [];
const appointments: Appointment[] = [];
let rxId = 1;

const DIAGNOSES = [
  { complaint: 'Fever, body ache', diagnosis: 'Viral fever', advice: 'Plenty of fluids, rest', meds: [11, 15] },
  { complaint: 'Cough and cold', diagnosis: 'Upper respiratory tract infection', advice: 'Steam inhalation twice a day', meds: [15, 24] },
  { complaint: 'Acidity, burning after meals', diagnosis: 'Gastritis', advice: 'Avoid spicy food, small meals', meds: [16] },
  { complaint: 'Knee pain for 2 weeks', diagnosis: 'Osteoarthritis knee (early)', advice: 'Weight reduction, knee exercises', meds: [19, 26] },
  { complaint: 'Loose motions since morning', diagnosis: 'Acute gastroenteritis', advice: 'ORS after each stool, light diet', meds: [17, 18] },
  { complaint: 'BP follow-up', diagnosis: 'Essential hypertension – controlled', advice: 'Low salt diet, walk 30 min daily', meds: [21] },
];

const patientById = (id: number) => patients.find((p) => p.id === id)!;
const doctorById = (id: number) => doctors.find((d) => d.id === id)!;

function rxFor(medIds: number[]): PrescriptionItem[] {
  return medIds.map((mid, i) => {
    const m = medicines.find((x) => x.id === mid)!;
    return {
      id: rxId++, medicine_id: m.id, medicine_name: m.name, dosage: m.default_dosage, frequency: m.default_frequency,
      duration_days: m.default_duration_days, timing: m.form === 'tablet' || m.form === 'capsule' ? 'after food' : null,
      instructions: m.default_frequency === 'SOS' ? 'Only if needed' : null, sort_order: i + 1,
    };
  });
}

function vitalsFor(seed: number, at: string): Vitals {
  const h = 150 + (seed * 7) % 30;
  const w = 50 + (seed * 11) % 35;
  return {
    height_cm: h, weight_kg: w, bmi: Math.round((w / (h / 100) ** 2) * 10) / 10,
    temperature_c: 36.6 + ((seed * 3) % 20) / 10, pulse_bpm: 70 + (seed * 5) % 30, bp_systolic: 112 + (seed * 3) % 30,
    bp_diastolic: 72 + (seed * 2) % 14, spo2_percent: 95 + (seed % 5), respiratory_rate: 14 + (seed % 6),
    recorded_by: NURSE, recorded_at: at,
  };
}

function addConsultation(opts: {
  patientId: number; doctorId: number; date: string; time: string; status: Consultation['status'];
  dx: number; token?: QueueToken; appointment?: Appointment; followUp?: boolean;
}): Consultation {
  const p = patientById(opts.patientId);
  const d = doctorById(opts.doctorId);
  const dx = DIAGNOSES[opts.dx % DIAGNOSES.length];
  const started = isoOn(opts.date, opts.time);
  const done = opts.status === 'completed';
  const c: Consultation = {
    id: 7001 + consultations.length,
    visit_date: opts.date,
    status: opts.status,
    chief_complaint: dx.complaint,
    history: done ? '3 days, no travel history' : null,
    examination: done ? 'Throat congested, chest clear' : null,
    diagnosis: done ? dx.diagnosis : null,
    advice: done ? dx.advice : null,
    follow_up_date: done && opts.followUp ? addDays(opts.date, 7) : null,
    fee: opts.appointment?.type === 'follow_up' ? d.follow_up_fee : d.consultation_fee,
    completed_at: done ? isoOn(opts.date, addMinutes(opts.time, 12)) : null,
    patient: { id: p.id, patient_code: p.patient_code, full_name: p.full_name, age_years: p.age_years, gender: p.gender, allergies: p.allergies },
    doctor: { id: d.id, name: d.name, qualification: d.qualification, registration_number: d.registration_number },
    queue_token: opts.token ? { id: opts.token.id, token_number: opts.token.token_number, queue_date: opts.token.queue_date } : null,
    appointment: opts.appointment ? { id: opts.appointment.id, type: opts.appointment.type } : null,
    vitals: vitalsFor(p.id + consultations.length, isoOn(opts.date, addMinutes(opts.time, -5))),
    prescription_items: done ? rxFor(dx.meds) : [],
    created_at: started, updated_at: started, created_by: { id: 21, name: d.name.replace('Dr. ', '') },
  };
  consultations.push(c);
  if (done && (!p.last_visit_date || cmpDmy(p.last_visit_date, opts.date) < 0)) p.last_visit_date = opts.date;
  return c;
}

function addAppointment(a: Partial<Appointment> & { patientId: number; doctorId: number; date: string; time: string | null; status: AppointmentStatus }): Appointment {
  const p = patientById(a.patientId);
  const d = doctorById(a.doctorId);
  const appt: Appointment = {
    id: 900 + appointments.length,
    appointment_date: a.date,
    start_time: a.time,
    end_time: a.time ? addMinutes(a.time, d.id === 3 ? 20 : 15) : null,
    type: a.type ?? 'new_visit',
    source: a.source ?? 'phone',
    status: a.status,
    reason: a.reason ?? null,
    cancel_reason: a.status === 'cancelled' ? 'Patient requested' : null,
    patient: { id: p.id, patient_code: p.patient_code, full_name: p.full_name, phone_number: p.phone_number },
    doctor: { id: d.id, name: d.name },
    queue_token: null,
    created_at: CREATED, updated_at: CREATED, created_by: RECEPTION,
  };
  appointments.push(appt);
  return appt;
}

// Past visits (patient history), oldest first.
const today = todayDmy();
[
  [501, 1, -60, 0], [501, 1, -21, 1], [502, 1, -40, 2], [503, 3, -30, 3], [503, 3, -12, 3], [504, 1, -90, 5],
  [504, 1, -30, 5], [506, 1, -14, 5], [510, 2, -9, 1], [517, 2, -5, 0], [512, 1, -45, 5], [508, 1, -3, 4],
].forEach(([pid, did, offset, dx], i) => {
  const date = addDays(today, offset);
  const appt = i % 2 === 0 ? addAppointment({ patientId: pid, doctorId: did, date, time: '10:00', status: 'completed', type: i % 4 === 0 ? 'follow_up' : 'new_visit' }) : undefined;
  addConsultation({ patientId: pid, doctorId: did, date, time: '10:05', status: 'completed', dx, appointment: appt, followUp: i % 3 === 0 });
});

/** Today's queue: opened ~2.5 h ago so wait times look real. */
const opened = Date.now() - 150 * 60_000;
const at = (min: number) => toIso(new Date(opened + min * 60_000));

const TODAY_QUEUE: { doctor: number; patients: number[]; statuses: QueueStatus[]; gap: number }[] = [
  {
    doctor: 1,
    patients: [501, 502, 503, 504, 505, 506, 507, 508, 509, 510, 511, 512, 513, 514, 515, 516],
    statuses: ['completed', 'completed', 'completed', 'completed', 'completed', 'skipped', 'completed', 'in_consultation', 'waiting', 'waiting', 'waiting', 'waiting', 'waiting', 'waiting', 'cancelled', 'waiting'],
    gap: 9,
  },
  { doctor: 2, patients: [517, 510, 505, 502, 518, 514], statuses: ['completed', 'completed', 'called', 'waiting', 'waiting', 'waiting'], gap: 22 },
];

let tokenId = 3001;
for (const block of TODAY_QUEUE) {
  block.patients.forEach((pid, i) => {
    const status = block.statuses[i];
    const p = patientById(pid);
    const d = doctorById(block.doctor);
    const checkIn = i * block.gap;
    const fromAppt = i % 3 === 0;
    const appt = fromAppt
      ? addAppointment({
          patientId: pid, doctorId: d.id, date: today, time: at(checkIn - 5).slice(11, 16), source: 'phone',
          status: status === 'waiting' || status === 'called' || status === 'skipped' ? 'checked_in' : status === 'in_consultation' ? 'in_consultation' : status === 'cancelled' ? 'cancelled' : 'completed',
        })
      : undefined;
    const started = status === 'completed' || status === 'in_consultation';
    const token: QueueToken = {
      id: tokenId++, queue_date: today, token_number: i + 1, priority: block.doctor === 1 && i === 12 ? 10 : 0, status,
      patient: { id: p.id, patient_code: p.patient_code, full_name: p.full_name, age_years: p.age_years, gender: p.gender },
      doctor: { id: d.id, name: d.name }, appointment_id: appt?.id ?? null, consultation_id: null,
      checked_in_at: at(checkIn), called_at: started || status === 'skipped' || status === 'called' ? at(checkIn + 15) : null,
      started_at: started ? at(checkIn + 17) : null, completed_at: status === 'completed' ? at(checkIn + 29) : null,
      wait_minutes: started ? 17 : 0, created_at: at(checkIn), updated_at: at(checkIn),
    };
    if (appt) appt.queue_token = { id: token.id, token_number: token.token_number, status: token.status };
    if (started) {
      const c = addConsultation({
        patientId: pid, doctorId: d.id, date: today, time: at(checkIn + 17).slice(11, 16),
        status: status === 'completed' ? 'completed' : 'draft', dx: pid + i, token, appointment: appt, followUp: i % 2 === 0,
      });
      token.consultation_id = c.id;
    }
    queue.push(token);
  });
}

// Upcoming bookings: later today and the next days.
[
  [517, 1, 0, '17:00', 'follow_up'], [518, 1, 0, '17:15', 'new_visit'], [503, 3, 0, '17:20', 'follow_up'], [506, 2, 0, '17:30', 'new_visit'],
  [501, 1, 1, '09:15', 'follow_up'], [504, 1, 1, '09:30', 'follow_up'], [512, 1, 1, '10:00', 'new_visit'], [510, 2, 1, '11:00', 'follow_up'],
  [507, 3, 2, '17:40', 'new_visit'], [509, 1, 2, '09:00', 'new_visit'], [515, 2, 3, '10:15', 'new_visit'], [516, 1, 5, '18:00', 'new_visit'],
].forEach(([pid, did, offset, time, type], i) =>
  addAppointment({
    patientId: pid as number, doctorId: did as number, date: addDays(today, offset as number), time: time as string,
    type: type as Appointment['type'], source: i % 4 === 0 ? 'online' : 'phone', status: 'booked',
    reason: ['Fever', 'Review reports', 'Knee pain', 'Vaccination', null][i % 5],
  }),
);
// A cancelled and a no-show from yesterday.
addAppointment({ patientId: 513, doctorId: 1, date: addDays(today, -1), time: '11:00', status: 'no_show' });
addAppointment({ patientId: 514, doctorId: 2, date: addDays(today, -1), time: '12:00', status: 'cancelled' });

const settings: ClinicSettings = {
  patient_code_prefix: 'P-',
  default_slot_minutes: 15,
  token_reset: 'daily_per_doctor',
  allow_online_booking: false,
  prescription_header: 'Sunrise Clinic\n12, MG Road, Pune 411001\nPh: +91 98123 45678',
  prescription_footer: 'Valid for 30 days. Not for medico-legal use.',
  updated_at: CREATED,
  updated_by: ADMIN,
};

const seeded = {
  doctors,
  schedules,
  leaves,
  patients,
  appointments,
  queue,
  consultations,
  medicines,
  settings,
  /** Bumped by POST /patients for the next code. */
  nextPatientId: 501 + patients.length,
  touched: nowIso(),
};

// ── Persistence (dev only) ──────────────────────────────
// Keeps changes across reloads and new tabs (e.g. the print view). Seeds are date-relative,
// so saved data from another day is dropped. Clear by removing the key from localStorage.
const STORAGE_KEY = 'mock.db.v2';
const canStore = typeof localStorage !== 'undefined';

function restore(): typeof seeded {
  if (!canStore) return seeded;
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as { day: string; data: typeof seeded } | null;
    return saved?.day === todayDmy() ? { ...seeded, ...saved.data } : seeded;
  } catch {
    return seeded;
  }
}

export const db = restore();

/** Called by the mock interceptor after every write. */
export function persistMockDb(): void {
  if (canStore) localStorage.setItem(STORAGE_KEY, JSON.stringify({ day: todayDmy(), data: db }));
}
