import { ChangeDetectionStrategy, Component, OnInit, effect, inject, input, model, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription as RxSubscription, finalize } from 'rxjs';
import { apiErrorMessage } from '../../../core/api/api-error';
import { PlatformBillingService } from '../../../core/api/platform-billing.service';
import { CouponPreview } from '../../../core/models';

/**
 * Coupon code with Apply / Remove (§B2a). `applied` is the priced invoice, or null; it is checked again
 * when the plan or clinic changes. Call `ready()` before submitting: a typed code may not be applied yet.
 */
@Component({
  selector: 'app-coupon-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    <label for="coupon-code" class="label">Coupon code <span class="font-normal text-muted">(optional)</span></label>
    <div class="flex gap-2.5">
      <input id="coupon-code" type="text" maxlength="30" autocomplete="off" placeholder="Enter a code" aria-describedby="coupon-msg"
        class="input h-11 min-w-0 flex-1 font-mono font-bold uppercase placeholder:font-sans placeholder:font-normal placeholder:normal-case"
        [class]="message() ? 'border-danger' : applied() ? 'border-primary' : ''" [attr.aria-invalid]="!!message()"
        [ngModel]="code()" (ngModelChange)="onType($event)" (keydown.enter)="$event.preventDefault(); apply()" />
      <button type="button" class="btn-outline h-11 rounded-full px-5 font-semibold text-navy" [disabled]="checking() || !code()" (click)="applied() ? remove() : apply()">
        {{ checking() ? 'Checking…' : applied() ? 'Remove' : 'Apply' }}
      </button>
    </div>
    <p id="coupon-msg" aria-live="polite" class="mt-1.5 min-h-5 text-[13px] font-medium" [class]="message() ? 'text-danger' : 'text-primary-ink'">
      {{ message() ?? (applied() ? applied()!.detail + ' applied.' : '') }}
    </p>
  `,
})
export class CouponField implements OnInit {
  readonly planId = input.required<number | null>();
  readonly clinicId = input<number | null>(null);
  readonly applied = model<CouponPreview | null>(null);
  /** Why the code was refused; the parent sets it when saving fails on coupon_code. */
  readonly message = model<string | null>(null);

  private readonly api = inject(PlatformBillingService);
  protected readonly code = signal('');
  protected readonly checking = signal(false);
  private request: RxSubscription | undefined;
  private started = false;
  /** The typed code has been checked once, so a new plan or clinic checks it again. */
  private tried = false;

  constructor() {
    effect((onCleanup) => {
      this.planId();
      this.clinicId();
      untracked(() => {
        if (this.started && this.tried) this.apply();
        this.started = true;
      });
      onCleanup(() => this.request?.unsubscribe());
    });
  }

  ngOnInit(): void {
    this.code.set(this.applied()?.code ?? '');
    this.tried = !!this.applied();
  }

  /** True when nothing is typed or the code is applied; otherwise checks it, so the new total is seen first. */
  ready(): boolean {
    if (!this.code() || this.applied()) return true;
    if (!this.checking()) this.apply();
    return false;
  }

  protected onType(v: string): void {
    this.request?.unsubscribe();
    this.tried = false;
    this.code.set(v.toUpperCase().trim());
    this.applied.set(null);
    this.message.set(null);
  }

  protected remove(): void {
    this.onType('');
  }

  protected apply(): void {
    this.request?.unsubscribe();
    this.applied.set(null);
    this.message.set(null);
    const plan = this.planId();
    if (!this.code() || !plan) return;
    this.tried = true;
    this.checking.set(true);
    this.request = this.api
      .previewCoupon(this.code(), plan, this.clinicId() || null)
      .pipe(finalize(() => this.checking.set(false)))
      .subscribe({
        next: (p) => this.applied.set(p),
        error: (e) => this.message.set(e?.error?.errors?.coupon_code?.[0] ?? apiErrorMessage(e)),
      });
  }
}
