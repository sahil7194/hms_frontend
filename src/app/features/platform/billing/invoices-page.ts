import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { apiErrorMessage, apiFieldErrors } from '../../../core/api/api-error';
import { InvoiceFilters, PlatformBillingService } from '../../../core/api/platform-billing.service';
import { PlatformClinicsService } from '../../../core/api/platform-clinics.service';
import { CanDirective } from '../../../core/auth/has-permission.directive';
import { IdName, Invoice, InvoiceStatus, PageMeta, Subscription } from '../../../core/models';
import { FieldError } from '../../../shared/ui/field-error';
import { Icon } from '../../../shared/ui/icon';
import { Modal } from '../../../shared/ui/modal';
import { Pagination } from '../../../shared/ui/pagination';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { ToastService } from '../../../shared/ui/toast';
import { stampDate } from '../../../shared/util/account';
import { addDaysDmy, dmyToInput, inputToDmy, inr, todayDmy } from '../../../shared/util/format';
import { daysUntil } from '../shared/billing-util';

const money = (n: number) => Math.round(n * 100) / 100;
export const isOverdue = (i: Invoice) => (i.status === 'issued' || i.status === 'partially_paid') && !!i.due_date && daysUntil(i.due_date) < 0;

/** /platform/invoices — §B4, board B-Invoices. */
@Component({
  selector: 'app-invoices-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, CanDirective, FieldError, Icon, Modal, Pagination, StatusBadge],
  template: `
    <div class="flex flex-col gap-5 p-4 md:px-8 md:py-7">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div class="flex flex-col gap-1">
          <h1 class="text-2xl font-semibold">Invoices</h1>
          <p class="text-sm text-muted">Created automatically with each subscription. Never deleted – void instead.</p>
        </div>
        <button *appCan="'platform.invoice.manage'" type="button" class="btn-primary h-10" (click)="openManual()"><app-icon name="plus" />Manual invoice</button>
      </div>

      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
        @for (k of kpis(); track k.label) {
          <div class="card flex flex-col gap-1 p-4">
            <span class="text-[13px] text-muted">{{ k.label }}</span>
            <span class="text-[22px] font-bold tabular-nums" [class]="k.tone">{{ k.value }}</span>
          </div>
        }
      </div>

      @if (error(); as msg) {
        <div role="alert" class="flex items-center gap-2.5 rounded-md border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800">
          <app-icon name="alert" /><span class="flex-1">{{ msg }}</span><button type="button" class="font-semibold underline" (click)="load()">Retry</button>
        </div>
      }

      <div class="card">
        <div class="flex flex-wrap items-end gap-2.5 border-b border-border px-4 py-3.5">
          <select aria-label="Clinic" class="input h-[38px] w-auto" [ngModel]="clinicId()" (ngModelChange)="clinicId.set($event); reload()">
            <option [ngValue]="''">All clinics</option>
            @for (c of clinics(); track c.id) { <option [ngValue]="c.id">{{ c.name }}</option> }
          </select>
          <select aria-label="Status" class="input h-[38px] w-auto" [ngModel]="status()" (ngModelChange)="status.set($event); reload()">
            <option value="">All statuses</option>
            <option value="draft">Draft</option><option value="issued">Issued</option><option value="partially_paid">Partially paid</option>
            <option value="paid">Paid</option><option value="void">Void</option><option value="overdue">Overdue</option>
          </select>
          <label class="flex items-center gap-2 text-[13px] text-muted">From <input type="date" class="input h-[38px] w-auto" [ngModel]="from()" (ngModelChange)="from.set($event); reload()" /></label>
          <label class="flex items-center gap-2 text-[13px] text-muted">To <input type="date" class="input h-[38px] w-auto" [ngModel]="to()" (ngModelChange)="to.set($event); reload()" /></label>
        </div>
        <div class="hidden relative overflow-x-auto md:block">
          <table class="w-full min-w-[900px] text-sm">
            <thead><tr class="bg-slate-50 text-left text-xs text-muted">
              <th class="px-4 py-3 font-semibold">Invoice</th><th class="px-4 py-3 font-semibold">Clinic</th><th class="px-4 py-3 font-semibold">Issued</th>
              <th class="px-4 py-3 font-semibold">Due</th><th class="px-4 py-3 text-right font-semibold">Total</th><th class="px-4 py-3 text-right font-semibold">Balance</th>
              <th class="px-4 py-3 font-semibold">Status</th><th class="px-4 py-3"><span class="sr-only">PDF</span></th>
            </tr></thead>
            <tbody [class.opacity-60]="loading()">
              @for (i of rows(); track i.id) {
                <tr class="border-t border-slate-100">
                  <td class="px-4 py-3"><a [routerLink]="[i.id]" class="font-mono font-semibold text-primary hover:text-primary-hover">{{ i.invoice_number }}</a></td>
                  <td class="px-4 py-3"><a [routerLink]="['/platform/clinics', i.clinic.id]" class="hover:text-primary">{{ i.clinic.name }}</a></td>
                  <td class="px-4 py-3 tabular-nums">{{ i.issued_at ? stampDate(i.issued_at) : '–' }}</td>
                  <td class="px-4 py-3 tabular-nums" [class]="isOverdue(i) ? 'font-semibold text-danger' : ''">{{ i.due_date ?? '–' }}@if (isOverdue(i)) { <span class="block text-xs">Overdue</span> }</td>
                  <td class="px-4 py-3 text-right tabular-nums">{{ inr(i.total_amount) }}</td>
                  <td class="px-4 py-3 text-right font-medium tabular-nums">{{ inr(i.balance) }}</td>
                  <td class="px-4 py-3"><app-status-badge [status]="i.status" /></td>
                  <td class="px-4 py-3 text-right"><a [routerLink]="[i.id]" [queryParams]="{ print: 1 }" class="text-[13px] font-semibold text-primary hover:text-primary-hover">PDF</a></td>
                </tr>
              } @empty {
                <tr><td colspan="8" class="px-4 py-12 text-center text-muted">{{ loading() ? 'Loading…' : 'No invoices match these filters.' }}</td></tr>
              }
            </tbody>
          </table>
        </div>
        <ul class="divide-y divide-slate-100 md:hidden">
          @for (i of rows(); track i.id) {
            <li><a [routerLink]="[i.id]" class="flex items-center gap-3 px-4 py-3">
              <span class="min-w-0 flex-1">
                <span class="block font-mono text-[13px] font-semibold">{{ i.invoice_number }}</span>
                <span class="block truncate text-[13px] text-muted">{{ i.clinic.name }} · due {{ i.due_date ?? '–' }}</span>
              </span>
              <span class="text-right"><span class="block font-semibold tabular-nums">{{ inr(i.balance) }}</span><app-status-badge [status]="i.status" /></span>
            </a></li>
          } @empty {
            <li class="px-4 py-12 text-center text-muted">{{ loading() ? 'Loading…' : 'No invoices match these filters.' }}</li>
          }
        </ul>
        <app-pagination [meta]="meta()" noun="invoices" (page)="page.set($event); load()" />
      </div>
    </div>

    <app-modal [open]="manualOpen()" title="Manual invoice" subtitle="For a corrected or extra charge. Billing name and GSTIN are copied from the clinic." (closed)="manualOpen.set(false)">
      <div class="grid grid-cols-2 gap-4">
        <div class="col-span-2">
          <label for="m-clinic" class="label">Clinic</label>
          <select id="m-clinic" class="input h-10" [ngModel]="mClinic()" (ngModelChange)="pickClinic($event)">
            <option [ngValue]="0" disabled>Choose a clinic</option>
            @for (c of clinics(); track c.id) { <option [ngValue]="c.id">{{ c.name }}</option> }
          </select>
        </div>
        <div class="col-span-2">
          <label for="m-sub" class="label">Subscription</label>
          <select id="m-sub" class="input h-10" [ngModel]="mSub()" (ngModelChange)="mSub.set($event)" [disabled]="!mSubs().length">
            @for (s of mSubs(); track s.id) { <option [ngValue]="s.id">#{{ s.id }} · {{ s.plan.name }} · {{ s.valid_from }} → {{ s.valid_till }}</option> }
          </select>
          @if (mClinic() && !mSubs().length) { <p class="mt-1.5 text-[13px] text-muted">This clinic has no subscriptions yet.</p> }
          <app-field-error [server]="mErrors()['clinic_subscription_id']" />
        </div>
        <div class="col-span-2">
          <label for="m-note" class="label">Description</label>
          <input id="m-note" class="input h-10" [ngModel]="mNote()" (ngModelChange)="mNote.set($event)" placeholder="e.g. Extra 2 users · Dec 2026" />
        </div>
        <div>
          <label for="m-sub-total" class="label">Subtotal (₹)</label>
          <input id="m-sub-total" type="number" min="0" step="0.01" class="input h-10 tabular-nums" [ngModel]="mSubtotal()" (ngModelChange)="mSubtotal.set($event)" />
          <app-field-error [server]="mErrors()['subtotal']" />
        </div>
        <div>
          <label for="m-tax" class="label">GST (₹)</label>
          <div class="flex gap-2">
            <input id="m-tax" type="number" min="0" step="0.01" class="input h-10 tabular-nums" [ngModel]="mTax()" (ngModelChange)="mTax.set($event)" />
            <button type="button" class="btn-outline h-10 shrink-0 px-2.5 text-xs" (click)="gst18()">18%</button>
          </div>
          <app-field-error [server]="mErrors()['tax_amount']" />
        </div>
        <div>
          <label for="m-due" class="label">Due date</label>
          <input id="m-due" type="date" class="input h-10" [ngModel]="mDue()" (ngModelChange)="mDue.set($event)" />
          <app-field-error [server]="mErrors()['due_date']" />
        </div>
        <fieldset>
          <legend class="label">Save as</legend>
          <div class="flex gap-4 pt-2 text-sm">
            <label class="flex items-center gap-2"><input type="radio" name="m-status" class="accent-primary" [checked]="mStatus() === 'draft'" (change)="mStatus.set('draft')" />Draft</label>
            <label class="flex items-center gap-2"><input type="radio" name="m-status" class="accent-primary" [checked]="mStatus() === 'issued'" (change)="mStatus.set('issued')" />Issued</label>
          </div>
        </fieldset>
        <p class="col-span-2 rounded-md bg-bg px-3.5 py-2.5 text-sm">Total <strong class="tabular-nums">{{ inr(mTotal()) }}</strong></p>
      </div>
      <div class="mt-5 flex justify-end gap-2">
        <button type="button" class="btn-outline" (click)="manualOpen.set(false)">Cancel</button>
        <button type="button" class="btn-primary" [disabled]="mSaving() || !mSub()" (click)="saveManual()">{{ mSaving() ? 'Saving…' : 'Create invoice' }}</button>
      </div>
    </app-modal>
  `,
})
export class InvoicesPage {
  private readonly api = inject(PlatformBillingService);
  private readonly clinicsApi = inject(PlatformClinicsService);
  private readonly toasts = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly inr = inr;
  protected readonly stampDate = stampDate;
  protected readonly isOverdue = isOverdue;

  protected readonly clinicId = signal<number | ''>('');
  protected readonly status = signal<InvoiceStatus | 'overdue' | ''>('');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly page = signal(1);
  protected readonly rows = signal<Invoice[]>([]);
  protected readonly meta = signal<PageMeta | null>(null);
  protected readonly all = signal<Invoice[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly clinics = signal<IdName[]>([]);

  protected readonly kpis = computed(() => {
    const month = todayDmy().slice(3);
    const live = this.all().filter((i) => i.status !== 'void' && i.status !== 'draft');
    const thisMonth = live.filter((i) => i.issued_at && `${i.issued_at.slice(5, 7)}-${i.issued_at.slice(0, 4)}` === month);
    const collected = this.all()
      .flatMap((i) => i.payments)
      .filter((p) => p.payment_status === 'success' && p.paid_at && `${p.paid_at.slice(5, 7)}-${p.paid_at.slice(0, 4)}` === month)
      .reduce((n, p) => n + p.amount, 0);
    return [
      { label: 'Billed this month', value: inr(thisMonth.reduce((n, i) => n + i.total_amount, 0)), tone: '' },
      { label: 'Collected this month', value: inr(collected), tone: 'text-green-800' },
      { label: 'Outstanding', value: inr(live.reduce((n, i) => n + i.balance, 0)), tone: 'text-warning' },
      { label: 'Overdue invoices', value: String(live.filter(isOverdue).length), tone: 'text-danger' },
    ];
  });

  // manual invoice
  protected readonly manualOpen = signal(false);
  protected readonly mClinic = signal(0);
  protected readonly mSubs = signal<Subscription[]>([]);
  protected readonly mSub = signal(0);
  protected readonly mNote = signal('');
  protected readonly mSubtotal = signal<number | null>(null);
  protected readonly mTax = signal<number | null>(null);
  protected readonly mDue = signal('');
  protected readonly mStatus = signal<'draft' | 'issued'>('draft');
  protected readonly mSaving = signal(false);
  protected readonly mErrors = signal<Record<string, string[]>>({});
  protected readonly mTotal = computed(() => money(Number(this.mSubtotal() ?? 0) + Number(this.mTax() ?? 0)));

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
    const st = this.status();
    const f: InvoiceFilters = {
      clinic_id: this.clinicId(), status: st === 'overdue' ? '' : st, overdue: st === 'overdue' || '', page: this.page(),
      from: inputToDmy(this.from()) ?? '', to: inputToDmy(this.to()) ?? '',
    };
    this.loading.set(true);
    this.error.set(null);
    this.api
      .invoices(f)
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
    this.api.invoices({ per_page: 100 }).subscribe((r) => this.all.set(r.data));
  }

  protected openManual(): void {
    this.mClinic.set(0);
    this.mSubs.set([]);
    this.mSub.set(0);
    this.mNote.set('');
    this.mSubtotal.set(null);
    this.mTax.set(null);
    this.mDue.set(dmyToInput(addDaysDmy(todayDmy(), 14)));
    this.mStatus.set('draft');
    this.mErrors.set({});
    this.manualOpen.set(true);
  }

  protected pickClinic(id: number): void {
    this.mClinic.set(id);
    this.mSubs.set([]);
    this.mSub.set(0);
    this.api.clinicSubscriptions(id).subscribe((s) => {
      this.mSubs.set(s);
      this.mSub.set(s.find((x) => x.is_current)?.id ?? s[0]?.id ?? 0);
    });
  }

  protected gst18(): void {
    this.mTax.set(money(Number(this.mSubtotal() ?? 0) * 0.18));
  }

  protected saveManual(): void {
    this.mSaving.set(true);
    this.mErrors.set({});
    this.api
      .createInvoice({
        clinic_subscription_id: this.mSub(), subtotal: Number(this.mSubtotal() ?? NaN), tax_amount: Number(this.mTax() ?? NaN),
        due_date: inputToDmy(this.mDue()) ?? '', status: this.mStatus(), note: this.mNote(),
      })
      .pipe(finalize(() => this.mSaving.set(false)))
      .subscribe({
        next: (i) => {
          this.manualOpen.set(false);
          this.toasts.ok(`${i.invoice_number} created as ${i.status}`);
          this.router.navigate(['/platform/invoices', i.id]);
        },
        error: (e) => {
          this.mErrors.set(apiFieldErrors(e));
          if (!Object.keys(apiFieldErrors(e)).length) this.toasts.error(e);
        },
      });
  }
}
