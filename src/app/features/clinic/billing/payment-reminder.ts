import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { Logo } from '../../../shared/ui/logo';
import { fromDmy, inr } from '../../../shared/util/format';
import { PaymentReminderService } from './payment-reminder.service';
import { DueInvoice, invoiceFor } from './payment-status';

/** /payment-reminder — shown by paymentReminderGuard before the clinic app. It can always be skipped. */
@Component({
  selector: 'app-payment-reminder',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Logo],
  templateUrl: './payment-reminder.html',
})
export class PaymentReminderPage {
  protected readonly auth = inject(AuthService);
  private readonly reminders = inject(PaymentReminderService);
  private readonly router = inject(Router);

  private readonly due = signal<DueInvoice[]>([]);
  protected readonly first = computed<DueInvoice | null>(() => this.due()[0] ?? null);
  protected readonly others = computed(() => this.due().length - 1);

  /** The due date on the drawn calendar. */
  protected readonly calendar = computed(() => {
    const dmy = this.first()?.invoice.due_date;
    return dmy ? { day: dmy.slice(0, 2), month: fromDmy(dmy).toLocaleDateString('en-GB', { month: 'short' }).slice(0, 3).toUpperCase() } : { day: '₹', month: 'DUE' };
  });

  protected readonly message = computed(() => {
    const n = this.first()?.daysLeft ?? null;
    if (n === null) return 'You have an unpaid invoice.';
    if (n < 0) return `Your invoice was due ${n === -1 ? 'yesterday' : `${-n} days ago`}. If you have already paid, contact support so we can match it.`;
    return `Your invoice is due ${n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`}. Pay it now, or we’ll remind you again tomorrow.`;
  });

  protected readonly inr = inr;
  protected readonly invoiceFor = invoiceFor;

  constructor() {
    afterNextRender(() =>
      this.reminders.due().subscribe({
        next: (due) => (due.length ? this.due.set(due) : this.skip()),
        error: () => this.skip(),
      }),
    );
  }

  /** Replaces this page in history, so Back doesn't land on it again. */
  protected skip(): void {
    this.router.navigateByUrl(this.reminders.continueUrl(), { replaceUrl: true });
  }
}
