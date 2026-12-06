import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { apiErrorMessage } from '../../../core/api/api-error';
import { PlatformBillingService, SubscriptionFilters } from '../../../core/api/platform-billing.service';
import { PlatformClinicsService } from '../../../core/api/platform-clinics.service';
import { IdName, PageMeta, PlanWithCount, Subscription, SubscriptionStatus } from '../../../core/models';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog';
import { Icon } from '../../../shared/ui/icon';
import { Pagination } from '../../../shared/ui/pagination';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { ToastService } from '../../../shared/ui/toast';
import { inr } from '../../../shared/util/format';
import { daysUntil, leftLabel } from '../shared/billing-util';
import { ExtendDialog, SubscriptionDialog } from '../shared/subscription-dialog';

type View = 'expiring' | SubscriptionStatus | '';

/** /platform/subscriptions — §B3, board B-Subscriptions. */
@Component({
  selector: 'app-subscriptions-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, ConfirmDialog, Icon, Pagination, StatusBadge, SubscriptionDialog, ExtendDialog],
  template: `
    <div class="flex flex-col gap-5 p-4 md:px-8 md:py-7">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div class="flex flex-col gap-1">
          <h1 class="text-2xl font-semibold">Subscriptions</h1>
          <p class="text-sm text-muted">A nightly job expires subscriptions past their end date.</p>
        </div>
        <button type="button" class="btn-primary h-10" (click)="openAssign(null)"><app-icon name="plus" />Assign subscription</button>
      </div>

      <div class="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter subscriptions">
        @for (v of views(); track v.id) {
          <button type="button" role="tab" [attr.aria-selected]="view() === v.id" (click)="setView(v.id)"
            class="rounded-full border px-3 py-1.5 text-[13px] font-medium"
            [class]="view() === v.id ? (v.id === 'expiring' ? 'border-red-300 bg-red-50 text-danger' : 'border-primary bg-primary-soft text-primary-ink') : 'border-border bg-surface text-muted hover:text-ink'">
            {{ v.label }}
          </button>
        }
        <span class="flex-1"></span>
        <select aria-label="Plan" class="input h-9 w-auto" [ngModel]="planId()" (ngModelChange)="planId.set($event); page.set(1); load()">
          <option [ngValue]="''">All plans</option>
          @for (p of plans(); track p.id) { <option [ngValue]="p.id">{{ p.name }}</option> }
        </select>
      </div>

      @if (error(); as msg) {
        <div role="alert" class="flex items-center gap-2.5 rounded-md border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800">
          <app-icon name="alert" /><span class="flex-1">{{ msg }}</span><button type="button" class="font-semibold underline" (click)="load()">Retry</button>
        </div>
      }

      <div class="card">
        <div class="hidden relative overflow-x-auto md:block">
          <table class="w-full min-w-[900px] text-sm">
            <thead><tr class="bg-slate-50 text-left text-xs text-muted">
              <th class="px-4 py-3 font-semibold">Clinic</th><th class="px-4 py-3 font-semibold">Plan</th><th class="px-4 py-3 font-semibold">Period</th>
              <th class="px-4 py-3 text-right font-semibold">Price</th><th class="px-4 py-3 font-semibold">Auto-renew</th><th class="px-4 py-3 font-semibold">Status</th>
              <th class="px-4 py-3 text-right font-semibold">Actions</th>
            </tr></thead>
            <tbody [class.opacity-60]="loading()">
              @for (s of rows(); track s.id) {
                <tr class="border-t border-slate-100">
                  <td class="px-4 py-3"><a [routerLink]="['/platform/clinics', s.clinic.id]" class="font-semibold hover:text-primary">{{ s.clinic.name }}</a></td>
                  <td class="px-4 py-3">{{ s.plan.name }}</td>
                  <td class="px-4 py-3">
                    <div class="tabular-nums">{{ s.valid_from }} → {{ s.valid_till }}</div>
                    @if (live(s)) { <div class="text-xs" [class]="daysUntil(s.valid_till) <= 10 ? 'font-semibold text-danger' : 'text-muted'">{{ leftLabel(s.valid_till) }}</div> }
                  </td>
                  <td class="px-4 py-3 text-right tabular-nums">{{ inr(s.price) }}</td>
                  <td class="px-4 py-3">
                    @if (live(s)) {
                      <button type="button" role="switch" [attr.aria-checked]="s.auto_renew" [attr.aria-label]="'Auto-renew for ' + s.clinic.name" (click)="toggleAuto(s)"
                        class="relative inline-flex h-5 w-9 items-center rounded-full transition" [class]="s.auto_renew ? 'bg-primary' : 'bg-slate-300'">
                        <span class="inline-block size-4 rounded-full bg-white shadow transition" [class]="s.auto_renew ? 'translate-x-[18px]' : 'translate-x-0.5'"></span>
                      </button>
                    } @else { <span class="text-muted">{{ s.auto_renew ? 'On' : 'Off' }}</span> }
                  </td>
                  <td class="px-4 py-3"><app-status-badge [status]="s.status" /></td>
                  <td class="px-4 py-3 text-right whitespace-nowrap">
                    @if (s.is_current) {
                      <button type="button" class="text-[13px] font-semibold text-primary hover:text-primary-hover" (click)="openAssign(s)">Renew</button>
                    }
                    @if (live(s)) {
                      <button type="button" class="ml-3 text-[13px] font-semibold text-primary hover:text-primary-hover" (click)="extending.set(s)">Extend</button>
                      <button type="button" class="ml-3 text-[13px] font-semibold text-danger" (click)="cancelling.set(s)">Cancel</button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="7" class="px-4 py-12 text-center text-muted">{{ loading() ? 'Loading…' : 'No subscriptions here.' }}</td></tr>
              }
            </tbody>
          </table>
        </div>
        <ul class="divide-y divide-slate-100 md:hidden">
          @for (s of rows(); track s.id) {
            <li class="flex flex-col gap-2 px-4 py-3">
              <div class="flex items-center gap-2">
                <a [routerLink]="['/platform/clinics', s.clinic.id]" class="flex-1 truncate font-semibold">{{ s.clinic.name }}</a>
                <app-status-badge [status]="s.status" />
              </div>
              <p class="text-[13px] text-muted">{{ s.plan.name }} · {{ inr(s.price) }} · {{ s.valid_from }} → {{ s.valid_till }}
                @if (live(s)) { · <span [class.text-danger]="daysUntil(s.valid_till) <= 10">{{ leftLabel(s.valid_till) }}</span> }</p>
              <div class="flex gap-4 text-[13px] font-semibold">
                @if (s.is_current) { <button type="button" class="text-primary" (click)="openAssign(s)">Renew</button> }
                @if (live(s)) { <button type="button" class="text-primary" (click)="extending.set(s)">Extend</button><button type="button" class="text-danger" (click)="cancelling.set(s)">Cancel</button> }
              </div>
            </li>
          } @empty {
            <li class="px-4 py-12 text-center text-muted">{{ loading() ? 'Loading…' : 'No subscriptions here.' }}</li>
          }
        </ul>
        <app-pagination [meta]="meta()" noun="subscriptions" (page)="page.set($event); load()" />
      </div>
    </div>

    <app-subscription-dialog [open]="assignOpen()" [plans]="plans()" [clinic]="assignFor()?.clinic ?? null" [clinics]="assignFor() ? [] : clinics()"
      [current]="assignFor()" (saved)="afterChange(); assignOpen.set(false)" (closed)="assignOpen.set(false)" />
    <app-extend-dialog [sub]="extending()" (saved)="extending.set(null); afterChange()" (closed)="extending.set(null)" />
    <app-confirm-dialog [open]="!!cancelling()" [title]="'Cancel ' + (cancelling()?.clinic?.name ?? '') + '’s subscription?'" confirmLabel="Cancel subscription"
      cancelLabel="Keep it" [danger]="true" [busy]="busy()" message="The clinic loses its plan straight away and staff get “Your plan has expired” until a new plan is assigned."
      (confirmed)="cancel()" (closed)="cancelling.set(null)" />
  `,
})
export class SubscriptionsPage {
  private readonly api = inject(PlatformBillingService);
  private readonly clinicsApi = inject(PlatformClinicsService);
  private readonly toasts = inject(ToastService);

  protected readonly inr = inr;
  protected readonly leftLabel = leftLabel;
  protected readonly daysUntil = daysUntil;

  protected readonly view = signal<View>('expiring');
  protected readonly planId = signal<number | ''>('');
  protected readonly page = signal(1);
  protected readonly rows = signal<Subscription[]>([]);
  protected readonly meta = signal<PageMeta | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly expiringCount = signal<number | null>(null);
  protected readonly plans = signal<PlanWithCount[]>([]);
  protected readonly clinics = signal<IdName[]>([]);

  protected readonly assignOpen = signal(false);
  protected readonly assignFor = signal<Subscription | null>(null);
  protected readonly extending = signal<Subscription | null>(null);
  protected readonly cancelling = signal<Subscription | null>(null);
  protected readonly busy = signal(false);

  protected readonly views = computed(() => [
    { id: 'expiring' as View, label: `Expiring in 30 days${this.expiringCount() !== null ? ' · ' + this.expiringCount() : ''}` },
    { id: 'active' as View, label: 'Active' },
    { id: 'trial' as View, label: 'Trial' },
    { id: 'expired' as View, label: 'Expired' },
    { id: 'cancelled' as View, label: 'Cancelled' },
    { id: '' as View, label: 'All' },
  ]);

  protected readonly live = (s: Subscription) => s.status === 'active' || s.status === 'trial';

  constructor() {
    afterNextRender(() => {
      this.load();
      this.api.plans().subscribe((p) => this.plans.set(p));
      this.clinicsApi.list({ per_page: 100 }).subscribe((r) =>
        this.clinics.set(r.data.filter((c) => c.status === 'active' || c.status === 'suspended').map((c) => ({ id: c.id, name: c.name }))),
      );
    });
  }

  protected setView(v: View): void {
    this.view.set(v);
    this.page.set(1);
    this.load();
  }

  load(): void {
    const v = this.view();
    const f: SubscriptionFilters = { plan_id: this.planId(), page: this.page() };
    if (v === 'expiring') f.expiring_in_days = 30;
    else f.status = v;
    this.loading.set(true);
    this.error.set(null);
    this.api
      .subscriptions(f)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (r) => {
          this.rows.set(r.data);
          this.meta.set(r.meta ?? null);
          if (v === 'expiring' && !this.planId()) this.expiringCount.set(r.meta?.total ?? r.data.length);
        },
        error: (e) => this.error.set(apiErrorMessage(e)),
      });
    if (v !== 'expiring' || this.planId()) {
      this.api.subscriptions({ expiring_in_days: 30, per_page: 1 }).subscribe((r) => this.expiringCount.set(r.meta?.total ?? 0));
    }
  }

  protected openAssign(s: Subscription | null): void {
    this.assignFor.set(s);
    this.assignOpen.set(true);
  }

  protected afterChange(): void {
    this.load();
  }

  protected toggleAuto(s: Subscription): void {
    this.api.patchSubscription(s.id, { auto_renew: !s.auto_renew }).subscribe({
      next: (u) => {
        this.rows.update((l) => l.map((x) => (x.id === u.id ? u : x)));
        this.toasts.ok(`Auto-renew ${u.auto_renew ? 'on' : 'off'} · ${u.clinic.name}`);
      },
      error: (e) => this.toasts.error(e),
    });
  }

  protected cancel(): void {
    const s = this.cancelling();
    if (!s) return;
    this.busy.set(true);
    this.api
      .cancelSubscription(s.id)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => {
          this.cancelling.set(null);
          this.toasts.ok(`${s.clinic.name}: subscription cancelled`);
          this.load();
        },
        error: (e) => this.toasts.error(e),
      });
  }
}
