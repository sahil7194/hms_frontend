import { Medicine, MedicineForm, MedicineInput } from '../../models';
import { MockRoute, body, fail, invalid, nextId, notFound, nowIso, ok, okPage, q } from '../kit';
import { db } from '../store';

/** C7 Medicines. */

const FORMS: MedicineForm[] = ['tablet', 'capsule', 'syrup', 'injection', 'ointment', 'drops', 'inhaler', 'other'];

const clean = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

function validate(b: Partial<MedicineInput>): Record<string, string[]> {
  const e: Record<string, string[]> = {};
  if (!clean(b.name)) e['name'] = ['name is required'];
  else if (b.name!.trim().length > 150) e['name'] = ['name must be at most 150 characters'];
  if (!b.form || !FORMS.includes(b.form)) e['form'] = ['form must be one of ' + FORMS.join(', ')];
  const d = b.default_duration_days;
  if (d != null && (!Number.isInteger(Number(d)) || Number(d) < 1 || Number(d) > 365)) e['default_duration_days'] = ['must be between 1 and 365'];
  return e;
}

const nameTaken = (name: string, exceptId?: number) =>
  db.medicines.some((m) => m.id !== exceptId && m.name.trim().toLowerCase() === name.trim().toLowerCase());

function apply(m: Medicine, b: Partial<MedicineInput>): void {
  m.name = b.name!.trim();
  m.generic_name = clean(b.generic_name);
  m.form = b.form!;
  m.strength = clean(b.strength);
  m.default_dosage = clean(b.default_dosage);
  m.default_frequency = clean(b.default_frequency);
  m.default_duration_days = b.default_duration_days == null || (b.default_duration_days as unknown) === '' ? null : Number(b.default_duration_days);
  if (b.is_active !== undefined) m.is_active = !!b.is_active;
  m.updated_at = nowIso();
}

export const MEDICINE_MOCKS: MockRoute[] = [
  {
    method: 'GET', pattern: /^\/medicines$/, scope: 'clinic', permission: 'medicine.view',
    handle: ({ req }) => {
      const s = q(req, 'search').trim().toLowerCase();
      const active = q(req, 'is_active');
      const form = q(req, 'form');
      const rows = db.medicines
        .filter((m) => !s || m.name.toLowerCase().includes(s) || (m.generic_name ?? '').toLowerCase().includes(s))
        .filter((m) => !active || String(m.is_active) === active)
        .filter((m) => !form || m.form === form)
        // Prefix matches first (autocomplete), then alphabetical.
        .sort((a, b) => Number(!a.name.toLowerCase().startsWith(s)) - Number(!b.name.toLowerCase().startsWith(s)) || a.name.localeCompare(b.name));
      return okPage(rows, req, 'medicines fetched', 10);
    },
  },
  {
    method: 'GET', pattern: /^\/medicines\/(\d+)$/, scope: 'clinic', permission: 'medicine.view',
    handle: ({ params: [id] }) => {
      const m = db.medicines.find((x) => x.id === +id);
      return m ? ok(m, 'medicine fetched') : notFound('medicine');
    },
  },
  {
    method: 'POST', pattern: /^\/medicines$/, scope: 'clinic', permission: 'medicine.create',
    handle: ({ req }) => {
      const b = body<Partial<MedicineInput>>(req);
      const e = validate(b);
      if (Object.keys(e).length) return invalid(e);
      if (nameTaken(b.name!)) return fail(409, 'CONFLICT', 'medicine name already exists', { name: ['a medicine with this name already exists'] });
      const stamp = nowIso();
      const m = { id: nextId(db.medicines, 11), is_active: true, created_at: stamp } as Medicine;
      apply(m, { ...b, is_active: b.is_active ?? true });
      db.medicines.push(m);
      return ok(m, 'medicine created', 201);
    },
  },
  {
    method: 'PUT', pattern: /^\/medicines\/(\d+)$/, scope: 'clinic', permission: 'medicine.update',
    handle: ({ req, params: [id] }) => {
      const m = db.medicines.find((x) => x.id === +id);
      if (!m) return notFound('medicine');
      const b = body<Partial<MedicineInput>>(req);
      const e = validate(b);
      if (Object.keys(e).length) return invalid(e);
      if (nameTaken(b.name!, m.id)) return fail(409, 'CONFLICT', 'medicine name already exists', { name: ['a medicine with this name already exists'] });
      apply(m, b);
      return ok(m, 'medicine updated');
    },
  },
  {
    method: 'DELETE', pattern: /^\/medicines\/(\d+)$/, scope: 'clinic', permission: 'medicine.update',
    handle: ({ params: [id] }) => {
      const m = db.medicines.find((x) => x.id === +id);
      if (!m) return notFound('medicine');
      m.is_active = false;
      m.updated_at = nowIso();
      return ok(m, 'medicine deactivated');
    },
  },
];
