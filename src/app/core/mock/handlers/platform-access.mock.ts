import { MockRoute, body, fail, invalid, notFound, nowIso, ok, okPage, q } from '../kit';
import {
  DirectoryUser, PlatformRoleRow, PlatformUserRow, allUsers, createReset, findByLogin, findUser, platformRoles, platformUsers, revokeAll, sessionsOf,
  setPassword, setUserActive,
} from '../identity';
import { PLATFORM_PERMISSIONS } from '../mock-db';
import { clinicName } from './platform.mock';

/** §A2 /platform/users and §A3 /platform/roles + /permissions for SSS users. */

const E164 = /^\+[1-9]\d{7,14}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE = /^[a-z][a-z0-9_]{1,49}$/;

// Platform permission ids live in their own range so they never collide with clinic ids.
const PERMS = PLATFORM_PERMISSIONS.map((code, i) => ({ id: 101 + i, code, module: code.split('.')[1] }));
const VERB: Record<string, string> = { view: 'View', create: 'Create', update: 'Edit', delete: 'Delete', manage: 'Manage' };
const NOUN: Record<string, string> = { clinic: 'clinics', plan: 'subscription plans', role: 'platform roles', subscription: 'subscriptions', invoice: 'invoices & payments', user: 'users' };
const describe = (code: string) => {
  const [, mod, act] = code.split('.');
  return `${VERB[act] ?? act} ${NOUN[mod] ?? mod}`;
};
const idsOf = (codes: string[]) => PERMS.filter((p) => codes.includes(p.code)).map((p) => p.id);
const codesOf = (ids: number[]) => PERMS.filter((p) => ids.includes(p.id)).map((p) => p.code);

const livePlatform = () => platformUsers.filter((u) => !u.deleted);
const toRole = (r: PlatformRoleRow) => ({
  id: r.id, code: r.code, name: r.name, description: r.description, is_system: r.is_system,
  users_count: livePlatform().filter((u) => u.role_ids.includes(r.id)).length,
  permissions: PERMS.filter((p) => r.permissions.includes(p.code)).map(({ id, code }) => ({ id, code })),
  created_at: r.created_at, updated_at: r.updated_at,
});
const toUser = (u: DirectoryUser) => ({
  id: u.id, name: u.name, email: u.email, phone_number: u.phone_number, is_active: u.is_active, last_login_at: u.last_login_at,
  created_at: u.created_at, updated_at: u.updated_at, clinic: u.clinic_id === null ? null : { id: u.clinic_id, name: clinicName(u.clinic_id) ?? '—' }, roles: u.roles,
});

const findRole = (id: string) => platformRoles.find((r) => r.id === Number(id));
const row = (id: number) => livePlatform().find((u) => u.id === id);
const isAdmin = (ids: number[]) => ids.includes(1);
/** Would this change leave the platform without an active platform_admin? */
const losesLastAdmin = (u: PlatformUserRow, next: { is_active: boolean; role_ids: number[] } | null) => {
  const others = livePlatform().filter((x) => x.id !== u.id && x.is_active && isAdmin(x.role_ids)).length;
  const still = next !== null && next.is_active && isAdmin(next.role_ids);
  return u.is_active && isAdmin(u.role_ids) && !still && others === 0;
};

interface PlatformUserInput {
  name: string;
  email: string;
  phone_number: string | null;
  password?: string;
  is_active?: boolean;
  role_ids: number[];
  clinic_id?: number | null;
}

function validateUser(b: PlatformUserInput, creating: boolean, selfId: number | null): Record<string, string[]> {
  const e: Record<string, string[]> = {};
  if (!b.name?.trim()) e['name'] = ['name is required'];
  else if (b.name.length > 150) e['name'] = ['name must be at most 150 characters'];
  if (!b.email?.trim()) e['email'] = ['email is required'];
  else if (!EMAIL.test(b.email.trim())) e['email'] = ['email must be a valid email address'];
  else {
    const other = findByLogin(b.email);
    if (other && other.id !== selfId) e['email'] = ['email already exists'];
  }
  if (b.phone_number) {
    if (!E164.test(b.phone_number)) e['phone_number'] = ['phone_number must be in E.164 format, e.g. +919812345678'];
    else if (allUsers().some((u) => u.id !== selfId && u.phone_number === b.phone_number)) e['phone_number'] = ['phone_number already exists'];
  }
  if (creating && !b.password) e['password'] = ['password is required'];
  else if (b.password && b.password.length < 8) e['password'] = ['password must be at least 8 characters'];
  if (b.clinic_id != null) e['clinic_id'] = ['add clinic staff from the clinic’s own Users page'];
  if (!b.role_ids?.length) e['role_ids'] = ['select at least one role'];
  else if (b.role_ids.some((id) => !platformRoles.some((r) => r.id === id))) e['role_ids'] = ['platform users can only hold platform roles'];
  return e;
}

function rolesPayload(u: PlatformUserRow, by: { id: number; name: string }) {
  return { user_id: u.id, roles: platformRoles.filter((r) => u.role_ids.includes(r.id)).map((r) => ({ id: r.id, code: r.code, name: r.name, assigned_at: u.updated_at, assigned_by: by })) };
}

export const PLATFORM_ACCESS_MOCKS: MockRoute[] = [
  // ── §A3.1 permissions (platform scope; the clinic-scope route lives in users.mock.ts) ──
  {
    method: 'GET', pattern: /^\/permissions$/, scope: 'platform', permission: 'platform.role.view',
    handle: () => {
      const groups: { module: string; permissions: { id: number; code: string; description: string }[] }[] = [];
      for (const p of PERMS) {
        let g = groups.find((x) => x.module === p.module);
        if (!g) groups.push((g = { module: p.module, permissions: [] }));
        g.permissions.push({ id: p.id, code: p.code, description: describe(p.code) });
      }
      return ok(groups, 'permissions fetched');
    },
  },

  // ── §A3.2 platform roles ──
  {
    method: 'GET', pattern: /^\/platform\/roles$/, scope: 'platform', permission: 'platform.role.view',
    handle: ({ req }) => {
      const s = q(req, 'search').toLowerCase();
      const sys = q(req, 'is_system');
      const rows = platformRoles.filter((r) => (!s || r.name.toLowerCase().includes(s) || r.code.includes(s)) && (!sys || String(r.is_system) === sys)).map(toRole);
      return okPage(rows, req, 'roles fetched');
    },
  },
  {
    method: 'GET', pattern: /^\/platform\/roles\/(\d+)$/, scope: 'platform', permission: 'platform.role.view',
    handle: ({ params }) => {
      const r = findRole(params[0]);
      return r ? ok(toRole(r), 'role fetched') : notFound('role');
    },
  },
  {
    method: 'POST', pattern: /^\/platform\/roles$/, scope: 'platform', permission: 'platform.role.create',
    handle: ({ req }) => {
      const b = body<{ code: string; name: string; description: string | null; permission_ids: number[] }>(req);
      const e: Record<string, string[]> = {};
      if (!b.name?.trim()) e['name'] = ['name is required'];
      if (!b.code || !CODE.test(b.code)) e['code'] = ['code must be lower snake_case'];
      else if (platformRoles.some((r) => r.code === b.code)) return fail(409, 'CONFLICT', 'code already exists', { code: ['code already exists'] });
      if ((b.permission_ids ?? []).some((id) => !PERMS.some((p) => p.id === id))) e['permission_ids'] = ['permission scope does not match the role'];
      if (Object.keys(e).length) return invalid(e);
      const now = nowIso();
      const r: PlatformRoleRow = {
        id: Math.max(...platformRoles.map((x) => x.id)) + 1, code: b.code, name: b.name.trim(), description: b.description?.trim() || null, is_system: false,
        permissions: codesOf(b.permission_ids ?? []), created_at: now, updated_at: now,
      };
      platformRoles.push(r);
      return ok(toRole(r), 'role created', 201);
    },
  },
  {
    method: 'PUT', pattern: /^\/platform\/roles\/(\d+)$/, scope: 'platform', permission: 'platform.role.update',
    handle: ({ req, params }) => {
      const r = findRole(params[0]);
      if (!r) return notFound('role');
      const b = body<{ code: string; name: string; description: string | null; permission_ids?: number[] }>(req);
      const e: Record<string, string[]> = {};
      if (!r.is_system) {
        if (!b.name?.trim()) e['name'] = ['name is required'];
        if (!b.code || !CODE.test(b.code)) e['code'] = ['code must be lower snake_case'];
        else if (platformRoles.some((x) => x.id !== r.id && x.code === b.code)) e['code'] = ['code already exists'];
      }
      const ids = b.permission_ids ?? idsOf(r.permissions);
      if (ids.some((id) => !PERMS.some((p) => p.id === id))) e['permission_ids'] = ['permission scope does not match the role'];
      if (r.code === 'platform_admin' && !idsOf(['platform.role.update', 'platform.user.update']).every((id) => ids.includes(id))) {
        e['permission_ids'] = ['platform admin must keep platform.user.update and platform.role.update'];
      }
      if (Object.keys(e).length) return invalid(e);
      if (!r.is_system) Object.assign(r, { code: b.code, name: b.name.trim() });
      Object.assign(r, { description: b.description?.trim() || null, permissions: codesOf(ids), updated_at: nowIso() });
      return ok(toRole(r), 'role updated');
    },
  },
  {
    method: 'DELETE', pattern: /^\/platform\/roles\/(\d+)$/, scope: 'platform', permission: 'platform.role.delete',
    handle: ({ params }) => {
      const r = findRole(params[0]);
      if (!r) return notFound('role');
      if (r.is_system) return fail(403, 'FORBIDDEN', 'system roles cannot be deleted');
      const n = livePlatform().filter((u) => u.role_ids.includes(r.id)).length;
      if (n) return fail(409, 'CONFLICT', `role is assigned to ${n} user${n === 1 ? '' : 's'}. Remove it from them first`);
      platformRoles.splice(platformRoles.indexOf(r), 1);
      return ok(null, 'role deleted');
    },
  },
  {
    method: 'GET', pattern: /^\/platform\/roles\/(\d+)\/permissions$/, scope: 'platform', permission: 'platform.role.view',
    handle: ({ params }) => {
      const r = findRole(params[0]);
      if (!r) return notFound('role');
      return ok({ role: { id: r.id, code: r.code, name: r.name }, permissions: PERMS.filter((p) => r.permissions.includes(p.code)).map((p) => ({ ...p, granted_at: r.updated_at })) }, 'role permissions fetched');
    },
  },
  {
    method: 'PUT', pattern: /^\/platform\/roles\/(\d+)\/permissions$/, scope: 'platform', permission: 'platform.role.update',
    handle: ({ req, params }) => {
      const r = findRole(params[0]);
      if (!r) return notFound('role');
      const ids = body<{ permission_ids: number[] }>(req).permission_ids ?? [];
      if (ids.some((id) => !PERMS.some((p) => p.id === id))) return invalid({ permission_ids: ['permission scope does not match the role'] });
      Object.assign(r, { permissions: codesOf(ids), updated_at: nowIso() });
      return ok({ role: { id: r.id, code: r.code, name: r.name }, permissions: PERMS.filter((p) => r.permissions.includes(p.code)).map((p) => ({ ...p, granted_at: r.updated_at })) }, 'role permissions updated');
    },
  },
  {
    method: 'GET', pattern: /^\/platform\/roles\/(\d+)\/users$/, scope: 'platform', permission: 'platform.role.view',
    handle: ({ req, params }) => {
      const r = findRole(params[0]);
      if (!r) return notFound('role');
      return okPage(allUsers().filter((u) => u.clinic_id === null && u.roles.some((x) => x.id === r.id)).map(toUser), req, 'users fetched');
    },
  },

  // ── §A2 /platform/users — every user; scope=platform|clinic and clinic_id narrow it ──
  {
    method: 'GET', pattern: /^\/platform\/users$/, scope: 'platform', permission: 'platform.user.view',
    handle: ({ req }) => {
      const s = q(req, 'search').toLowerCase();
      const active = q(req, 'is_active');
      const roleId = Number(q(req, 'role_id')) || null;
      const scope = q(req, 'scope');
      const clinicId = Number(q(req, 'clinic_id')) || null;
      const rows = allUsers()
        .filter((u) => !s || [u.name, u.email, u.phone_number ?? ''].some((v) => v.toLowerCase().includes(s)))
        .filter((u) => !active || String(u.is_active) === active)
        .filter((u) => !roleId || u.roles.some((r) => r.id === roleId))
        .filter((u) => (scope === 'platform' ? u.clinic_id === null : scope === 'clinic' ? u.clinic_id !== null : true))
        .filter((u) => !clinicId || u.clinic_id === clinicId)
        .sort((a, b) => Number(b.clinic_id === null) - Number(a.clinic_id === null) || a.name.replace(/^Dr\.\s*/, '').localeCompare(b.name.replace(/^Dr\.\s*/, '')))
        .map(toUser);
      return okPage(rows, req, 'users fetched');
    },
  },
  {
    method: 'GET', pattern: /^\/platform\/users\/(\d+)$/, scope: 'platform', permission: 'platform.user.view',
    handle: ({ params }) => {
      const u = findUser(Number(params[0]));
      return u ? ok(toUser(u), 'user fetched') : notFound('user');
    },
  },
  {
    method: 'POST', pattern: /^\/platform\/users$/, scope: 'platform', permission: 'platform.user.create',
    handle: ({ req }) => {
      const b = body<PlatformUserInput>(req);
      const e = validateUser(b, true, null);
      if (e['email']?.[0] === 'email already exists') return fail(409, 'CONFLICT', 'email already exists', e);
      if (Object.keys(e).length) return invalid(e);
      const now = nowIso();
      const u: PlatformUserRow = {
        id: Math.max(...allUsers().map((x) => x.id), 0) + 1, name: b.name.trim(), email: b.email.trim().toLowerCase(), phone_number: b.phone_number || null,
        is_active: b.is_active ?? true, last_login_at: null, role_ids: [...new Set(b.role_ids)], created_at: now, updated_at: now, deleted: false,
      };
      platformUsers.push(u);
      setPassword(u.id, b.password!);
      return ok(toUser(findUser(u.id)!), 'user created', 201);
    },
  },
  {
    method: 'PUT', pattern: /^\/platform\/users\/(\d+)$/, scope: 'platform', permission: 'platform.user.update',
    handle: ({ req, params }) => {
      const u = row(Number(params[0]));
      if (!u) return findUser(Number(params[0])) ? fail(422, 'VALIDATION_ERROR', 'edit clinic staff from the clinic’s own Users page') : notFound('user');
      const b = body<PlatformUserInput>(req);
      const e = validateUser(b, false, u.id);
      if (e['email']?.[0] === 'email already exists') return fail(409, 'CONFLICT', 'email already exists', e);
      if (Object.keys(e).length) return invalid(e);
      const is_active = b.is_active ?? u.is_active;
      if (losesLastAdmin(u, { is_active, role_ids: b.role_ids })) return invalid({ role_ids: ['the platform must keep at least one active platform admin'] });
      Object.assign(u, { name: b.name.trim(), email: b.email.trim().toLowerCase(), phone_number: b.phone_number || null, is_active, role_ids: [...new Set(b.role_ids)], updated_at: nowIso() });
      if (b.password) setPassword(u.id, b.password);
      if (!is_active) revokeAll(u.id);
      return ok(toUser(findUser(u.id)!), 'user updated');
    },
  },
  {
    method: 'PATCH', pattern: /^\/platform\/users\/(\d+)\/status$/, scope: 'platform', permission: 'platform.user.update',
    handle: ({ req, params, user: me }) => {
      const u = findUser(Number(params[0]));
      if (!u) return notFound('user');
      const { is_active } = body<{ is_active: boolean }>(req);
      if (typeof is_active !== 'boolean') return invalid({ is_active: ['is_active is required'] });
      if (!is_active && me?.id === u.id) return fail(422, 'VALIDATION_ERROR', 'you cannot deactivate yourself');
      const p = row(u.id);
      if (p && losesLastAdmin(p, { is_active, role_ids: p.role_ids })) return fail(422, 'VALIDATION_ERROR', 'the platform must keep at least one active platform admin');
      setUserActive(u.id, is_active);
      return ok(toUser(findUser(u.id)!), is_active ? 'user activated' : 'user deactivated · sessions revoked');
    },
  },
  {
    method: 'DELETE', pattern: /^\/platform\/users\/(\d+)$/, scope: 'platform', permission: 'platform.user.delete',
    handle: ({ params, user: me }) => {
      const u = row(Number(params[0]));
      if (!u) return findUser(Number(params[0])) ? fail(422, 'VALIDATION_ERROR', 'delete clinic staff from the clinic’s own Users page') : notFound('user');
      if (me?.id === u.id) return fail(422, 'VALIDATION_ERROR', 'you cannot delete yourself');
      if (losesLastAdmin(u, null)) return fail(422, 'VALIDATION_ERROR', 'the platform must keep at least one active platform admin');
      u.deleted = true;
      revokeAll(u.id);
      return ok(null, 'user deleted');
    },
  },
  {
    method: 'GET', pattern: /^\/platform\/users\/(\d+)\/roles$/, scope: 'platform', permission: 'platform.user.view',
    handle: ({ params }) => {
      const u = row(Number(params[0]));
      return u ? ok(rolesPayload(u, { id: 1, name: 'Platform Admin' }), 'roles fetched') : notFound('user');
    },
  },
  {
    method: 'PUT', pattern: /^\/platform\/users\/(\d+)\/roles$/, scope: 'platform', permission: 'platform.user.update',
    handle: ({ req, params, user: me }) => {
      const u = row(Number(params[0]));
      if (!u) return notFound('user');
      const ids = body<{ role_ids: number[] }>(req).role_ids ?? [];
      if (!ids.length) return invalid({ role_ids: ['select at least one role'] });
      if (ids.some((id) => !platformRoles.some((r) => r.id === id))) return invalid({ role_ids: ['platform users can only hold platform roles'] });
      if (losesLastAdmin(u, { is_active: u.is_active, role_ids: ids })) return invalid({ role_ids: ['the platform must keep at least one active platform admin'] });
      Object.assign(u, { role_ids: [...new Set(ids)], updated_at: nowIso() });
      return ok(rolesPayload(u, { id: me?.id ?? 0, name: me?.name ?? 'System' }), 'roles updated');
    },
  },
  {
    method: 'GET', pattern: /^\/platform\/users\/(\d+)\/sessions$/, scope: 'platform', permission: 'platform.user.update',
    handle: ({ params }) => (findUser(Number(params[0])) ? ok(sessionsOf(Number(params[0])).map(({ is_current: _c, ...s }) => s), 'sessions fetched') : notFound('user')),
  },
  {
    method: 'DELETE', pattern: /^\/platform\/users\/(\d+)\/sessions$/, scope: 'platform', permission: 'platform.user.update',
    handle: ({ params, user: me }) => {
      const u = findUser(Number(params[0]));
      if (!u) return notFound('user');
      if (me?.id === u.id) return fail(422, 'VALIDATION_ERROR', 'use My account to log out your own devices');
      const n = revokeAll(u.id);
      return ok({ revoked: n }, `${n} session${n === 1 ? '' : 's'} revoked`);
    },
  },
  {
    method: 'POST', pattern: /^\/platform\/users\/(\d+)\/send-reset-link$/, scope: 'platform', permission: 'platform.user.update',
    handle: ({ params }) => {
      const u = findUser(Number(params[0]));
      if (!u) return notFound('user');
      return ok(null, `reset link sent to ${u.email}`, 200, { dev_reset_token: createReset(u.id) });
    },
  },
];
