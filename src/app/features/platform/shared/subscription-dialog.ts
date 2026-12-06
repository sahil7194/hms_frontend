import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { apiErrorMessage } from '../../../core/api/api-error';
import { PlatformBillingService } from '../../../core/api/platform-billing.service';
import { IdName, PlanWithCount, Subscription } from '../../../core/models';
import { Modal } from '../../../shared/ui/modal';
import { ToastService } from '../../../shared/ui/toast';
import { addDaysDmy, dmyToInput, inputToDmy, inr, todayDmy } from '../../../shared/util/format';
import { limitsLabel, tillFor } from './billing-util';

/**
 * §B3.1 assign / renew (board B-Subscriptions → "Renew subscription").
 * `clinic` fixed (clinic detail) or picked from `clinics` (Subscriptions page). `current` sets the default start date.
 */
@Component({
  selector: 'app-subscription-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Modal],
  template: `
    <app-modal [open]="open()" [title]="current() ? 'Renew subscription' : 'Assign subscription'" (closed)="closed.emit()">
      <div class="flex flex-col gap-4">
        @if (clinics().length) {
          <div>
            <label for="s-clinic" class="label">Clinic</label>
            <select id="s-clinic" class="input h-10" [ngModel]="clinicId()" (ngModelChange)="clinicId.set(+$event); error.set(null)">
              <option [ngValue]="0" disabled>Choose a clinic</option>
              @for (c of clinics(); track c.id) { <option [ngValue]="c.id">{{ c.name }}</option> }
            </select>
          </div>
        } @else if (clinic(); as c) {
          <div><span class="label">Clinic</span><p class="text-sm font-medium">{{ c.name }}</p></div>
        }
        <div>
          <label for="s-plan" class="label">Plan</label>
          <select id="s-plan" class="input h-10" [ngModel]="planId()" (ngModelChange)="planId.set(+$event); error.set(null)">
            @for (p of activePlans(); track p.id) { <option [ngValue]="p.id">{{ p.name }} – {{ inr(p.price) }} / {{ p.validity_months }} month{{ p.validity_months === 1 ? '' : 's' }}</option> }
          </select>
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <fieldset>
            <legend class="label">Status</legend>
            <div class="flex gap-4 pt-1 text-sm">
              <label class="flex items-center gap-2"><input type="radio" name="s-status" class="accent-primary" [checked]="status() === 'active'" (change)="status.set('active')" />Active</label>
              <label class="flex items-center gap-2"><input type="radio" name="s-status" class="accent-primary" [checked]="status() === 'trial'" (change)="status.set('trial')" />Trial</label>
            </div>
          </fieldset>
          <div>
            <label for="s-from" class="label">Valid from</label>
            <input id="s-from" type="date" class="input h-10" [ngModel]="fromInput()" (ngModelChange)="fromInput.set($event); error.set(null)"
              [attr.aria-invalid]="!!error()" />
          </div>
        </div>
        @if (error(); as e) { <p role="alert" class="-mt-2 text-[13px] text-danger">{{ e }}</p> }
        <label class="flex items-center gap-2.5 text-sm"><input type="checkbox" class="size-4 accent-primary" [ngModel]="autoRenew()" (ngModelChange)="autoRenew.set($event)" />Auto-renew</label>
        @if (plan(); as p) {
          <dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-md bg-bg px-4 py-3 text-sm">
            <dt class="text-muted">Valid till (computed)</dt><dd class="font-medium tabular-nums">{{ till() }}</dd>
            <dt class="text-muted">Price snapshot</dt><dd class="font-medium tabular-nums">{{ inr(p.price) }}</dd>
            <dt class="text-muted">Limits snapshot</dt><dd>{{ limits(p) }}</dd>
          </dl>
        }
        <p class="text-[13px] text-muted">An invoice will be created automatically.</p>
      </div>
      <div class="mt-5 flex justify-end gap-2">
        <button type="button" class="btn-outline" (click)="closed.emit()">Cancel</button>
        <button type="button" class="btn-primary" [disabled]="saving() || !targetId() || !plan() || !fromInput()" (click)="save()">{{ saving() ? 'Creating…' : 'Create subscription' }}</button>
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

  protected readonly clinicId = signal(0);
  protected readonly planId = signal(0);
  protected readonly status = signal<'active' | 'trial'>('active');
  protected readonly fromInput = signal('');
  protected readonly autoRenew = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly activePlans = computed(() => this.plans().filter((p) => p.is_active));
  protected readonly plan = computed(() => this.activePlans().find((p) => p.id === this.planId()) ?? null);
  protected readonly till = computed(() => {
    const from = inputToDmy(this.fromInput());
    const p = this.plan();
    return from && p ? tillFor(from, p.validity_months) : '—';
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
    });
  }

  protected save(): void {
    const from = inputToDmy(this.fromInput());
    if (!from || !this.targetId()) return;
    this.saving.set(true);
    this.api
      .assign(this.targetId(), { subscription_plan_id: this.planId(), status: this.status(), valid_from: from, auto_renew: this.autoRenew() })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (s) => {
          this.toasts.ok(`${s.plan.name} subscription created for ${s.clinic.name} · invoice raised`);
          this.saved.emit(s);
        },
        error: (e) => this.error.set(apiErrorMessage(e)),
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
