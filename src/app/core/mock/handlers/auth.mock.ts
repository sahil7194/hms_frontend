import { MockRoute, body, fail, invalid, ok } from '../kit';
import {
  createReset, findByLogin, findReset, findUser, markLogin, maskEmail, openSession, passwordMatches, refreshSession, resetExpiresAt,
  revokeAll, revokeByRefresh, revokeOne, sessionsOf, setPassword, toAuthUser, useReset,
} from '../identity';
import { db } from '../store';

/** §A1 Auth. Access tokens look like `mock.<userId>.<sessionId>.<expiresMs>` and last 15 minutes. */

function newPasswordErrors(b: { password?: string; confirm_password?: string }): Record<string, string[]> {
  const e: Record<string, string[]> = {};
  if (!b.password) e['password'] = ['password is required'];
  else if (b.password.length < 8) e['password'] = ['password must be at least 8 characters'];
  if (!b.confirm_password) e['confirm_password'] = ['confirm_password is required'];
  else if (b.password && b.confirm_password !== b.password) e['confirm_password'] = ['passwords do not match'];
  return e;
}

export const AUTH_MOCKS: MockRoute[] = [
  {
    method: 'POST', pattern: /^\/auth\/login$/, scope: 'public',
    handle: ({ req }) => {
      const { login, password } = body<{ login?: string; password?: string }>(req);
      const errors: Record<string, string[]> = {};
      if (!login?.trim()) errors['login'] = ['login is required'];
      if (!password) errors['password'] = ['password is required'];
      if (Object.keys(errors).length) return invalid(errors);
      const u = findByLogin(login!);
      if (!u || !passwordMatches(u, password!)) return fail(401, 'INVALID_CREDENTIALS', 'invalid login or password');
      if (!u.is_active) return fail(403, 'USER_INACTIVE', 'your account is inactive. Contact your admin');
      if (u.clinic_id !== null && db.clinics.find((c) => c.id === u.clinic_id)?.status !== 'active') {
        return fail(403, 'CLINIC_SUSPENDED', 'this clinic is suspended. Contact support');
      }
      markLogin(u.id);
      const tokens = openSession(u, navigator.userAgent);
      return ok({ ...tokens, user: toAuthUser(findUser(u.id)!) }, 'login successful');
    },
  },
  {
    method: 'POST', pattern: /^\/auth\/refresh$/, scope: 'public',
    handle: ({ req }) => {
      const { refresh_token } = body<{ refresh_token?: string }>(req);
      if (!refresh_token) return invalid({ refresh_token: ['refresh_token is required'] });
      const t = refreshSession(refresh_token);
      return t ? ok(t, 'token refreshed') : fail(401, 'UNAUTHENTICATED', 'session expired. Sign in again');
    },
  },
  {
    method: 'POST', pattern: /^\/auth\/logout$/, scope: 'public',
    handle: ({ req }) => {
      const { refresh_token } = body<{ refresh_token?: string }>(req);
      if (refresh_token) revokeByRefresh(refresh_token);
      return ok(null, 'logged out');
    },
  },
  { method: 'GET', pattern: /^\/auth\/me$/, scope: 'any', handle: ({ user }) => ok(user, 'user fetched') },
  {
    method: 'POST', pattern: /^\/auth\/forgot-password$/, scope: 'public',
    handle: ({ req }) => {
      const { email } = body<{ email?: string }>(req);
      if (!email?.trim()) return invalid({ email: ['email is required'] });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return invalid({ email: ['email must be a valid email address'] });
      const u = findByLogin(email);
      const token = u && u.is_active ? createReset(u.id) : null;
      // No mail server in mock mode: hand the link to the dev notice instead. A real backend never returns it.
      return ok(null, 'if the email exists, a reset link has been sent', 200, token ? { dev_reset_token: token } : undefined);
    },
  },
  {
    method: 'GET', pattern: /^\/auth\/reset-password\/([\w-]+)$/, scope: 'public',
    handle: ({ params }) => {
      const r = findReset(params[0]);
      if (!r) return invalid({ token: ['this link has expired or was already used'] });
      return ok({ email: maskEmail(r.user.email), expires_at: resetExpiresAt(r.row) }, 'token valid');
    },
  },
  {
    method: 'POST', pattern: /^\/auth\/reset-password$/, scope: 'public',
    handle: ({ req }) => {
      const b = body<{ token?: string; password?: string; confirm_password?: string }>(req);
      const r = b.token ? findReset(b.token) : null;
      const e = newPasswordErrors(b);
      if (!r) e['token'] = ['this link has expired or was already used'];
      if (Object.keys(e).length || !r) return invalid(e);
      setPassword(r.user.id, b.password!);
      useReset(r.row);
      revokeAll(r.user.id);
      return ok(null, 'password reset successful');
    },
  },
  {
    method: 'POST', pattern: /^\/auth\/change-password$/, scope: 'any',
    handle: ({ req, user, sessionId }) => {
      const b = body<{ current_password?: string; password?: string; confirm_password?: string }>(req);
      const u = findUser(user!.id)!;
      const e = newPasswordErrors(b);
      if (!b.current_password) e['current_password'] = ['current_password is required'];
      else if (!passwordMatches(u, b.current_password)) e['current_password'] = ['current password is incorrect'];
      else if (b.password && b.password === b.current_password) e['password'] = ['new password must be different from the current one'];
      if (Object.keys(e).length) return invalid(e);
      setPassword(u.id, b.password!);
      revokeAll(u.id, sessionId);
      return ok(null, 'password changed');
    },
  },
  { method: 'GET', pattern: /^\/auth\/sessions$/, scope: 'any', handle: ({ user, sessionId }) => ok(sessionsOf(user!.id, sessionId), 'sessions fetched') },
  {
    method: 'DELETE', pattern: /^\/auth\/sessions\/(\d+)$/, scope: 'any',
    handle: ({ params, user, sessionId }) => {
      const id = Number(params[0]);
      if (id === sessionId) return fail(422, 'VALIDATION_ERROR', 'use log out to end the current session');
      return revokeOne(user!.id, id) ? ok(null, 'session revoked') : fail(404, 'NOT_FOUND', 'session not found');
    },
  },
  {
    method: 'POST', pattern: /^\/auth\/logout-all$/, scope: 'any',
    handle: ({ user, sessionId }) => {
      const n = revokeAll(user!.id, sessionId);
      return ok({ revoked: n }, n ? `logged out of ${n} other device${n === 1 ? '' : 's'}` : 'no other devices');
    },
  },
];
