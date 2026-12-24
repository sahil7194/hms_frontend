/** Helpers for the sign-in, recovery and My account screens. */

export interface Strength {
  /** 0 = empty, 1 weak … 4 strong */
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
}

/** Rough strength meter. The server only enforces "at least 8 characters" (§A2.1). */
export function passwordStrength(pw: string): Strength {
  if (!pw) return { score: 0, label: '' };
  if (pw.length < 8) return { score: 1, label: 'Too short · at least 8 characters' };
  let points = 0;
  if (pw.length >= 12) points++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) points++;
  if (/\d/.test(pw)) points++;
  if (/[^A-Za-z0-9]/.test(pw)) points++;
  if (points <= 1) return { score: 2, label: 'Fair · add numbers or symbols' };
  if (points === 2) return { score: 3, label: 'Good' };
  return { score: 4, label: 'Strong' };
}

export type DeviceKind = 'monitor' | 'tablet' | 'phone';

/** "Chrome 131 on Windows" from a user agent string. */
export function describeUserAgent(userAgent: string | null): { name: string; kind: DeviceKind } {
  const ua = userAgent ?? '';
  const os = /iPad/.test(ua) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android'
    : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Unknown device';
  const m = /Edg\/(\d+)/.exec(ua) ?? /Firefox\/(\d+)/.exec(ua) ?? /Chrome\/(\d+)/.exec(ua);
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const version = m && browser !== 'Safari' ? ` ${m[1]}` : '';
  const kind: DeviceKind = os === 'iPad' || (os === 'Android' && !/Mobile/.test(ua)) ? 'tablet' : os === 'iPhone' || os === 'Android' ? 'phone' : 'monitor';
  return { name: `${browser}${version} on ${os}`, kind };
}

/** YYYY-MM-DDTHH:mm:ss → "06-12-2026 09:00" */
export const stamp = (iso: string | null | undefined) =>
  iso ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)} ${iso.slice(11, 16)}` : '—';

/** YYYY-MM-DDTHH:mm:ss → "06-12-2026" */
export const stampDate = (iso: string | null | undefined) => (iso ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}` : '—');
