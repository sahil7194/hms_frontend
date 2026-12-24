import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { apiErrorMessage, apiFieldErrors } from '../../../core/api/api-error';
import { PlatformBillingService } from '../../../core/api/platform-billing.service';
import { PlatformClinicsService } from '../../../core/api/platform-clinics.service';
import { AuthService } from '../../../core/auth/auth.service';
import { ClinicDetail, Invoice, Payment, PaymentMode, PaymentStatus } from '../../../core/models';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog';
import { FieldError } from '../../../shared/ui/field-error';
import { Icon } from '../../../shared/ui/icon';
import { Modal } from '../../../shared/ui/modal';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { ToastService } from '../../../shared/ui/toast';
import { stamp } from '../../../shared/util/account';
import { addressLine, dmyToInput, inputToDmy, inr } from '../../../shared/util/format';
import { GATEWAY_LABEL, MODE_LABEL } from '../shared/billing-util';
import { isOverdue } from './invoices-page';

const p2 = (n: number) => String(n).padStart(2, '0');
const nowLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
};

/** /platform/invoices/:id — §B4 detail + §B5 payments. Board B-InvoiceDetail. `?print=1` opens the print dialog. */
@Component({
  selector: 'app-platform-invoice-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, ConfirmDialog, FieldError, Icon, Modal, StatusBadge],
  templateUrl: './invoice-detail.html',
})
export class PlatformInvoiceDetailPage {
  readonly id = input.required<string>();
  readonly print = input<string>();

  private readonly api = inject(PlatformBillingService);
  private readonly clinicsApi = inject(PlatformClinicsService);
  private readonly auth = inject(AuthService);
  private readonly toasts = inject(ToastService);

  protected readonly addressLine = addressLine;
  protected readonly inr = inr;
  protected readonly stamp = stamp;
  protected readonly modeLabel = MODE_LABEL;
  protected readonly gateway = GATEWAY_LABEL;
  protected readonly modes = Object.keys(MODE_LABEL) as PaymentMode[];
  protected readonly canManage = this.auth.hasPermission('platform.invoice.manage');

  protected readonly invoice = signal<Invoice | null>(null);
  protected readonly clinic = signal<ClinicDetail | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly overdue = computed(() => {
    const i = this.invoice();
    return i ? isOverdue(i) : false;
  });
  protected readonly canPay = computed(() => this.canManage && (this.invoice()?.status === 'issued' || this.invoice()?.status === 'partially_paid'));
  protected readonly canVoid = computed(() => {
    const i = this.invoice();
    return this.canManage && !!i && i.status !== 'void' && !i.payments.some((p) => p.payment_status === 'success');
  });
  protected readonly payloadOpen = signal<number | null>(null);

  // record payment
  protected readonly amount = signal<number | null>(null);
  protected readonly mode = signal<PaymentMode>('upi');
  protected readonly ref = signal('');
  protected readonly paidAt = signal(nowLocal());
  protected readonly payErrors = signal<Record<string, string[]>>({});
  protected readonly paying = signal(false);

  // dialogs
  protected readonly confirmVoid = signal(false);
  protected readonly statusFor = signal<{ payment: Payment; to: PaymentStatus } | null>(null);
  protected readonly busy = signal(false);
  protected readonly editOpen = signal(false);
  protected readonly eSubtotal = signal<number | null>(null);
  protected readonly eTax = signal<number | null>(null);
  protected readonly eDue = signal('');
  protected readonly eNote = signal('');
  protected readonly eErrors = signal<Record<string, string[]>>({});

  constructor() {
    effect(() => this.load(Number(this.id())));
  }

  load(id = Number(this.id())): void {
    this.error.set(null);
    this.api.invoice(id).subscribe({
      next: (i) => {
        this.invoice.set(i);
        this.amount.set(i.balance || null);
        if (this.clinic()?.id !== i.clinic.id) {
          this.clinicsApi.get(i.clinic.id).subscribe({
            next: (c) => {
              this.clinic.set(c);
              if ((this.print() ?? new URLSearchParams(location.search).get('print')) === '1') setTimeout(() => window.print(), 300);
            },
            error: () => {},
          });
        }
      },
      error: (e) => this.error.set(apiErrorMessage(e)),
    });
  }

  protected printNow(): void {
    window.print();
  }

  protected modeText(p: Payment): string {
    return `${this.modeLabel[p.payment_mode] ?? p.payment_mode} · ${this.gateway(p.gateway)}`;
  }

  protected payloadJson(p: Payment): string {
    return JSON.stringify(p.gateway_payload ?? null, null, 2);
  }

  // ── payments ──
  protected recordPayment(): void {
    const i = this.invoice();
    if (!i) return;
    this.paying.set(true);
    this.payErrors.set({});
    this.api
      .recordPayment(i.id, { amount: Number(this.amount() ?? NaN), payment_mode: this.mode(), gateway_ref: this.ref().trim() || null, paid_at: `${this.paidAt()}:00` })
      .pipe(finalize(() => this.paying.set(false)))
      .subscribe({
        next: (p) => {
          this.toasts.ok(`${inr(p.amount)} recorded on ${i.invoice_number}`);
          this.ref.set('');
          this.paidAt.set(nowLocal());
          this.load();
        },
        error: (e) => {
          this.payErrors.set(apiFieldErrors(e));
          if (!Object.keys(apiFieldErrors(e)).length) this.toasts.error(e);
        },
      });
  }

  protected statusText(): { title: string; message: string; label: string; reason: boolean } {
    const s = this.statusFor();
    if (!s) return { title: '', message: '', label: '', reason: false };
    const amt = inr(s.payment.amount);
    if (s.to === 'refunded') return { title: `Mark ${amt} as refunded?`, message: 'The invoice’s paid amount and status are recalculated.', label: 'Mark refunded', reason: true };
    if (s.to === 'failed') return { title: `Mark ${amt} as failed?`, message: 'It no longer counts towards the invoice.', label: 'Mark failed', reason: true };
    return { title: `Mark ${amt} as received?`, message: 'It counts towards the invoice’s paid amount straight away.', label: 'Mark success', reason: false };
  }

  protected setPaymentStatus(reason: string): void {
    const s = this.statusFor();
    if (!s) return;
    this.busy.set(true);
    this.api
      .setPaymentStatus(s.payment.id, s.to, reason || undefined)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => {
          this.statusFor.set(null);
          this.toasts.ok(`Payment marked ${s.to}`);
          this.load();
        },
        error: (e) => this.toasts.error(e),
      });
  }

  // ── invoice actions ──
  protected issue(): void {
    const i = this.invoice();
    if (!i) return;
    this.busy.set(true);
    this.api
      .issueInvoice(i.id)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (u) => {
          this.invoice.set(u);
          this.amount.set(u.balance || null);
          this.toasts.ok(`${u.invoice_number} issued · visible to the clinic`);
        },
        error: (e) => this.toasts.error(e),
      });
  }

  protected doVoid(): void {
    const i = this.invoice();
    if (!i) return;
    this.busy.set(true);
    this.api
      .voidInvoice(i.id)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (u) => {
          this.invoice.set(u);
          this.confirmVoid.set(false);
          this.toasts.ok(`${u.invoice_number} voided`);
        },
        error: (e) => {
          this.confirmVoid.set(false);
          this.toasts.error(e);
        },
      });
  }

  protected openEdit(): void {
    const i = this.invoice();
    if (!i) return;
    this.eSubtotal.set(i.subtotal);
    this.eTax.set(i.tax_amount);
    this.eDue.set(dmyToInput(i.due_date));
    this.eNote.set(i.line_items?.[0]?.description ?? '');
    this.eErrors.set({});
    this.editOpen.set(true);
  }

  protected saveEdit(): void {
    const i = this.invoice();
    if (!i) return;
    this.busy.set(true);
    this.api
      .updateInvoice(i.id, {
        clinic_subscription_id: i.clinic_subscription_id ?? 0, subtotal: Number(this.eSubtotal() ?? NaN), tax_amount: Number(this.eTax() ?? NaN),
        due_date: inputToDmy(this.eDue()) ?? '', status: 'draft', note: this.eNote(),
      })
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (u) => {
          this.invoice.set(u);
          this.editOpen.set(false);
          this.toasts.ok('Draft updated');
        },
        error: (e) => {
          this.eErrors.set(apiFieldErrors(e));
          if (!Object.keys(apiFieldErrors(e)).length) this.toasts.error(e);
        },
      });
  }

  protected gst18(): void {
    this.eTax.set(Math.round(Number(this.eSubtotal() ?? 0) * 18) / 100);
  }
}
