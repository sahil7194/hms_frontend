import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { apiErrorMessage, apiFieldErrors } from '../../../core/api/api-error';
import { BillingService } from '../../../core/api/billing.service';
import { InvoiceCouponPreview } from '../../../core/models';
import { Icon } from '../../../shared/ui/icon';
import { inr } from '../../../shared/util/format';
import { Invoice } from './billing.models';
import { amountToPay, confirming, invoiceFor } from './payment-status';

/**
 * /billing/invoices/:id/pay — checkout for one unpaid invoice. Apply only prices the coupon; the button
 * in the summary uses it, and an invoice with nothing left to pay is then paid.
 */
@Component({
  selector: 'app-checkout-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Icon],
  templateUrl: './checkout-page.html',
})
export class CheckoutPage {
  private readonly api = inject(BillingService);

  /** Route param via withComponentInputBinding. */
  readonly id = input.required<string>();

  protected readonly invoice = signal<Invoice | null>(null);
  protected readonly error = signal<string | null>(null);

  protected readonly code = signal('');
  protected readonly preview = signal<InvoiceCouponPreview | null>(null);
  protected readonly couponError = signal<string | null>(null);
  protected readonly checking = signal(false);
  protected readonly saving = signal(false);

  protected readonly confirming = computed(() => (this.invoice() ? confirming(this.invoice()!) : 0));
  protected readonly toPay = computed(() => this.preview()?.to_pay ?? (this.invoice() ? amountToPay(this.invoice()!) : 0));
  protected readonly open = computed(() => ['issued', 'partially_paid'].includes(this.invoice()?.status ?? ''));
  /** Before any coupon. */
  protected readonly price = computed(() => (this.invoice() ? this.invoice()!.total_amount + this.invoice()!.discount_amount : 0));
  protected readonly discount = computed(() => {
    const p = this.preview();
    const i = this.invoice();
    if (p) return { code: p.code, amount: p.discount_amount };
    return i?.coupon_code ? { code: i.coupon_code, amount: i.discount_amount } : null;
  });
  protected readonly gst = computed(() => this.preview()?.tax_amount ?? this.invoice()?.tax_amount ?? 0);

  protected readonly inr = inr;
  protected readonly invoiceFor = invoiceFor;

  constructor() {
    afterNextRender(() => this.load());
  }

  load(): void {
    this.error.set(null);
    this.api.invoice(Number(this.id())).subscribe({
      next: (i) => this.invoice.set(i),
      error: (e) => this.error.set(apiErrorMessage(e)),
    });
  }

  protected onType(v: string): void {
    this.code.set(v.toUpperCase().trim());
    this.preview.set(null);
    this.couponError.set(null);
  }

  protected check(): void {
    if (!this.code() || this.checking()) return;
    this.couponError.set(null);
    this.checking.set(true);
    this.api
      .previewCoupon(Number(this.id()), this.code())
      .pipe(finalize(() => this.checking.set(false)))
      .subscribe({
        next: (p) => this.preview.set(p),
        error: (e) => this.refuse(e),
      });
  }

  protected useCoupon(): void {
    const p = this.preview();
    if (!p || this.saving()) return;
    this.saving.set(true);
    this.api
      .applyCoupon(Number(this.id()), p.code)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (i) => {
          this.preview.set(null);
          this.invoice.set(i);
        },
        error: (e) => this.refuse(e),
      });
  }

  private refuse(e: unknown): void {
    this.preview.set(null);
    this.couponError.set(apiFieldErrors(e)['coupon_code']?.[0] ?? apiErrorMessage(e));
  }
}
