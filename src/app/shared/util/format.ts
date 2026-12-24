/** Contract formats (§0.3) ↔ browser inputs. */

const p2 = (n: number) => String(n).padStart(2, '0');

/** Date → DD-MM-YYYY */
export const toDmy = (d: Date) => `${p2(d.getDate())}-${p2(d.getMonth() + 1)}-${d.getFullYear()}`;
export const todayDmy = () => toDmy(new Date());

/** DD-MM-YYYY → Date */
export const fromDmy = (s: string) => {
  const [d, m, y] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** DD-MM-YYYY ↔ YYYY-MM-DD (value of <input type="date">) */
export const dmyToInput = (s: string | null | undefined) => (s ? s.split('-').reverse().join('-') : '');
export const inputToDmy = (s: string | null | undefined) => (s ? s.split('-').reverse().join('-') : null);

export const addDaysDmy = (dmy: string, days: number) => {
  const d = fromDmy(dmy);
  d.setDate(d.getDate() + days);
  return toDmy(d);
};

/** "Sun, 06 Dec 2026" */
export const prettyDate = (dmy: string | null | undefined) =>
  dmy ? fromDmy(dmy).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }) : '—';

/** Timestamp YYYY-MM-DDTHH:mm:ss → HH:mm */
export const timeOf = (iso: string | null | undefined) => (iso ? iso.slice(11, 16) : '—');

/** ₹1,234.00 (−₹1,234.00 below zero) */
export const inr = (n: number | null | undefined) =>
  n == null ? '—' : (n < 0 ? '−₹' : '₹') + Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** ₹1,234 — paise only when there are any. For offers and labels, not for bills. */
export const inrShort = (n: number) => (Number.isInteger(n) ? '₹' + n.toLocaleString('en-IN') : inr(n));

/** snake_case enum → "Sentence case" */
export const humanize = (s: string | null | undefined) => (s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ') : '—');

/** +919812345678 → +91 98123 45678 */
export const prettyPhone = (e164: string | null | undefined) =>
  !e164 ? '—' : e164.startsWith('+91') && e164.length === 13 ? `+91 ${e164.slice(3, 8)} ${e164.slice(8)}` : e164;

export const initials = (name: string) =>
  name.replace(/^Dr\.?\s+/, '').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

/** "12, MG Road, Pune, Maharashtra 411001", skipping empty parts. */
export const joinParts = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(', ') || '—';
export const addressLine = (c: { address: string | null; city: string | null; state: string | null; pin_code: string | null }) =>
  joinParts(c.address, [[c.city, c.state].filter(Boolean).join(', '), c.pin_code].filter(Boolean).join(' '));
