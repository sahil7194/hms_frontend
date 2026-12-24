import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { apiErrorMessage } from '../../../core/api/api-error';
import { PlatformBillingService } from '../../../core/api/platform-billing.service';
import { CouponPreview, IdName, PlanWithCount, Subscription } from '../../../core/models';
import { Modal } from '../../../shared/ui/modal';
import { ToastService } from '../../../shared/ui/toast';
import { addDaysDmy, dmyToInput, inputToDmy, inr, todayDmy } from '../../../shared/util/format';
import { gstIn, limitsLabel, tillFor } from './billing-util';
import { CouponField } from './coupon-field';

/**
 * §B3.1 assign / renew (board B-Subscriptions → "Renew subscription").
 * `clinic` fixed (clinic detail) or picked from `clinics` (Subscriptions page). `current` sets the default start date.
 */
@Component({
  selector: 'app-subscription-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, CouponField, Modal],
  template: `
    <app-modal [open]="open()" [title]="current() ? 'Renew subscription' : 'Assign subscription'" [subtitle]="clinic()?.name" [width]="960" (closed)="closed.emit()">
      <div class="-mx-5 -my-4 flex flex-wrap">
        <div class="flex min-w-0 flex-[999_1_440px] flex-col gap-5 p-5 md:p-7">
          @if (clinics().length) {
            <div>
              <label for="s-clinic" class="label">Clinic</label>
              <select id="s-clinic" class="input h-11" [ngModel]="clinicId()" (ngModelChange)="clinicId.set(+$event); error.set(null)">
                <option [ngValue]="0" disabled>Choose a clinic</option>
                @for (c of clinics(); track c.id) { <option [ngValue]="c.id">{{ c.name }}</option> }
              </select>
            </div>
          }
          <fieldset>
            <legend class="label">Plan</legend>
            <div class="grid gap-3 sm:grid-cols-2">
              @for (p of activePlans(); track p.id) {
                <label class="cursor-pointer rounded-2xl border-[1.5px] px-4 py-3 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary"
                  [class]="planId() === p.id ? 'border-primary bg-mint-pale' : 'border-slate-300 hover:border-slate-400'">
                  <input type="radio" name="s-plan" class="sr-only" [checked]="planId() === p.id" (change)="planId.set(p.id); error.set(null)" />
                  <span class="block text-base font-semibold text-navy">{{ p.name }}</span>
                  <span class="block tabular-nums">{{ inr(p.price) }} / {{ months(p) }}</span>
                  <span class="block text-[13px] text-muted">{{ limits(p) }}</span>
                </label>
              }
            </div>
          </fieldset>
          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label for="s-from" class="label">Valid from</label>
              <input id="s-from" type="date" class="input h-11" [ngModel]="fromInput()" (ngModelChange)="fromInput.set($event); error.set(null)"
                [attr.aria-invalid]="!!error()" />
            </div>
            <fieldset>
              <legend class="label">Status</legend>
              <div class="flex h-11 items-center gap-4 text-sm">
                <label class="flex items-center gap-2"><input type="radio" name="s-status" class="accent-primary" [checked]="status() === 'active'" (change)="status.set('active')" />Active</label>
                <label class="flex items-center gap-2"><input type="radio" name="s-status" class="accent-primary" [checked]="status() === 'trial'" (change)="status.set('trial')" />Trial</label>
              </div>
            </fieldset>
          </div>
          <label class="flex items-center gap-2.5 text-sm"><input type="checkbox" class="size-4 accent-primary" [ngModel]="autoRenew()" (ngModelChange)="autoRenew.set($event)" />Auto-renew</label>
          @if (open()) {
            <app-coupon-field [planId]="planId()" [clinicId]="targetId()" [(applied)]="coupon" [(message)]="couponError" />
          }
        </div>

        <div class="flex min-w-0 flex-[1_1_300px] flex-col gap-3.5 bg-navy p-5 text-slate-300 md:p-7">
          @if (bill(); as b) {
            <div aria-live="polite">
              <p>Invoice total</p>
              <p class="font-display text-[40px] leading-tight font-bold tracking-tight text-white">{{ inr(b.total) }}</p>
            </div>
            <dl class="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2.5 border-t border-white/15 pt-4">
              <dt>{{ plan()!.name }} plan, {{ months(plan()!) }}</dt><dd class="text-right font-semibold text-white tabular-nums">{{ inr(plan()!.price) }}</dd>
              @if (coupon(); as c) {
                <dt class="font-semibold break-all text-mint-on-dark">Coupon {{ c.code }}</dt><dd class="text-right font-semibold text-mint-on-dark tabular-nums">{{ inr(-c.discount_amount) }}</dd>
              }
              <dt>GST included (18%)</dt><dd class="text-right font-semibold text-white tabular-nums">{{ inr(b.gst) }}</dd>
              <dt>Valid till</dt><dd class="text-right font-semibold text-white tabular-nums">{{ till() }}</dd>
            </dl>
          }
          <p class="mt-1 text-[13px] text-navy-soft">The invoice is created automatically.{{ coupon() ? ' The coupon applies to this invoice only, not to renewals.' : '' }}</p>
          <div class="mt-auto flex flex-col gap-2.5 pt-3">
            @if (error(); as e) { <p role="alert" class="rounded-md bg-red-50 px-3.5 py-2.5 text-[13px] text-red-800">{{ e }}</p> }
            <button type="button" class="btn-sun" [disabled]="saving() || !targetId() || !plan() || !fromInput()" (click)="save()">{{ saving() ? 'Creating…' : 'Create subscription' }}</button>
            <button type="button" class="btn h-11 rounded-full border border-white/30 text-[15px] font-semibold text-white hover:bg-white/10" (click)="closed.emit()">Cancel</button>
          </div>
        </div>
      </div>
    </app-modal>
  `,
})
export class SubscriptionDialog {
  readonly open = input(false);
  readonly plans = input<PlanWithCount[]>([]);
  readonly clinic = input<IdName | null>(null);
  readonly clinics = input<IdName[]>([]);
  /** The live subscription being renewed: start defaults to the day after it ends. */
  readonly current = input<Subscription | null>(null);
  readonly saved = output<Subscription>();
  readonly closed = output<void>();

  private readonly api = inject(PlatformBillingService);
  private readonly toasts = inject(ToastService);
  protected readonly inr = inr;
  protected readonly limits = limitsLabel;
  protected readonly months = (p: PlanWithCount) => `${p.validity_months} month${p.validity_months === 1 ? '' : 's'}`;

  protected readonly clinicId = signal(0);
  protected readonly planId = signal(0);
  protected readonly status = signal<'active' | 'trial'>('active');
  protected readonly fromInput = signal('');
  protected readonly autoRenew = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly coupon = signal<CouponPreview | null>(null);
  protected readonly couponError = signal<string | null>(null);
  private readonly couponField = viewChild(CouponField);

  protected readonly activePlans = computed(() => this.plans().filter((p) => p.is_active));
  protected readonly plan = computed(() => this.activePlans().find((p) => p.id === this.planId()) ?? null);
  protected readonly till = computed(() => {
    const from = inputToDmy(this.fromInput());
    const p = this.plan();
    return from && p ? tillFor(from, p.validity_months) : '—';
  });
  protected readonly bill = computed(() => {
    const p = this.plan();
    const c = this.coupon();
    if (!p) return null;
    return c ? { total: c.total_amount, gst: c.tax_amount } : { total: p.price, gst: gstIn(p.price) };
  });
  protected readonly targetId = computed(() => this.clinic()?.id ?? this.clinicId());

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const cur = this.current();
      const live = cur && (cur.status === 'active' || cur.status === 'trial');
      this.clinicId.set(0);
      this.planId.set(cur?.plan.id && this.activePlans().some((p) => p.id === cur.plan.id) ? cur.plan.id : (this.activePlans().find((p) => p.code === 'pro')?.id ?? this.activePlans()[0]?.id ?? 0));
      this.status.set('active');
      this.fromInput.set(dmyToInput(live ? addDaysDmy(cur.valid_till, 1) : todayDmy()));
      this.autoRenew.set(cur?.auto_renew ?? false);
      this.error.set(null);
      this.coupon.set(null);
      this.couponError.set(null);
    });
  }

  protected save(): void {
    const from = inputToDmy(this.fromInput());
    if (!from || !this.targetId() || !this.couponField()?.ready()) return;
    this.error.set(null);
    this.saving.set(true);
    this.api
      .assign(this.targetId(), {
        subscription_plan_id: this.planId(), status: this.status(), valid_from: from, auto_renew: this.autoRenew(),
        coupon_code: this.coupon()?.code ?? null,
      })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (s) => {
          this.toasts.ok(`${s.plan.name} subscription created for ${s.clinic.name} · invoice raised`);
          this.saved.emit(s);
        },
        error: (e) => {
          const refused = e?.error?.errors?.coupon_code?.[0];
          if (!refused) return this.error.set(apiErrorMessage(e));
          this.coupon.set(null);
          this.couponError.set(refused);
        },
      });
  }
}

/** PATCH valid_till — extend a live subscription. */
@Component({
  selector: 'app-extend-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Modal],
  template: `
    <app-modal [open]="!!sub()" title="Extend subscription" [subtitle]="sub() ? sub()!.clinic.name + ' · ' + sub()!.plan.name + ' · ends ' + sub()!.valid_till : ''" (closed)="closed.emit()">
      <label for="x-till" class="label">New end date</label>
      <input id="x-till" type="date" class="input h-10" [ngModel]="till()" (ngModelChange)="till.set($event); error.set(null)" />
      <div class="mt-2 flex flex-wrap gap-2">
        @for (d of [7, 15, 30]; track d) {
          <button type="button" class="btn-outline h-7 text-xs" (click)="bump(d)">+{{ d }} days</button>
        }
      </div>
      @if (error(); as e) { <p role="alert" class="mt-2 text-[13px] text-danger">{{ e }}</p> }
      <p class="mt-3 text-[13px] text-muted">No new invoice is raised for an extension.</p>
      <div class="mt-5 flex justify-end gap-2">
        <button type="button" class="btn-outline" (click)="closed.emit()">Cancel</button>
        <button type="button" class="btn-primary" [disabled]="saving() || !till()" (click)="save()">{{ saving() ? 'Saving…' : 'Extend' }}</button>
      </div>
    </app-modal>
  `,
})
export class ExtendDialog {
  readonly sub = input<Subscription | null>(null);
  readonly saved = output<Subscription>();
  readonly closed = output<void>();

  private readonly api = inject(PlatformBillingService);
  private readonly toasts = inject(ToastService);
  protected readonly till = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    effect(() => {
      const s = this.sub();
      if (s) {
        this.till.set(dmyToInput(addDaysDmy(s.valid_till, 30)));
        this.error.set(null);
      }
    });
  }

  protected bump(days: number): void {
    const s = this.sub();
    if (s) this.till.set(dmyToInput(addDaysDmy(s.valid_till, days)));
  }

  protected save(): void {
    const s = this.sub();
    const till = inputToDmy(this.till());
    if (!s || !till) return;
    this.saving.set(true);
    this.api
      .patchSubscription(s.id, { valid_till: till })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (u) => {
          this.toasts.ok(`${u.clinic.name} extended to ${u.valid_till}`);
          this.saved.emit(u);
        },
        error: (e) => this.error.set(apiErrorMessage(e)),
      });
  }
}
