/** Shared helpers for mock handlers (dev only). */
import { HttpErrorResponse, HttpRequest, HttpResponse } from '@angular/common/http';
import { Observable, delay, of, throwError } from 'rxjs';
import { ApiError, ApiResponse, AuthUser, ErrorCode, PageMeta } from '../models';

export type MockResponse = Observable<HttpResponse<unknown>>;

export interface MockContext {
  req: HttpRequest<unknown>;
  /** Regex capture groups from the route pattern (ids). */
  params: string[];
  user: AuthUser | null;
  /** Caller's user_sessions id (null on public calls without a token). */
  sessionId: number | null;
}

export interface MockRoute {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Matched against the path after /api/v1, without query string. */
  pattern: RegExp;
  /** public = no token needed; any = any signed-in user; platform = SSS only; clinic = clinic users only. */
  scope: 'public' | 'any' | 'platform' | 'clinic';
  /** Permission code required (any of, when an array). */
  permission?: string | string[];
  handle: (ctx: MockContext) => MockResponse;
}

const LATENCY_MS = 250;

export const ok = <T>(data: T, message = 'ok', status = 200, meta?: Partial<PageMeta> & Record<string, unknown>): MockResponse =>
  of(new HttpResponse<ApiResponse<T>>({ status, body: { success: true, message, data, ...(meta ? { meta: meta as PageMeta } : {}) } })).pipe(
    delay(LATENCY_MS),
  );

export const fail = (status: number, error_code: ErrorCode, message: string, errors: Record<string, string[]> = {}): MockResponse =>
  throwError(() => new HttpErrorResponse({ status, error: { success: false, message, error_code, errors } satisfies ApiError })).pipe(
    delay(LATENCY_MS),
  );

export const notFound = (what = 'record') => fail(404, 'NOT_FOUND', `${what} not found`);

/** 422 helper: `invalid({ first_name: ['first_name is required'] })` */
export const invalid = (errors: Record<string, string[]>) => fail(422, 'VALIDATION_ERROR', 'validation failed', errors);

/** Slice a list per contract §0.4 (page, per_page) and answer with meta. */
export function okPage<T>(rows: T[], req: HttpRequest<unknown>, message = 'fetched', defaultPerPage = 20): MockResponse {
  const page = Math.max(1, Number(req.params.get('page') ?? 1));
  const perPage = Math.min(100, Math.max(1, Number(req.params.get('per_page') ?? defaultPerPage)));
  const total = rows.length;
  return ok(rows.slice((page - 1) * perPage, page * perPage), message, 200, {
    page,
    per_page: perPage,
    total,
    total_pages: Math.max(1, Math.ceil(total / perPage)),
  });
}

export const body = <T>(req: HttpRequest<unknown>) => (req.body ?? {}) as T;
export const q = (req: HttpRequest<unknown>, key: string) => req.params.get(key) ?? '';
export const userRef = (u: AuthUser | null) => ({ id: u?.id ?? 0, name: u?.name ?? 'System' });

/** Set by ./identity.ts (kept as a hook so kit has no imports of mock state). */
let resolveUser: (id: number | null) => AuthUser | null = () => null;
export const setUserResolver = (fn: typeof resolveUser) => (resolveUser = fn);
export const userById = (id: number | null) => resolveUser(id);
export const nextId = (rows: { id: number }[], start = 1) => rows.reduce((m, r) => Math.max(m, r.id), start - 1) + 1;

// ── dates (contract §0.3) ──
const p2 = (n: number) => String(n).padStart(2, '0');
/** Date → DD-MM-YYYY */
export const toDmy = (d: Date) => `${p2(d.getDate())}-${p2(d.getMonth() + 1)}-${d.getFullYear()}`;
/** DD-MM-YYYY → Date (local midnight) */
export const fromDmy = (s: string) => {
  const [d, m, y] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const todayDmy = () => toDmy(new Date());
export const addDays = (dmy: string, days: number) => {
  const d = fromDmy(dmy);
  d.setDate(d.getDate() + days);
  return toDmy(d);
};
/** Compare two DD-MM-YYYY strings. */
export const cmpDmy = (a: string, b: string) => fromDmy(a).getTime() - fromDmy(b).getTime();
/** Local timestamp YYYY-MM-DDTHH:mm:ss */
export const toIso = (d: Date) =>
  `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
export const nowIso = () => toIso(new Date());
/** DD-MM-YYYY + HH:mm → timestamp */
export const isoOn = (dmy: string, hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  const d = fromDmy(dmy);
  d.setHours(h, m);
  return toIso(d);
};
export const addMinutes = (hhmm: string, mins: number) => {
  const [h, m] = hhmm.split(':').map(Number);
  const t = h * 60 + m + mins;
  return `${p2(Math.floor(t / 60) % 24)}:${p2(t % 60)}`;
};
export const ageFromDob = (dob: string) => {
  const d = fromDmy(dob);
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) age--;
  return age;
};
