import { MockRoute, body, fail, invalid, nextId, notFound, nowIso, ok, okPage, q } from '../kit';
import { CLINIC_PERMISSIONS } from '../mock-db';
import { db, keep } from '../store';
import { currentSubOf } from '../billing-store';
import { allUsers, createReset, registerDirectory, revokeAll, sessionsOf, setPassword } from '../identity';
import type { ClinicUser, PermissionGroup, Role, RoleInput, UserInput } from '../../../features/clinic/users/user.models';

/** A2 Users + A3 Roles & permissions (clinic scope). Saved across reloads with keep(); cleared by "Reset demo data". */

const CLINIC = { id: 3, name: 'Sunrise Clinic' };
const CREATED = '2026-11-02T09:17:24';
const E164 = /^\+[1-9]\d{7,14}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ── Permissions (§D2): id = position in the seed list, module = code prefix ──
const PERMISSIONS = CLINIC_PERMISSIONS.map((code, i) => ({ id: i + 1, code, module: code.split('.')[0] }));
const NOUN: Record<string, string> = {
  user: 'users', role: 'roles', settings: 'clinic settings', billing: 'subscription & invoices', doctor: 'doctors', patient: 'patients',
  appointment: 'appointments', queue: 'queue', consultation: 'consultations', vitals: 'vitals', medicine: 'medicines',
};
const SPECIAL: Record<string, string> = {
  'patient.create': 'Register patients', 'doctor.schedule': 'Manage doctor schedules', 'doctor.leave': 'Manage doctor leaves',
  'queue.manage': 'Manage queue tokens', 'queue.call_next': 'Call next token', 'vitals.record': 'Record vitals',
};
const VERB: Record<string, string> = { view: 'View', create: 'Create', update: 'Edit', delete: 'Delete', cancel: 'Cancel' };
const describe = (code: string) => {
  const [mod, act] = code.split('.');
  return SPECIAL[code] ?? `${VERB[act] ?? act} ${NOUN[mod] ?? mod}`;
};
const permIds = (codes: string[]) => PERMISSIONS.filter((p) => codes.includes(p.code)).map((p) => p.id);
const byPrefix = (...prefixes: string[]) => CLINIC_PERMISSIONS.filter((c) => prefixes.some((p) => c.startsWith(p)));

// ── Roles (§A3.2) ──
interface RoleRow {
  id: number;
  code: string;
  name: string;
  description: string | null;
  is_system: boolean;
  permission_ids: number[];
  created_at: string;
  updated_at: string;
}

const role = (id: number, code: string, name: string, description: string, codes: string[], is_system = true): RoleRow => ({
  id, code, name, description, is_system, permission_ids: permIds(codes), created_at: CREATED, updated_at: CREATED,
});

const roles = keep<RoleRow[]>('clinic-roles', [
  role(11, 'clinic_admin', 'Clinic Admin', 'Full access to the clinic', CLINIC_PERMISSIONS),
  role(12, 'doctor', 'Doctor', 'Consultations and own queue', [
    'patient.view', 'appointment.view', 'queue.view', 'queue.call_next', ...byPrefix('consultation.'), 'vitals.record', 'medicine.view', 'medicine.create',
  ]),
  role(13, 'receptionist', 'Receptionist', 'Front desk: patients, appointments, queue', [
    'patient.view', 'patient.create', 'patient.update', ...byPrefix('appointment.'), 'queue.view', 'queue.manage', 'doctor.view',
  ]),
  role(14, 'nurse', 'Nurse', 'Vitals and queue', ['patient.view', 'queue.view', 'vitals.record', 'consultation.view']),
  role(15, 'accounts', 'Accounts', 'Billing and clinic profile', ['billing.view', 'settings.view'], false),
  role(16, 'senior_nurse', 'Senior Nurse', 'Vitals + queue', ['patient.view', 'patient.update', 'queue.view', 'queue.manage', 'vitals.record', 'consultation.view'], false),
]);

// ── Users (§A2.2) — never holds password hashes ──
interface UserRow {
  id: number;
  name: string;
  email: string;
  phone_number: string | null;
  is_active: boolean;
  last_login_at: string | null;
  role_ids: number[];
  /** Linked doctor profile id (doctors.user_id). */
  doctor_id: number | null;
  created_at: string;
  updated_at: string;
  deleted: boolean;
}

const user = (u: Omit<UserRow, 'created_at' | 'updated_at' | 'deleted'>): UserRow => ({ ...u, created_at: CREATED, updated_at: CREATED, deleted: false });

const users = keep<UserRow[]>('clinic-users', [
  user({ id: 21, name: 'Dr. Anil Mehta', email: 'anil.mehta@sunrise.test', phone_number: '+919812345601', is_active: true, last_login_at: '2026-12-06T09:02:11', role_ids: [11, 12], doctor_id: 4 }),
  user({ id: 22, name: 'Reception One', email: 'reception@sunrise.test', phone_number: '+919812345602', is_active: true, last_login_at: '2026-12-06T09:00:40', role_ids: [13], doctor_id: null }),
  user({ id: 23, name: 'Nurse One', email: 'nurse1@sunrise.test', phone_number: '+919812345603', is_active: true, last_login_at: '2026-12-06T08:40:05', role_ids: [14, 16], doctor_id: null }),
  user({ id: 24, name: 'Dr. Priya Shah', email: 'priya.shah@sunrise.test', phone_number: '+919812345604', is_active: true, last_login_at: '2026-12-06T08:55:30', role_ids: [12], doctor_id: 5 }),
  user({ id: 25, name: 'Reception Two', email: 'frontdesk@sunrise.test', phone_number: '+919812345605', is_active: false, last_login_at: '2026-10-14T16:45:00', role_ids: [13], doctor_id: null }),
  user({ id: 26, name: 'Accounts Desk', email: 'accounts@sunrise.test', phone_number: null, is_active: true, last_login_at: '2026-12-01T11:20:00', role_ids: [15], doctor_id: null }),
]);

/** Active (non-deleted) clinic users — read by billing.mock.ts for plan usage. */
export const activeUserCount = () => users.filter((u) => !u.deleted && u.is_active).length;

/** Plan limit from the clinic's current subscription snapshot (null = unlimited). */
const maxUsers = () => currentSubOf(CLINIC.id)?.max_users ?? Infinity;

const toRoleRef = (r: RoleRow) => ({ id: r.id, code: r.code, name: r.name });

const toUser = (u: UserRow): ClinicUser => {
  const d = u.doctor_id ? db.doctors.find((x) => x.id === u.doctor_id) : db.doctors.find((x) => x.user?.id === u.id);
  return {
    id: u.id, name: u.name, email: u.email, phone_number: u.phone_number, is_active: u.is_active, last_login_at: u.last_login_at,
    created_at: u.created_at, updated_at: u.updated_at, clinic: CLINIC,
    roles: roles.filter((r) => u.role_ids.includes(r.id)).map(toRoleRef),
    doctor: d ? { id: d.id, name: d.name } : null,
  };
};

const live = () => users.filter((u) => !u.deleted);

const toRole = (r: RoleRow): Role => ({
  id: r.id, code: r.code, name: r.name, description: r.description, is_system: r.is_system,
  users_count: live().filter((u) => u.role_ids.includes(r.id)).length,
  permissions: PERMISSIONS.filter((p) => r.permission_ids.includes(p.id)).map(({ id, code }) => ({ id, code })),
  created_at: r.created_at, updated_at: r.updated_at,
});

// Sign-in reads these rows, so role, status and deletion changes apply at the next login / refresh.
registerDirectory({
  all: () =>
    live().map((u) => {
      const rs = roles.filter((r) => u.role_ids.includes(r.id));
      const d = u.doctor_id ? db.doctors.find((x) => x.id === u.doctor_id) : db.doctors.find((x) => x.user?.id === u.id);
      return {
        id: u.id, name: u.name, email: u.email, phone_number: u.phone_number, is_active: u.is_active, last_login_at: u.last_login_at,
        created_at: u.created_at, updated_at: u.updated_at, clinic_id: CLINIC.id, roles: rs.map(toRoleRef),
        permissions: PERMISSIONS.filter((p) => rs.some((r) => r.permission_ids.includes(p.id))).map((p) => p.code),
        doctor_id: d?.id ?? null,
      };
    }),
  touchLogin: (id, at) => {
    const u = users.find((x) => x.id === id);
    if (u) u.last_login_at = at;
  },
  setActive: (id, active) => {
    const u = users.find((x) => x.id === id);
    if (u) Object.assign(u, { is_active: active, updated_at: nowIso() });
  },
});

const findUser = (id: string) => live().find((u) => u.id === Number(id));
const findRole = (id: string) => roles.find((r) => r.id === Number(id));
const isAdminRole = (id: number) => roles.find((r) => r.id === id)?.code === 'clinic_admin';
/** Would the clinic be left without an active clinic_admin if `u` became `next`? */
const losesLastAdmin = (u: UserRow, next: { is_active: boolean; role_ids: number[] } | null) => {
  const remaining = live().filter((x) => x.id !== u.id && x.is_active && x.role_ids.some(isAdminRole)).length;
  const stillAdmin = next !== null && next.is_active && next.role_ids.some(isAdminRole);
  return u.is_active && u.role_ids.some(isAdminRole) && !stillAdmin && remaining === 0;
};

function validateUser(b: UserInput, creating: boolean, selfId: number | null): Record<string, string[]> | 'duplicate' | null {
  const errors: Record<string, string[]> = {};
  const name = (b.name ?? '').trim();
  if (!name) errors['name'] = ['name is required'];
  else if (name.length > 150) errors['name'] = ['name must be at most 150 characters'];
  if (!b.email?.trim()) errors['email'] = ['email is required'];
  else if (!EMAIL.test(b.email.trim())) errors['email'] = ['email must be a valid email address'];
  if (b.phone_number && !E164.test(b.phone_number)) errors['phone_number'] = ['phone_number must be in E.164 format, e.g. +919812345678'];
  if (creating && !b.password) errors['password'] = ['password is required'];
  else if (b.password && b.password.length < 8) errors['password'] = ['password must be at least 8 characters'];
  const ids = b.role_ids ?? [];
  if (!ids.length) errors['role_ids'] = ['select at least one role'];
  else if (ids.some((id) => !roles.some((r) => r.id === id))) errors['role_ids'] = ['role does not belong to this clinic'];
  if (Object.keys(errors).length) return errors;
  const email = b.email.trim().toLowerCase();
  if (live().some((u) => u.id !== selfId && u.email.toLowerCase() === email)) return 'duplicate';
  if (b.phone_number && live().some((u) => u.id !== selfId && u.phone_number === b.phone_number)) {
    return { phone_number: ['phone_number already exists'] };
  }
  return null;
}

const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

function validateRole(b: Partial<RoleInput> & { permission_codes?: string[] }, current: RoleRow | null): Record<string, string[]> | null {
  const errors: Record<string, string[]> = {};
  if (!current?.is_system) {
    if (!b.name?.trim()) errors['name'] = ['name is required'];
    const code = b.code ?? '';
    if (!code) errors['code'] = ['code is required'];
    else if (!/^[a-z][a-z0-9_]{1,49}$/.test(code)) errors['code'] = ['code must be lower snake_case'];
    else if (roles.some((r) => r.id !== current?.id && r.code === code)) errors['code'] = ['code already exists'];
  }
  const ids = b.permission_ids ?? [];
  if (ids.some((id) => !PERMISSIONS.some((p) => p.id === id))) errors['permission_ids'] = ['permission scope does not match the role'];
  return Object.keys(errors).length ? errors : null;
}

/** Accepts permission_ids (contract) or permission_codes. */
const idsFrom = (b: Partial<RoleInput> & { permission_codes?: string[] }) =>
  b.permission_ids ?? (b.permission_codes ? permIds(b.permission_codes) : undefined);

export const USER_MOCKS: MockRoute[] = [
  // ── Users ──
  {
    method: 'GET', pattern: /^\/users$/, scope: 'clinic', permission: 'user.view',
    handle: ({ req }) => {
      const s = q(req, 'search').toLowerCase();
      const active = q(req, 'is_active');
      const roleId = Number(q(req, 'role_id')) || null;
      const rows = live()
        .filter((u) => !s || [u.name, u.email, u.phone_number ?? ''].some((v) => v.toLowerCase().includes(s)))
        .filter((u) => !active || String(u.is_active) === active)
        .filter((u) => !roleId || u.role_ids.includes(roleId))
        .sort((a, b) => a.name.replace(/^Dr\.\s*/, '').localeCompare(b.name.replace(/^Dr\.\s*/, '')))
        .map(toUser);
      return okPage(rows, req, 'users fetched');
    },
  },
  {
    method: 'GET', pattern: /^\/users\/(\d+)$/, scope: 'clinic', permission: 'user.view',
    handle: ({ params }) => {
      const u = findUser(params[0]);
      return u ? ok(toUser(u), 'user fetched') : notFound('user');
    },
  },
  {
    method: 'POST', pattern: /^\/users$/, scope: 'clinic', permission: 'user.create',
    handle: ({ req }) => {
      const b = body<UserInput>(req);
      const err = validateUser(b, true, null);
      if (err === 'duplicate') return fail(409, 'CONFLICT', 'email already exists', { email: ['email already exists'] });
      if (err) return invalid(err);
      if ((b.is_active ?? true) && activeUserCount() >= maxUsers()) {
        return fail(409, 'PLAN_LIMIT_REACHED', `your plan allows ${maxUsers()} users. Deactivate a user or upgrade the plan`);
      }
      const now = nowIso();
      const row: UserRow = {
        id: Math.max(...allUsers().map((x) => x.id)) + 1, name: b.name.trim(), email: b.email.trim(), phone_number: b.phone_number || null, is_active: b.is_active ?? true,
        last_login_at: null, role_ids: [...new Set(b.role_ids)], doctor_id: null, created_at: now, updated_at: now, deleted: false,
      };
      users.push(row);
      setPassword(row.id, b.password!);
      return ok(toUser(row), 'user created', 201);
    },
  },
  {
    method: 'PUT', pattern: /^\/users\/(\d+)$/, scope: 'clinic', permission: 'user.update',
    handle: ({ req, params }) => {
      const u = findUser(params[0]);
      if (!u) return notFound('user');
      const b = body<UserInput>(req);
      const err = validateUser(b, false, u.id);
      if (err === 'duplicate') return fail(409, 'CONFLICT', 'email already exists', { email: ['email already exists'] });
      if (err) return invalid(err);
      const is_active = b.is_active ?? u.is_active;
      if (losesLastAdmin(u, { is_active, role_ids: b.role_ids })) return invalid({ role_ids: ['the clinic must keep at least one active clinic admin'] });
      if (is_active && !u.is_active && activeUserCount() >= maxUsers()) {
        return fail(409, 'PLAN_LIMIT_REACHED', `your plan allows ${maxUsers()} active users`);
      }
      Object.assign(u, { name: b.name.trim(), email: b.email.trim(), phone_number: b.phone_number || null, is_active, role_ids: [...new Set(b.role_ids)], updated_at: nowIso() });
      if (b.password) setPassword(u.id, b.password);
      if (!is_active) revokeAll(u.id);
      return ok(toUser(u), 'user updated');
    },
  },
  {
    method: 'PATCH', pattern: /^\/users\/(\d+)\/status$/, scope: 'clinic', permission: 'user.update',
    handle: ({ req, params, user: me }) => {
      const u = findUser(params[0]);
      if (!u) return notFound('user');
      const { is_active } = body<{ is_active: boolean }>(req);
      if (typeof is_active !== 'boolean') return invalid({ is_active: ['is_active is required'] });
      if (!is_active && me?.id === u.id) return fail(422, 'VALIDATION_ERROR', 'you cannot deactivate yourself');
      if (losesLastAdmin(u, { is_active, role_ids: u.role_ids })) return fail(422, 'VALIDATION_ERROR', 'the clinic must keep at least one active clinic admin');
      if (is_active && !u.is_active && activeUserCount() >= maxUsers()) {
        return fail(409, 'PLAN_LIMIT_REACHED', `your plan allows ${maxUsers()} active users`);
      }
      Object.assign(u, { is_active, updated_at: nowIso() });
      if (!is_active) revokeAll(u.id);
      return ok(toUser(u), is_active ? 'user activated' : 'user deactivated');
    },
  },
  {
    method: 'DELETE', pattern: /^\/users\/(\d+)$/, scope: 'clinic', permission: 'user.delete',
    handle: ({ params, user: me }) => {
      const u = findUser(params[0]);
      if (!u) return notFound('user');
      if (me?.id === u.id) return fail(422, 'VALIDATION_ERROR', 'you cannot delete yourself');
      if (losesLastAdmin(u, null)) return fail(422, 'VALIDATION_ERROR', 'the clinic must keep at least one active clinic admin');
      u.deleted = true;
      revokeAll(u.id);
      db.doctors.filter((d) => d.user?.id === u.id).forEach((d) => (d.user = null));
      return ok(null, 'user deleted');
    },
  },
  {
    method: 'GET', pattern: /^\/users\/(\d+)\/roles$/, scope: 'clinic', permission: 'user.view',
    handle: ({ params }) => {
      const u = findUser(params[0]);
      if (!u) return notFound('user');
      return ok({ user_id: u.id, roles: roles.filter((r) => u.role_ids.includes(r.id)).map((r) => ({ ...toRoleRef(r), assigned_at: u.updated_at, assigned_by: { id: 21, name: 'Dr. Anil Mehta' } })) }, 'roles fetched');
    },
  },
  {
    method: 'PUT', pattern: /^\/users\/(\d+)\/roles$/, scope: 'clinic', permission: 'user.update',
    handle: ({ req, params, user: me }) => {
      const u = findUser(params[0]);
      if (!u) return notFound('user');
      const ids = body<{ role_ids: number[] }>(req).role_ids ?? [];
      if (!ids.length) return invalid({ role_ids: ['select at least one role'] });
      if (ids.some((id) => !roles.some((r) => r.id === id))) return invalid({ role_ids: ['role does not belong to this clinic'] });
      if (losesLastAdmin(u, { is_active: u.is_active, role_ids: ids })) return invalid({ role_ids: ['the clinic must keep at least one active clinic admin'] });
      u.role_ids = [...new Set(ids)];
      u.updated_at = nowIso();
      const by = { id: me?.id ?? 0, name: me?.name ?? 'System' };
      return ok({ user_id: u.id, roles: roles.filter((r) => u.role_ids.includes(r.id)).map((r) => ({ ...toRoleRef(r), assigned_at: u.updated_at, assigned_by: by })) }, 'roles updated');
    },
  },
  {
    method: 'GET', pattern: /^\/users\/(\d+)\/sessions$/, scope: 'clinic', permission: 'user.update',
    handle: ({ params }) => (findUser(params[0]) ? ok(sessionsOf(Number(params[0])), 'sessions fetched') : notFound('user')),
  },
  {
    method: 'DELETE', pattern: /^\/users\/(\d+)\/sessions$/, scope: 'clinic', permission: 'user.update',
    handle: ({ params }) => {
      const u = findUser(params[0]);
      if (!u) return notFound('user');
      const n = revokeAll(u.id);
      return ok({ revoked: n }, `${n} session${n === 1 ? '' : 's'} revoked`);
    },
  },
  {
    method: 'POST', pattern: /^\/users\/(\d+)\/send-reset-link$/, scope: 'clinic', permission: 'user.update',
    handle: ({ params }) => {
      const u = findUser(params[0]);
      if (!u) return notFound('user');
      const token = createReset(u.id);
      // Mock only: no mail server, so the link comes back for the dev notice.
      return ok(null, `reset link sent to ${u.email}`, 200, { dev_reset_token: token });
    },
  },

  // ── Permissions ──
  {
    method: 'GET', pattern: /^\/permissions$/, scope: 'clinic', permission: 'role.view',
    handle: () => {
      const groups: PermissionGroup[] = [];
      for (const p of PERMISSIONS) {
        let g = groups.find((x) => x.module === p.module);
        if (!g) groups.push((g = { module: p.module, permissions: [] }));
        g.permissions.push({ id: p.id, code: p.code, description: describe(p.code) });
      }
      return ok(groups, 'permissions fetched');
    },
  },

  // ── Roles ──
  {
    method: 'GET', pattern: /^\/roles$/, scope: 'clinic', permission: 'role.view',
    handle: ({ req }) => {
      const s = q(req, 'search').toLowerCase();
      const sys = q(req, 'is_system');
      const rows = roles
        .filter((r) => !s || r.name.toLowerCase().includes(s) || r.code.includes(s))
        .filter((r) => !sys || String(r.is_system) === sys)
        .map(toRole);
      return okPage(rows, req, 'roles fetched');
    },
  },
  {
    method: 'GET', pattern: /^\/roles\/(\d+)$/, scope: 'clinic', permission: 'role.view',
    handle: ({ params }) => {
      const r = findRole(params[0]);
      return r ? ok(toRole(r), 'role fetched') : notFound('role');
    },
  },
  {
    method: 'POST', pattern: /^\/roles$/, scope: 'clinic', permission: 'role.create',
    handle: ({ req }) => {
      const b = body<RoleInput & { permission_codes?: string[] }>(req);
      const input = { ...b, code: b.code || slug(b.name ?? ''), permission_ids: idsFrom(b) ?? [] };
      const err = validateRole(input, null);
      if (err) return err['code']?.[0] === 'code already exists' ? fail(409, 'CONFLICT', 'code already exists', err) : invalid(err);
      const now = nowIso();
      const row: RoleRow = {
        id: nextId(roles, 11), code: input.code, name: input.name.trim(), description: input.description?.trim() || null, is_system: false,
        permission_ids: [...new Set(input.permission_ids)], created_at: now, updated_at: now,
      };
      roles.push(row);
      return ok(toRole(row), 'role created', 201);
    },
  },
  {
    method: 'PUT', pattern: /^\/roles\/(\d+)$/, scope: 'clinic', permission: 'role.update',
    handle: ({ req, params }) => {
      const r = findRole(params[0]);
      if (!r) return notFound('role');
      const b = body<RoleInput & { permission_codes?: string[] }>(req);
      const ids = idsFrom(b) ?? r.permission_ids;
      const err = validateRole({ ...b, permission_ids: ids }, r);
      if (err) return err['code']?.[0] === 'code already exists' ? fail(409, 'CONFLICT', 'code already exists', err) : invalid(err);
      if (r.code === 'clinic_admin' && !permIds(['role.update', 'user.update']).every((id) => ids.includes(id))) {
        return invalid({ permission_ids: ['clinic admin must keep user.update and role.update'] });
      }
      if (!r.is_system) Object.assign(r, { code: b.code, name: b.name.trim() });
      Object.assign(r, { description: b.description?.trim() || null, permission_ids: [...new Set(ids)], updated_at: nowIso() });
      return ok(toRole(r), 'role updated');
    },
  },
  {
    method: 'DELETE', pattern: /^\/roles\/(\d+)$/, scope: 'clinic', permission: 'role.delete',
    handle: ({ params }) => {
      const r = findRole(params[0]);
      if (!r) return notFound('role');
      if (r.is_system) return fail(403, 'FORBIDDEN', 'system roles cannot be deleted');
      const n = live().filter((u) => u.role_ids.includes(r.id)).length;
      if (n) return fail(409, 'CONFLICT', `role is assigned to ${n} user${n === 1 ? '' : 's'}. Remove it from them first`);
      roles.splice(roles.indexOf(r), 1);
      return ok(null, 'role deleted');
    },
  },
  {
    method: 'GET', pattern: /^\/roles\/(\d+)\/permissions$/, scope: 'clinic', permission: 'role.view',
    handle: ({ params }) => {
      const r = findRole(params[0]);
      if (!r) return notFound('role');
      return ok({ role: toRoleRef(r), permissions: PERMISSIONS.filter((p) => r.permission_ids.includes(p.id)).map((p) => ({ ...p, granted_at: r.updated_at })) }, 'role permissions fetched');
    },
  },
  {
    method: 'PUT', pattern: /^\/roles\/(\d+)\/permissions$/, scope: 'clinic', permission: 'role.update',
    handle: ({ req, params }) => {
      const r = findRole(params[0]);
      if (!r) return notFound('role');
      const ids = body<{ permission_ids: number[] }>(req).permission_ids ?? [];
      if (ids.some((id) => !PERMISSIONS.some((p) => p.id === id))) return invalid({ permission_ids: ['permission scope does not match the role'] });
      r.permission_ids = [...new Set(ids)];
      r.updated_at = nowIso();
      return ok({ role: toRoleRef(r), permissions: PERMISSIONS.filter((p) => r.permission_ids.includes(p.id)).map((p) => ({ ...p, granted_at: r.updated_at })) }, 'role permissions updated');
    },
  },
  {
    method: 'GET', pattern: /^\/roles\/(\d+)\/users$/, scope: 'clinic', permission: 'role.view',
    handle: ({ req, params }) => {
      const r = findRole(params[0]);
      if (!r) return notFound('role');
      return okPage(live().filter((u) => u.role_ids.includes(r.id)).map(toUser), req, 'users fetched');
    },
  },
];
