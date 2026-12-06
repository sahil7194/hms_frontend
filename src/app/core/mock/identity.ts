/**
 * Mock identity store (dev only): who can sign in, their passwords, sessions (`user_sessions`) and
 * reset links (`password_resets`). Platform (SSS) users live here; clinic users are owned by
 * ./handlers/users.mock.ts, which registers itself as a directory so role / status edits made in the
 * Users screen apply at the next login or /auth/me.
 */
import { AuthUser, ClinicRef, RoleRef } from '../models';
import { nowIso, setUserResolver, toIso } from './kit';
import { CLINIC_PERMISSIONS, PLATFORM_PERMISSIONS, SEED_PASSWORDS } from './mock-db';
import { db, keep } from './store';

/** Access tokens are short so the TOKEN_EXPIRED → refresh → retry path gets used. */
export const ACCESS_TTL_S = 15 * 60;
const SESSION_TTL_MS = 7 * 24 * 3600 * 1000;
const RESET_TTL_MS = 30 * 60 * 1000;

// ── Users from every scope, in one shape ──
export interface DirectoryUser {
  id: number;
  name: string;
  email: string;
  phone_number: string | null;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
  /** null = platform (SSS) user. */
  clinic_id: number | null;
  roles: RoleRef[];
  permissions: string[];
  doctor_id: number | null;
}

export interface Directory {
  all(): DirectoryUser[];
  touchLogin(id: number, at: string): void;
  /** Activate / deactivate from the platform console. */
  setActive?(id: number, active: boolean): void;
}

const directories: Directory[] = [];
export const registerDirectory = (d: Directory) => directories.push(d);

// ── Platform roles + users (§A3 /platform/roles, §A2 /platform/users) ──
const CREATED = '2026-10-01T10:00:00';
const viewOnly = PLATFORM_PERMISSIONS.filter((p) => p.endsWith('.view'));

export interface PlatformRoleRow {
  id: number;
  code: string;
  name: string;
  description: string | null;
  is_system: boolean;
  permissions: string[];
  created_at: string;
  updated_at: string;
}

export interface PlatformUserRow {
  id: number;
  name: string;
  email: string;
  phone_number: string | null;
  is_active: boolean;
  last_login_at: string | null;
  role_ids: number[];
  created_at: string;
  updated_at: string;
  deleted: boolean;
}

export const platformRoles = keep<PlatformRoleRow[]>('platform-roles', [
  { id: 1, code: 'platform_admin', name: 'Platform Admin', description: 'Full access to the platform', is_system: true, permissions: PLATFORM_PERMISSIONS, created_at: CREATED, updated_at: CREATED },
  { id: 2, code: 'platform_support', name: 'Platform Support', description: 'Read-only help desk', is_system: true, permissions: viewOnly, created_at: CREATED, updated_at: CREATED },
  {
    id: 3, code: 'platform_accounts', name: 'Platform Accounts', description: 'Plans, subscriptions and invoices', is_system: false,
    permissions: ['platform.clinic.view', 'platform.plan.view', 'platform.plan.create', 'platform.plan.update', 'platform.subscription.manage', 'platform.invoice.view', 'platform.invoice.manage'],
    created_at: CREATED, updated_at: CREATED,
  },
]);

const pu = (id: number, name: string, email: string, phone: string, role_ids: number[], is_active = true, last_login_at: string | null = null): PlatformUserRow => ({
  id, name, email, phone_number: phone, is_active, last_login_at, role_ids, created_at: CREATED, updated_at: CREATED, deleted: false,
});

export const platformUsers = keep<PlatformUserRow[]>('platform-users', [
  pu(1, 'Platform Admin', 'admin@platform.test', '+919800000001', [1], true, '2026-12-05T18:20:00'),
  pu(2, 'Support Desk', 'support@platform.test', '+919800000002', [2], true, '2026-12-05T11:02:00'),
  pu(3, 'Finance Team', 'finance@platform.test', '+919800000003', [3], true, '2026-12-04T16:45:00'),
  pu(4, 'Ravi Old Ops', 'ravi.ops@platform.test', '+919800000004', [2], false, '2026-06-30T10:00:00'),
]);

const platformDirectory: Directory = {
  all: () =>
    platformUsers
      .filter((u) => !u.deleted)
      .map((u) => {
        const rs = platformRoles.filter((r) => u.role_ids.includes(r.id));
        return {
          ...u, clinic_id: null, doctor_id: null,
          roles: rs.map(({ id, code, name }) => ({ id, code, name })),
          permissions: [...new Set(rs.flatMap((r) => r.permissions))],
        };
      }),
  touchLogin: (id, at) => {
    const u = platformUsers.find((x) => x.id === id);
    if (u) u.last_login_at = at;
  },
  setActive: (id, active) => {
    const u = platformUsers.find((x) => x.id === id);
    if (u) Object.assign(u, { is_active: active, updated_at: nowIso() });
  },
};

/**
 * Staff of clinics other than Sunrise. Kavya (Shanti, suspended) shows 403 CLINIC_SUSPENDED; onboarding adds each
 * new clinic's first admin here. The mock has one tenant dataset, so these users see Sunrise's patients etc.
 */
export const tenantUsers = keep<DirectoryUser[]>('tenant-users', [
  {
    id: 41, name: 'Dr. Kavya Rao', email: 'kavya.rao@shanti.test', phone_number: '+919845000041', is_active: true, last_login_at: '2026-10-30T10:00:00',
    created_at: '2025-11-01T10:00:00', updated_at: '2025-11-01T10:00:00', clinic_id: 6,
    roles: [{ id: 61, code: 'clinic_admin', name: 'Clinic Admin' }], permissions: CLINIC_PERMISSIONS, doctor_id: null,
  },
  ...(
    [
      [42, 'Dr. Rakesh Iyer', 'rakesh@carepoint.test', 4],
      [43, 'Dr. Sneha Kulkarni', 'sneha@greenvalley.test', 5],
      [44, 'Dr. Arjun Reddy', 'arjun@lotus.test', 7],
      [45, 'Dr. Vikram Singh', 'vikram@metroortho.test', 8],
      [46, 'Dr. Farah Shaikh', 'farah@saidental.test', 9],
      [47, 'Dr. Amit Bose', 'amit@oldtown.test', 10],
    ] as const
  ).map(([id, name, email, clinic_id]) => ({
    id, name, email, phone_number: `+9198450000${id}`, is_active: true, last_login_at: '2026-12-01T10:00:00', created_at: '2026-06-01T10:00:00',
    updated_at: '2026-06-01T10:00:00', clinic_id, roles: [{ id: 60 + clinic_id, code: 'clinic_admin', name: 'Clinic Admin' }], permissions: CLINIC_PERMISSIONS, doctor_id: null,
  })),
]);

/** Onboarding (§B1.1): the clinic's first user, role clinic_admin. */
export function addClinicAdmin(clinicId: number, a: { name: string; email: string; phone_number: string | null; password: string }): DirectoryUser {
  const now = nowIso();
  const u: DirectoryUser = {
    id: Math.max(100, ...everyone().map((x) => x.id)) + 1, name: a.name, email: a.email, phone_number: a.phone_number, is_active: true, last_login_at: null,
    created_at: now, updated_at: now, clinic_id: clinicId, roles: [{ id: 60 + clinicId, code: 'clinic_admin', name: 'Clinic Admin' }],
    permissions: CLINIC_PERMISSIONS, doctor_id: null,
  };
  tenantUsers.push(u);
  setPassword(u.id, a.password);
  return u;
}

export const usersOfClinic = (clinicId: number) => everyone().filter((u) => u.clinic_id === clinicId);
export const allUsers = () => everyone();

/** Activate / deactivate any user, whichever directory owns it. Deactivating revokes sessions (§A2.3). */
export function setUserActive(id: number, active: boolean): void {
  directories.forEach((d) => d.setActive?.(id, active));
  if (!active) revokeAll(id);
}

registerDirectory(platformDirectory);
registerDirectory({
  all: () => tenantUsers,
  touchLogin: (id, at) => {
    const u = tenantUsers.find((x) => x.id === id);
    if (u) u.last_login_at = at;
  },
  setActive: (id, active) => {
    const u = tenantUsers.find((x) => x.id === id);
    if (u) Object.assign(u, { is_active: active, updated_at: nowIso() });
  },
});

const everyone = () => directories.flatMap((d) => d.all());

function clinicRef(id: number | null): ClinicRef | null {
  if (id === null) return null;
  const c = db.clinics.find((x) => x.id === id);
  return c ? { id: c.id, name: c.name, slug: c.slug, timezone: c.timezone, status: c.status } : null;
}

export function toAuthUser(u: DirectoryUser): AuthUser {
  const { clinic_id, ...rest } = u;
  return { ...rest, clinic: clinicRef(clinic_id) };
}

export function findUser(id: number): DirectoryUser | null {
  return everyone().find((u) => u.id === id) ?? null;
}

export function findByLogin(login: string): DirectoryUser | null {
  const l = login.trim().toLowerCase();
  return everyone().find((u) => u.email.toLowerCase() === l || u.phone_number === login.trim()) ?? null;
}

export function markLogin(id: number): void {
  const at = nowIso();
  directories.forEach((d) => d.touchLogin(id, at));
}

setUserResolver((id) => {
  const u = id === null ? null : findUser(id);
  return u ? toAuthUser(u) : null;
});

// ── Auth state: passwords, sessions, reset links ──
interface SessionRow {
  id: number;
  user_id: number;
  refresh_token: string;
  user_agent: string;
  ip_address: string;
  created_at: string;
  expires_ms: number;
  revoked_at: string | null;
  /** Role ids when issued: refresh is refused once they change (§A1.2). */
  roles_sig: string;
}

interface ResetRow {
  token: string;
  user_id: number;
  expires_ms: number;
  used_at: string | null;
}

const state = keep('auth', {
  /** Changed / reset passwords by user id; anything else falls back to SEED_PASSWORDS. */
  passwords: {} as Record<string, string>,
  sessions: [] as SessionRow[],
  resets: [] as ResetRow[],
  /** Users that already got their demo "other devices". */
  devicesSeeded: [] as number[],
  nextSessionId: 100,
});

export function passwordMatches(u: DirectoryUser, password: string): boolean {
  return (state.passwords[u.id] ?? SEED_PASSWORDS[u.email.toLowerCase()]) === password;
}

export function setPassword(userId: number, password: string): void {
  state.passwords[userId] = password;
}

const rolesSig = (u: DirectoryUser) => u.roles.map((r) => r.id).sort((a, b) => a - b).join(',');
const token = () => crypto.randomUUID().replace(/-/g, '');
const isLive = (s: SessionRow) => !s.revoked_at && s.expires_ms > Date.now();

function addSession(u: DirectoryUser, userAgent: string, ip: string, createdAt = new Date()): SessionRow {
  const s: SessionRow = {
    id: state.nextSessionId++, user_id: u.id, refresh_token: token(), user_agent: userAgent, ip_address: ip,
    created_at: toIso(createdAt), expires_ms: createdAt.getTime() + SESSION_TTL_MS, revoked_at: null, roles_sig: rolesSig(u),
  };
  state.sessions.push(s);
  return s;
}

/** Gives each demo user two other signed-in devices the first time, so "Signed-in devices" has something to show. */
function seedDevices(u: DirectoryUser): void {
  if (state.devicesSeeded.includes(u.id)) return;
  state.devicesSeeded.push(u.id);
  const ago = (h: number) => new Date(Date.now() - h * 3600 * 1000);
  addSession(u, 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1', '103.21.44.18', ago(16));
  addSession(u, 'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36', '49.36.120.7', ago(98));
}

const accessToken = (s: SessionRow) => `mock.${s.user_id}.${s.id}.${Date.now() + ACCESS_TTL_S * 1000}`;
const tokens = (s: SessionRow) => ({ access_token: accessToken(s), refresh_token: s.refresh_token, token_type: 'Bearer' as const, expires_in: ACCESS_TTL_S });

export function openSession(u: DirectoryUser, userAgent: string) {
  seedDevices(u);
  return tokens(addSession(u, userAgent, '103.21.44.10'));
}

/** Rotates the refresh token. null = revoked, expired, unknown, or the user's roles changed. */
export function refreshSession(refreshToken: string) {
  const s = state.sessions.find((x) => x.refresh_token === refreshToken);
  if (!s || !isLive(s)) return null;
  const u = findUser(s.user_id);
  if (!u || !u.is_active || rolesSig(u) !== s.roles_sig) return null;
  s.refresh_token = token();
  return tokens(s);
}

export type TokenCheck = { user: DirectoryUser; sessionId: number } | { error: 'UNAUTHENTICATED' | 'TOKEN_EXPIRED' };

/** Validates `mock.<userId>.<sessionId>.<expiresMs>`. */
export function checkAccessToken(raw: string | null | undefined): TokenCheck | null {
  if (!raw) return null;
  const [prefix, uid, sid, exp] = raw.split('.');
  const s = prefix === 'mock' ? state.sessions.find((x) => x.id === Number(sid) && x.user_id === Number(uid)) : undefined;
  if (!s || !isLive(s)) return { error: 'UNAUTHENTICATED' };
  if (Number(exp) < Date.now()) return { error: 'TOKEN_EXPIRED' };
  const user = findUser(s.user_id);
  if (!user || !user.is_active) return { error: 'UNAUTHENTICATED' };
  return { user, sessionId: s.id };
}

export function revokeByRefresh(refreshToken: string): void {
  const s = state.sessions.find((x) => x.refresh_token === refreshToken && !x.revoked_at);
  if (s) s.revoked_at = nowIso();
}

/** Revokes a user's live sessions, optionally keeping one. Returns how many were revoked. */
export function revokeAll(userId: number, keepId: number | null = null): number {
  const at = nowIso();
  const rows = state.sessions.filter((s) => s.user_id === userId && s.id !== keepId && isLive(s));
  rows.forEach((s) => (s.revoked_at = at));
  return rows.length;
}

export function revokeOne(userId: number, sessionId: number): boolean {
  const s = state.sessions.find((x) => x.id === sessionId && x.user_id === userId && isLive(x));
  if (s) s.revoked_at = nowIso();
  return !!s;
}

/** §A1.8 rows, newest first. */
export function sessionsOf(userId: number, currentId: number | null = null) {
  return state.sessions
    .filter((s) => s.user_id === userId && isLive(s))
    .sort((a, b) => (a.id === currentId ? -1 : b.id === currentId ? 1 : b.created_at.localeCompare(a.created_at)))
    .map((s) => ({
      id: s.id, user_agent: s.user_agent, ip_address: s.ip_address, is_current: s.id === currentId,
      created_at: s.created_at, expires_at: toIso(new Date(s.expires_ms)), revoked_at: s.revoked_at,
    }));
}

// ── Reset links (§A1.5, §A1.6, §A1.11, §A2.7) ──
export function createReset(userId: number): string {
  const t = token();
  state.resets.push({ token: t, user_id: userId, expires_ms: Date.now() + RESET_TTL_MS, used_at: null });
  return t;
}

export function findReset(t: string): { row: ResetRow; user: DirectoryUser } | null {
  const row = state.resets.find((r) => r.token === t);
  const user = row ? findUser(row.user_id) : null;
  if (!row || !user || row.used_at || row.expires_ms < Date.now()) return null;
  return { row, user };
}

export function useReset(row: ResetRow): void {
  row.used_at = nowIso();
}

export const resetExpiresAt = (row: ResetRow) => toIso(new Date(row.expires_ms));

export const maskEmail = (email: string) => {
  const [name, domain] = email.split('@');
  return `${name.slice(0, 2)}***@${domain}`;
};
