import { fromDmy } from '../../../shared/util/format';
import { MODE_LABEL } from '../../../shared/util/payment';
import { daysUntil, isoDate } from './billing-util';
import { Invoice, Payment, PaymentStatus } from './billing.models';

/** An invoice the clinic still has to pay, wholly or in part. */
export interface DueInvoice {
  invoice: Invoice;
  /** The balance less payments still being confirmed, so nobody is asked to pay twice. */
  amount: number;
  /** Negative once past the due date; null when the invoice has none. */
  daysLeft: number | null;
  overdue: boolean;
}

export type PaymentView = 'pending' | 'paid' | 'failed' | 'refunded';

/** One line of the payments page: an unpaid invoice or a payment. */
export interface PaymentRow {
  key: string;
  view: PaymentView;
  invoice: Invoice;
  date: string;
  mode: string;
  amount: number;
  /** Badge tone (a StatusBadge status) and its text. */
  tone: string;
  label: string;
  payable: boolean;
}

const PAYMENT_ROW: Record<PaymentStatus, { view: PaymentView; label: string }> = {
  pending: { view: 'pending', label: 'Confirming' },
  success: { view: 'paid', label: 'Paid' },
  failed: { view: 'failed', label: 'Failed' },
  refunded: { view: 'refunded', label: 'Refunded' },
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const dueTime = (d: DueInvoice) => (d.invoice.due_date ? fromDmy(d.invoice.due_date).getTime() : Infinity);
const when = (p: Payment) => p.paid_at ?? p.created_at;

/** Payments still being confirmed. */
export const confirming = (i: Invoice) => round2(i.payments.filter((p) => p.payment_status === 'pending').reduce((sum, p) => sum + p.amount, 0));

/** What the clinic still has to send for this invoice. */
export const amountToPay = (i: Invoice) => Math.max(0, round2(i.balance - confirming(i)));

/** Unpaid invoices, the earliest due date first. */
export function dueInvoices(invoices: Invoice[]): DueInvoice[] {
  return invoices
    .filter((i) => i.status === 'issued' || i.status === 'partially_paid')
    .map((invoice) => {
      const daysLeft = invoice.due_date ? daysUntil(invoice.due_date) : null;
      return { invoice, amount: amountToPay(invoice), daysLeft, overdue: daysLeft !== null && daysLeft < 0 };
    })
    .filter((d) => d.amount > 0)
    .sort((a, b) => (dueTime(a) === dueTime(b) ? 0 : dueTime(a) - dueTime(b)));
}

/** Unpaid invoices first, then invoices a coupon paid in full, then every payment, newest first. */
export function paymentRows(invoices: Invoice[]): PaymentRow[] {
  const due = dueInvoices(invoices).map(
    (d): PaymentRow => ({
      key: `invoice-${d.invoice.id}`,
      view: 'pending',
      invoice: d.invoice,
      date: d.invoice.due_date ? `Due ${d.invoice.due_date}` : 'No due date',
      mode: '—',
      amount: d.amount,
      tone: d.overdue ? 'expired' : 'issued',
      label: d.overdue ? 'Overdue' : 'Due',
      payable: true,
    }),
  );
  const payments = invoices
    .flatMap((invoice) => invoice.payments.map((payment) => ({ invoice, payment })))
    .sort((a, b) => when(b.payment).localeCompare(when(a.payment)))
    .map(({ invoice, payment: p }): PaymentRow => ({
      key: `payment-${p.id}`,
      view: PAYMENT_ROW[p.payment_status].view,
      invoice,
      date: `${isoDate(when(p))}, ${when(p).slice(11, 16)}`,
      mode: MODE_LABEL[p.payment_mode] ?? p.payment_mode,
      amount: p.amount,
      tone: p.payment_status,
      label: PAYMENT_ROW[p.payment_status].label,
      payable: false,
    }));
  // A coupon that covered everything leaves no payment behind, but the invoice is paid.
  const byCoupon = invoices
    .filter((i) => i.status === 'paid' && i.coupon_code && i.total_amount === 0)
    .map(
      (invoice): PaymentRow => ({
        key: `coupon-${invoice.id}`,
        view: 'paid',
        invoice,
        date: invoice.paid_at ? `${isoDate(invoice.paid_at)}, ${invoice.paid_at.slice(11, 16)}` : '—',
        mode: `Coupon ${invoice.coupon_code}`,
        amount: 0,
        tone: 'success',
        label: 'Paid',
        payable: false,
      }),
    );
  return [...due, ...byCoupon, ...payments];
}

/** "Pro plan, 01-01-2027 to 31-12-2027", with non-breaking hyphens so a date never splits across lines. */
export const invoiceFor = (i: Invoice) => (i.line_items?.[0]?.description ?? 'Subscription').replace(/-/g, '\u2011');
