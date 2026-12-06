import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { apiErrorMessage } from '../../../core/api/api-error';
import { PaymentDetail, PaymentFilters, PlatformBillingService } from '../../../core/api/platform-billing.service';
import { PlatformClinicsService } from '../../../core/api/platform-clinics.service';
import { AuthService } from '../../../core/auth/auth.service';
import { IdName, PageMeta, Payment, PaymentMode, PaymentStatus } from '../../../core/models';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog';
import { Icon } from '../../../shared/ui/icon';
import { Modal } from '../../../shared/ui/modal';
import { Pagination } from '../../../shared/ui/pagination';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { ToastService } from '../../../shared/ui/toast';
import { stamp } from '../../../shared/util/account';
import { inputToDmy, inr } from '../../../shared/util/format';
import { GATEWAY_LABEL, MODE_LABEL } from '../shared/billing-util';

/** /platform/payments — §B5, board B-Payments. */
@Component({
  selector: 'app-payments-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, ConfirmDialog, Icon, Modal, Pagination, StatusBadge],
  template: `
    <div class="flex flex-col gap-5 p-4 md:px-8 md:py-7">
      <div class="flex flex-col gap-1">
        <h1 class="text-2xl font-semibold">Payments</h1>
        <p class="text-sm text-muted">Every payment against every invoice. Record new ones from the invoice page.</p>
      </div>

      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
        @for (k of kpis(); track k.label) {
          <div class="card flex flex-col gap-1 p-4">
            <span class="text-[13px] text-muted">{{ k.label }}</span>
            <span class="text-xl font-semibold tabular-nums" [class]="k.tone">{{ k.value }}</span>
          </div>
        }
      </div>

      @if (error(); as msg) {
        <div role="alert" class="flex items-center gap-2.5 rounded-md border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800">
          <app-icon name="alert" /><span class="flex-1">{{ msg }}</span><button type="button" class="font-semibold underline" (click)="load()">Retry</button>
        </div>
      }

      <section class="card">
        <div class="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
          <select aria-label="Clinic" class="input h-[38px] w-auto" [ngModel]="clinicId()" (ngModelChange)="clinicId.set($event); reload()">
            <option [ngValue]="''">All clinics</option>
            @for (c of clinics(); track c.id) { <option [ngValue]="c.id">{{ c.name }}</option> }
          </select>
          <select aria-label="Status" class="input h-[38px] w-auto" [ngModel]="status()" (ngModelChange)="status.set($event); reload()">
            <option [ngValue]="''">Any status</option>
            @for (s of statuses; track s) { <option [ngValue]="s">{{ statusLabel(s) }}</option> }
          </select>
          <select aria-label="Mode" class="input h-[38px] w-auto" [ngModel]="mode()" (ngModelChange)="mode.set($event); reload()">
            <option [ngValue]="''">Any mode</option>
            @for (m of modes; track m) { <option [ngValue]="m">{{ modeLabel[m] }}</option> }
          </select>
          <label class="flex items-center gap-2 text-[13px] text-muted">From <input type="date" class="input h-[38px] w-auto" [ngModel]="from()" (ngModelChange)="from.set($event); reload()" /></label>
          <label class="flex items-center gap-2 text-[13px] text-muted">To <input type="date" class="input h-[38px] w-auto" [ngModel]="to()" (ngModelChange)="to.set($event); reload()" /></label>
        </div>

        <div class="hidden relative overflow-x-auto md:block">
          <table class="w-full text-sm">
            <thead>
              <tr class="border-b border-border text-left text-xs text-muted">
                <th class="px-4 py-2.5 font-semibold">Paid at</th><th class="px-4 py-2.5 font-semibold">Invoice · clinic</th>
                <th class="px-4 py-2.5 font-semibold">Mode</th><th class="px-4 py-2.5 font-semibold">Gateway · reference</th>
                <th class="px-4 py-2.5 text-right font-semibold">Amount</th><th class="px-4 py-2.5 font-semibold">Status</th><th class="px-4 py-2.5"></th>
              </tr>
            </thead>
            <tbody [class.opacity-60]="loading()">
              @for (p of rows(); track p.id) {
                <tr class="border-b border-slate-100 last:border-0">
                  <td class="px-4 py-3 whitespace-nowrap tabular-nums">{{ stamp(p.paid_at ?? p.created_at) }}</td>
                  <td class="px-4 py-3">
                    @if (p.invoice) { <a [routerLink]="['/platform/invoices', p.invoice.id]" class="font-mono font-medium hover:text-primary">{{ p.invoice.invoice_number }}</a> }
                    <div class="text-[13px] text-muted">{{ p.clinic?.name }}</div>
                  </td>
                  <td class="px-4 py-3">{{ modeLabel[p.payment_mode] ?? p.payment_mode }}</td>
                  <td class="px-4 py-3">{{ gateway(p.gateway) }} · <span class="font-mono text-[13px]">{{ p.gateway_ref ?? '—' }}</span></td>
                  <td class="px-4 py-3 text-right font-semibold tabular-nums">{{ inr(p.amount) }}</td>
                  <td class="px-4 py-3"><app-status-badge [status]="p.payment_status" /></td>
                  <td class="px-4 py-3">
                    <div class="flex justify-end gap-3 text-[13px] font-semibold whitespace-nowrap">
                      @if (canManage && p.payment_status === 'pending') {
                        <button type="button" class="text-primary" (click)="ask(p, 'success')">Success</button>
                        <button type="button" class="text-danger" (click)="ask(p, 'failed')">Failed</button>
                      }
                      @if (canManage && p.payment_status === 'success') { <button type="button" class="text-danger" (click)="ask(p, 'refunded')">Refund</button> }
                      <button type="button" class="text-muted hover:text-ink" (click)="openDetail(p)">Details</button>
                    </div>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="7" class="px-4 py-12 text-center text-muted">{{ loading() ? 'Loading…' : 'No payments match these filters.' }}</td></tr>
              }
            </tbody>
          </table>
        </div>

        <ul class="divide-y divide-slate-100 md:hidden">
          @for (p of rows(); track p.id) {
            <li>
              <button type="button" class="flex w-full items-center gap-3 px-4 py-3 text-left" (click)="openDetail(p)">
                <span class="min-w-0 flex-1">
                  <span class="block font-semibold tabular-nums">{{ inr(p.amount) }} <span class="font-normal text-muted">· {{ modeLabel[p.payment_mode] }}</span></span>
                  <span class="block truncate text-[13px] text-muted">{{ p.invoice?.invoice_number }} · {{ p.clinic?.name }} · {{ stamp(p.paid_at ?? p.created_at) }}</span>
                </span>
                <app-status-badge [status]="p.payment_status" />
              </button>
            </li>
          } @empty {
            <li class="px-4 py-12 text-center text-muted">{{ loading() ? 'Loading…' : 'No payments match these filters.' }}</li>
          }
        </ul>
        <app-pagination [meta]="meta()" noun="payments" (page)="page.set($event); load()" />
      </section>
    </div>

    @if (statusFor(); as s) {
      @let t = statusText();
      <app-confirm-dialog [open]="true" [title]="t.title" [message]="t.message" [confirmLabel]="t.label" [danger]="s.to !== 'success'" [askReason]="t.reason"
        reasonPlaceholder="e.g. cheque bounced" [busy]="busy()" (confirmed)="setStatus($event)" (closed)="statusFor.set(null)" />
    }

    <app-modal [open]="!!detail()" [title]="detailTitle()" subtitle="Payment detail" [wide]="true" (closed)="detail.set(null)">
      @if (detail(); as d) {
        <dl class="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-sm">
          <dt class="text-muted">Status</dt><dd><app-status-badge [status]="d.payment_status" /></dd>
          @if (d.status_reason) { <dt class="text-muted">Reason</dt><dd>{{ d.status_reason }}</dd> }
          <dt class="text-muted">Invoice</dt>
          <dd>@if (d.invoice) { <a [routerLink]="['/platform/invoices', d.invoice.id]" class="font-mono text-primary" (click)="detail.set(null)">{{ d.invoice.invoice_number }}</a> } · {{ d.clinic?.name }}</dd>
          <dt class="text-muted">Mode</dt><dd>{{ modeLabel[d.payment_mode] }} · {{ gateway(d.gateway) }}</dd>
          <dt class="text-muted">Reference</dt><dd class="font-mono">{{ d.gateway_ref ?? '—' }}</dd>
          <dt class="text-muted">Paid at</dt><dd class="tabular-nums">{{ d.paid_at ? stamp(d.paid_at) : '—' }}</dd>
          <dt class="text-muted">Recorded</dt><dd class="tabular-nums">{{ stamp(d.created_at) }}</dd>
        </dl>
        <h3 class="mt-5 mb-2 text-sm font-semibold">Gateway payload</h3>
        @if (d.gateway_payload) {
          <pre class="relative overflow-x-auto rounded-md bg-slate-900 p-3 text-xs text-slate-100">{{ json(d.gateway_payload) }}</pre>
        } @else {
          <p class="text-[13px] text-muted">None – recorded manually.</p>
        }
      }
    </app-modal>
  `,
})
export class PaymentsPage {
  private readonly api = inject(PlatformBillingService);
  private readonly clinicsApi = inject(PlatformClinicsService);
  private readonly toasts = inject(ToastService);

  protected readonly inr = inr;
  protected readonly stamp = stamp;
  protected readonly modeLabel = MODE_LABEL;
  protected readonly gateway = GATEWAY_LABEL;
  protected readonly modes = Object.keys(MODE_LABEL) as PaymentMode[];
  protected readonly statuses: PaymentStatus[] = ['success', 'pending', 'failed', 'refunded'];
  protected statusLabel(s: string): string {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  protected readonly canManage = inject(AuthService).hasPermission('platform.invoice.manage');

  protected readonly clinicId = signal<number | ''>('');
  protected readonly status = signal<PaymentStatus | ''>('');
  protected readonly mode = signal<PaymentMode | ''>('');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly page = signal(1);
  protected readonly rows = signal<Payment[]>([]);
  protected readonly meta = signal<PageMeta | null>(null);
  protected readonly all = signal<Payment[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly clinics = signal<IdName[]>([]);

  protected readonly statusFor = signal<{ payment: Payment; to: PaymentStatus } | null>(null);
  protected readonly busy = signal(false);
  protected readonly detail = signal<PaymentDetail | null>(null);
  protected readonly detailTitle = computed(() => {
    const d = this.detail();
    return d ? `${inr(d.amount)} · #${d.id}` : 'Payment';
  });

  protected readonly kpis = computed(() => {
    const sum = (s: PaymentStatus) => this.all().filter((p) => p.payment_status === s).reduce((n, p) => n + p.amount, 0);
    const count = (s: PaymentStatus) => this.all().filter((p) => p.payment_status === s).length;
    return [
      { label: 'Received', value: inr(sum('success')), tone: 'text-green-800' },
      { label: `Pending (${count('pending')})`, value: inr(sum('pending')), tone: 'text-warning' },
      { label: `Failed (${count('failed')})`, value: inr(sum('failed')), tone: 'text-danger' },
      { label: `Refunded (${count('refunded')})`, value: inr(sum('refunded')), tone: '' },
    ];
  });

  constructor() {
    afterNextRender(() => {
      this.load();
      this.loadAll();
      this.clinicsApi.list({ per_page: 100 }).subscribe((r) => this.clinics.set(r.data.map((c) => ({ id: c.id, name: c.name }))));
    });
  }

  protected reload(): void {
    this.page.set(1);
    this.load();
  }

  load(): void {
    const f: PaymentFilters = {
      clinic_id: this.clinicId(), payment_status: this.status(), payment_mode: this.mode(), page: this.page(),
      from: inputToDmy(this.from()) ?? '', to: inputToDmy(this.to()) ?? '',
    };
    this.loading.set(true);
    this.error.set(null);
    this.api
      .payments(f)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (r) => {
          this.rows.set(r.data);
          this.meta.set(r.meta ?? null);
        },
        error: (e) => this.error.set(apiErrorMessage(e)),
      });
  }

  private loadAll(): void {
    this.api.payments({ per_page: 100 }).subscribe({ next: (r) => this.all.set(r.data), error: () => {} });
  }

  protected json(v: unknown): string {
    return JSON.stringify(v, null, 2);
  }

  protected openDetail(p: Payment): void {
    this.api.payment(p.id).subscribe({ next: (d) => this.detail.set({ ...d, invoice: d.invoice ?? p.invoice, clinic: d.clinic ?? p.clinic }), error: (e) => this.toasts.error(e) });
  }

  protected ask(p: Payment, to: PaymentStatus): void {
    this.statusFor.set({ payment: p, to });
  }

  protected statusText(): { title: string; message: string; label: string; reason: boolean } {
    const s = this.statusFor();
    if (!s) return { title: '', message: '', label: '', reason: false };
    const amt = inr(s.payment.amount);
    if (s.to === 'refunded') return { title: `Refund ${amt}?`, message: 'The invoice’s paid amount and status are recalculated.', label: 'Mark refunded', reason: true };
    if (s.to === 'failed') return { title: `Mark ${amt} as failed?`, message: 'It no longer counts towards the invoice.', label: 'Mark failed', reason: true };
    return { title: `Mark ${amt} as received?`, message: 'It counts towards the invoice straight away.', label: 'Mark success', reason: false };
  }

  protected setStatus(reason: string): void {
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
          this.loadAll();
        },
        error: (e) => this.toasts.error(e),
      });
  }
}
