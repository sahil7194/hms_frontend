import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription as RxSubscription, finalize } from 'rxjs';
import { apiErrorMessage } from '../../../core/api/api-error';
import { PlatformBillingService } from '../../../core/api/platform-billing.service';
import { AuthService } from '../../../core/auth/auth.service';
import { CanDirective } from '../../../core/auth/has-permission.directive';
import { Coupon, CouponStatus, PageMeta } from '../../../core/models';
import { Icon } from '../../../shared/ui/icon';
import { Pagination } from '../../../shared/ui/pagination';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { capLabel, offLabel } from '../shared/billing-util';

type View = CouponStatus | '';

/** /platform/coupons — §B2a. */
@Component({
  selector: 'app-coupons-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, CanDirective, Icon, Pagination, StatusBadge],
  template: `
    <div class="flex flex-col gap-6 p-4 md:gap-7 md:px-8 md:py-10">
      <header class="flex flex-wrap items-center justify-between gap-3 md:items-end md:gap-5">
        <div class="max-w-[700px] md:flex-[1_1_420px]">
          <p class="mb-2.5 hidden text-[13px] font-semibold tracking-[0.08em] text-primary uppercase md:block">Billing</p>
          <h1 class="font-display text-[28px] leading-[1.18] font-semibold tracking-tight text-navy md:text-4xl">
            Coupons<span class="max-md:hidden">.</span> <span class="text-navy-muted max-md:hidden">Discounts your team applies when a plan is assigned or renewed.</span>
          </h1>
        </div>
        <a *appCan="'platform.coupon.create'" routerLink="/platform/coupons/new" class="btn-primary h-11 rounded-full px-5 text-[15px] font-semibold"><app-icon name="plus" />New coupon</a>
      </header>

      <div class="flex flex-wrap items-center gap-2.5">
        <div role="group" aria-label="Filter by status" class="-mx-4 flex min-w-0 flex-[1_1_100%] gap-2 overflow-x-auto px-4 py-1 md:mx-0 md:flex-[1_1_560px] md:flex-wrap md:px-0">
          @for (v of views(); track v.id) {
            <button type="button" [attr.aria-pressed]="view() === v.id" (click)="setView(v.id)"
              class="h-11 shrink-0 rounded-full border px-4 text-sm font-semibold"
              [class]="view() === v.id ? 'border-navy bg-navy text-white' : 'border-slate-300 bg-surface text-slate-700 hover:border-slate-400'">
              {{ v.label }} <span class="tabular-nums">{{ v.count }}</span>
            </button>
          }
        </div>
        <input type="search" aria-label="Search coupons" placeholder="Search by code" class="input h-11 flex-[1_1_240px] rounded-full px-4.5 md:max-w-[260px]"
          [ngModel]="search()" (ngModelChange)="onSearch($event)" />
      </div>

      @if (error(); as msg) {
        <div role="alert" class="flex items-center gap-2.5 rounded-md border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800">
          <app-icon name="alert" /><span class="flex-1">{{ msg }}</span><button type="button" class="font-semibold underline" (click)="load()">Retry</button>
        </div>
      }

      @if (rows().length) {
        <ul class="flex flex-col gap-3 md:hidden" [class.opacity-60]="loading()">
          @for (c of rows(); track c.id) {
            <li class="flex overflow-hidden rounded-2xl border border-border bg-surface">
              <span class="flex w-[104px] shrink-0 items-center justify-center border-r-2 border-dashed border-brand-light bg-primary-soft px-2 py-4 text-center font-display text-[22px] font-bold text-navy">{{ off(c) }}</span>
              <div class="flex min-w-0 flex-1 flex-col gap-1.5 p-4">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <strong class="font-mono text-[15px] break-all text-primary-ink">{{ c.code }}</strong>
                  <app-status-badge [status]="c.status" />
                </div>
                <p class="text-muted">{{ planText(c) }} · {{ cap(c) }}</p>
                <p class="text-muted">{{ c.valid_till ? 'Till ' + c.valid_till : 'No end date' }} · Used {{ c.used_count }}{{ c.max_uses === null ? '' : ' of ' + c.max_uses }}</p>
                @if (canEdit) { <a [routerLink]="['/platform/coupons', c.id]" [attr.aria-label]="'Edit ' + c.code" class="-mb-2 inline-flex h-11 items-center self-start font-semibold text-primary">Edit</a> }
              </div>
            </li>
          }
        </ul>
      }

      <div class="overflow-hidden rounded-3xl border border-border bg-surface shadow-xl shadow-navy/5" [class.max-md:hidden]="rows().length && !paged()">
        @if (rows().length) {
          <div class="relative hidden overflow-x-auto md:block">
            <table class="w-full min-w-[960px] text-sm">
              <thead>
                <tr class="bg-bg text-left text-[13px] text-muted">
                  <th scope="col" class="px-4 py-3.5 font-semibold">Coupon</th><th scope="col" class="px-4 py-3.5 font-semibold">Discount</th>
                  <th scope="col" class="px-4 py-3.5 font-semibold">Plans</th><th scope="col" class="px-4 py-3.5 font-semibold">Valid</th>
                  <th scope="col" class="px-4 py-3.5 font-semibold">Used</th><th scope="col" class="px-4 py-3.5 font-semibold">Status</th>
                  @if (canEdit) { <th scope="col" class="px-4 py-3.5"><span class="sr-only">Actions</span></th> }
                </tr>
              </thead>
              <tbody [class.opacity-60]="loading()">
                @for (c of rows(); track c.id) {
                  <tr class="border-t border-slate-100">
                    <th scope="row" class="px-4 py-4 text-left font-normal">
                      <span class="inline-block rounded-md border-[1.5px] border-dashed border-brand-light bg-mint-pale px-3 py-1 font-mono font-bold text-primary-ink">{{ c.code }}</span>
                      @if (c.description) { <span class="mt-1.5 block max-w-[260px] text-[13px] text-muted">{{ c.description }}</span> }
                    </th>
                    <td class="px-4 py-4"><strong class="block font-display text-lg font-semibold text-navy">{{ off(c) }}</strong><span class="text-[13px] text-muted">{{ cap(c) }}</span></td>
                    <td class="px-4 py-4">{{ planText(c) }}</td>
                    <td class="px-4 py-4 whitespace-nowrap tabular-nums"><span class="block">{{ c.valid_from }}</span><span class="text-[13px] text-muted">{{ c.valid_till ? 'to ' + c.valid_till : 'No end date' }}</span></td>
                    <td class="px-4 py-4">
                      @if (c.max_uses !== null) {
                        <span class="mb-1.5 block tabular-nums">{{ c.used_count }} of {{ c.max_uses }}</span>
                        <span class="block h-1.5 max-w-[140px] overflow-hidden rounded-full bg-slate-200"><span class="block h-full bg-primary" [style.width.%]="usedPercent(c)"></span></span>
                      } @else { <span class="tabular-nums">{{ c.used_count }} · no limit</span> }
                    </td>
                    <td class="px-4 py-4"><app-status-badge [status]="c.status" /></td>
                    @if (canEdit) { <td class="px-4 py-4 text-right"><a [routerLink]="['/platform/coupons', c.id]" [attr.aria-label]="'Edit ' + c.code" class="inline-flex h-11 items-center font-semibold text-primary hover:text-primary-hover">Edit</a></td> }
                  </tr>
                }
              </tbody>
            </table>
          </div>
          @if (paged()) { <app-pagination [meta]="meta()" noun="coupons" (page)="page.set($event); load()" /> }
        } @else {
          <div class="px-6 py-12 text-center">
            @if (loading()) { <p class="text-muted">Loading coupons…</p> }
            @else if (filtered()) {
              <p class="mb-3.5 font-display text-lg font-semibold text-navy">No coupons match.</p>
              <button type="button" class="btn-outline h-11 rounded-full px-5 font-semibold" (click)="clear()">Show all coupons</button>
            } @else if (!error()) {
              <p class="font-display text-lg font-semibold text-navy">No coupons yet.</p>
              <p class="mt-1 text-muted">Create one to give a clinic a discount on its next plan.</p>
            }
          </div>
        }
      </div>
    </div>
  `,
})
export class CouponsPage {
  private readonly api = inject(PlatformBillingService);

  protected readonly off = offLabel;
  protected readonly cap = capLabel;
  protected readonly canEdit = inject(AuthService).hasPermission('platform.coupon.update');

  protected readonly view = signal<View>('');
  protected readonly search = signal('');
  protected readonly page = signal(1);
  protected readonly rows = signal<Coupon[]>([]);
  protected readonly meta = signal<PageMeta | null>(null);
  protected readonly counts = signal<Partial<Record<CouponStatus | 'all', number>>>({});
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly paged = computed(() => (this.meta()?.total_pages ?? 1) > 1);
  protected readonly filtered = computed(() => !!this.view() || !!this.search().trim());
  protected readonly views = computed(() => {
    const n = this.counts();
    return [
      { id: '' as View, label: 'All', count: n.all },
      { id: 'active' as View, label: 'Active', count: n.active },
      { id: 'scheduled' as View, label: 'Scheduled', count: n.scheduled },
      { id: 'used_up' as View, label: 'Used up', count: n.used_up },
      { id: 'expired' as View, label: 'Expired', count: n.expired },
      { id: 'inactive' as View, label: 'Inactive', count: n.inactive },
    ];
  });

  private debounce: ReturnType<typeof setTimeout> | undefined;
  private request: RxSubscription | undefined;

  constructor() {
    afterNextRender(() => this.load());
    inject(DestroyRef).onDestroy(() => clearTimeout(this.debounce));
  }

  protected planText(c: Coupon): string {
    return c.plans.length ? c.plans.map((p) => p.name).join(', ') : 'All plans';
  }

  protected usedPercent(c: Coupon): number {
    return c.max_uses ? Math.min(100, (c.used_count / c.max_uses) * 100) : 0;
  }

  protected setView(v: View): void {
    this.view.set(v);
    this.page.set(1);
    this.load();
  }

  protected onSearch(q: string): void {
    this.search.set(q);
    this.page.set(1);
    clearTimeout(this.debounce);
    this.debounce = setTimeout(() => this.load(), 300);
  }

  protected clear(): void {
    this.search.set('');
    this.setView('');
  }

  load(): void {
    clearTimeout(this.debounce);
    const search = this.search().trim();
    this.loading.set(true);
    this.error.set(null);
    this.request?.unsubscribe(); // a slow older answer must not replace this one
    this.request = this.api
      .coupons({ status: this.view(), search, page: this.page() })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (r) => {
          this.rows.set(r.data);
          this.meta.set(r.meta ?? null);
        },
        error: (e) => this.error.set(apiErrorMessage(e)),
      });
    this.api.couponCounts(search).subscribe({ next: (n) => search === this.search().trim() && this.counts.set(n), error: () => {} });
  }
}
