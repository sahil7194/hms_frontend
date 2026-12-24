import { fromDmy, todayDmy } from '../../../shared/util/format';

/** DD-MM-YYYY + n months, minus one day = the plan's valid_till (§B3.1). */
export function tillFor(fromDmyStr: string, months: number): string {
  const d = fromDmy(fromDmyStr);
  const end = new Date(d.getFullYear(), d.getMonth() + months, 1);
  end.setDate(Math.min(d.getDate(), new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate()));
  end.setDate(end.getDate() - 1);
  const p2 = (n: number) => String(n).padStart(2, '0');
  return `${p2(end.getDate())}-${p2(end.getMonth() + 1)}-${end.getFullYear()}`;
}

/** Whole days from today to a DD-MM-YYYY date (negative = past). */
export const daysUntil = (dmy: string) => Math.round((fromDmy(dmy).getTime() - fromDmy(todayDmy()).getTime()) / 86_400_000);

/** "9 days left" / "Ends today" / "Expired 4 days ago" */
export function leftLabel(dmy: string): string {
  const n = daysUntil(dmy);
  if (n > 1) return `${n} days left`;
  if (n === 1) return '1 day left';
  if (n === 0) return 'Ends today';
  return `Ended ${-n} day${n === -1 ? '' : 's'} ago`;
}

export const limitsLabel = (p: { max_doctors: number | null; max_users: number | null }) =>
  p.max_doctors === null && p.max_users === null
    ? 'Unlimited doctors and users'
    : `${p.max_doctors ?? 'Unlimited'} doctor${p.max_doctors === 1 ? '' : 's'} · ${p.max_users ?? 'unlimited'} users`;

export const MODE_LABEL: Record<string, string> = {
  cash: 'Cash', upi: 'UPI', card: 'Card', net_banking: 'Net banking', cheque: 'Cheque', bank_transfer: 'Bank transfer',
};
export const GATEWAY_LABEL = (g: string | null) => (!g || g === 'manual' ? 'Manual' : g.charAt(0).toUpperCase() + g.slice(1));
