import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { apiErrorMessage } from '../../../core/api/api-error';
import { BillingService } from '../../../core/api/billing.service';
import { Icon } from '../../../shared/ui/icon';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { inr } from '../../../shared/util/format';
import { Invoice } from './billing.models';
import { PaymentView, dueInvoices, invoiceFor, paymentRows } from './payment-status';

type View = PaymentView | 'all';

const EMPTY: Record<View, { title: string; text: string }> = {
  pending: { title: 'Nothing to pay', text: 'New invoices will show here until they are paid.' },
  paid: { title: 'No payments received yet', text: 'Payments show here once they are received.' },
  failed: { title: 'No failed payments', text: 'Payments that don’t go through show here.' },
  refunded: { title: 'No refunds', text: 'Money returned to you shows here.' },
  all: { title: 'No payments yet', text: 'Your first invoice will show here.' },
};

/** /billing/payments — unpaid invoices and payments by status, from GET /clinic/invoices. */
@Component({
  selector: 'app-clinic-payments-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, StatusBadge],
  templateUrl: './payments-page.html',
})
export class ClinicPaymentsPage {
  private readonly api = inject(BillingService);

  protected readonly view = signal<View>('pending');
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  private readonly invoices = signal<Invoice[]>([]);

  private readonly all = computed(() => paymentRows(this.invoices()));
  protected readonly rows = computed(() => this.all().filter((r) => this.view() === 'all' || r.view === this.view()));
  protected readonly empty = computed(() => EMPTY[this.view()]);
  protected readonly views = computed(() => {
    const count = (v: PaymentView) => this.all().filter((r) => r.view === v).length;
    return [
      { id: 'pending' as View, label: 'Pending', count: count('pending') },
      { id: 'paid' as View, label: 'Paid', count: count('paid') },
      { id: 'failed' as View, label: 'Failed', count: count('failed') },
      { id: 'refunded' as View, label: 'Refunded', count: count('refunded') },
      { id: 'all' as View, label: 'All', count: this.all().length },
    ];
  });

  protected readonly toPay = computed(() => {
    const due = dueInvoices(this.invoices());
    if (!due.length) return null;
    const overdue = due.filter((d) => d.overdue).length;
    const invoices = `${due.length} invoice${due.length === 1 ? '' : 's'}`;
    return {
      amount: due.reduce((sum, d) => sum + d.amount, 0),
      overdue: overdue > 0,
      text: overdue ? `${overdue} of ${invoices} overdue` : `${invoices} to pay`,
    };
  });

  protected readonly inr = inr;
  protected readonly invoiceFor = invoiceFor;

  constructor() {
    afterNextRender(() => this.load());
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .invoices()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (l) => this.invoices.set(l),
        error: (e) => this.error.set(apiErrorMessage(e)),
      });
  }
}
