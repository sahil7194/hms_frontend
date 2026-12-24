import { fromDmy, inrShort, todayDmy } from '../../../shared/util/format';
import { Coupon } from '../../../core/models';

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

type Discount = Pick<Coupon, 'discount_type' | 'discount_value' | 'max_discount'>;

/** "20%" / "₹1,000" */
export const offLabel = (c: Discount) => (c.discount_type === 'percent' ? `${c.discount_value}%` : inrShort(c.discount_value));

/** "up to ₹3,000" / "no maximum" / "fixed amount" */
export const capLabel = (c: Discount) =>
  c.discount_type === 'flat' ? 'fixed amount' : c.max_discount ? `up to ${inrShort(c.max_discount)}` : 'no maximum';

const GST_PERCENT = 18;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** What a coupon takes off a GST-inclusive price: never more than the price. The API has the final word. */
export function discountOn(price: number, c: Discount): number {
  let off = c.discount_type === 'percent' ? (price * c.discount_value) / 100 : c.discount_value;
  if (c.discount_type === 'percent' && c.max_discount) off = Math.min(off, c.max_discount);
  return Math.min(round2(off), price);
}

/** The GST inside a GST-inclusive total. */
export const gstIn = (total: number) => round2(total - round2((total * 100) / (100 + GST_PERCENT)));

export const MODE_LABEL: Record<string, string> = {
  cash: 'Cash', upi: 'UPI', card: 'Card', net_banking: 'Net banking', cheque: 'Cheque', bank_transfer: 'Bank transfer',
};
export const GATEWAY_LABEL = (g: string | null) => (!g || g === 'manual' ? 'Manual' : g.charAt(0).toUpperCase() + g.slice(1));
