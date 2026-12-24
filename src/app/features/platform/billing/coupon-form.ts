import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { apiErrorMessage } from '../../../core/api/api-error';
import { PlatformBillingService } from '../../../core/api/platform-billing.service';
import { AuthService } from '../../../core/auth/auth.service';
import { Coupon, CouponInput, DiscountType, PlanWithCount } from '../../../core/models';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog';
import { FieldError } from '../../../shared/ui/field-error';
import { Icon } from '../../../shared/ui/icon';
import { ToastService } from '../../../shared/ui/toast';
import { dmyToInput, inputToDmy, inr, todayDmy } from '../../../shared/util/format';
import { capLabel, discountOn, gstIn, offLabel } from '../shared/billing-util';

const wholeNumber = [Validators.min(1), Validators.pattern(/^\d*$/)];
const num = (x: number | null | string) => (x === null || x === '' ? null : Number(x));

/** /platform/coupons/new and /platform/coupons/:id — §B2a.1. */
@Component({
  selector: 'app-coupon-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, ConfirmDialog, FieldError, Icon],
  templateUrl: './coupon-form.html',
})
export class CouponFormPage {
  /** Missing on /new. */
  readonly id = input<string>();

  private readonly api = inject(PlatformBillingService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly inr = inr;
  protected readonly types: { id: DiscountType; label: string }[] = [
    { id: 'percent', label: 'Percentage' },
    { id: 'flat', label: 'Fixed amount' },
  ];
  protected readonly canDelete = this.auth.hasPermission('platform.coupon.delete');

  protected readonly coupon = signal<Coupon | null>(null);
  protected readonly plans = signal<PlanWithCount[]>([]);
  /** Empty = every plan. */
  protected readonly planIds = signal<number[]>([]);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly errors = signal<Record<string, string[]>>({});
  protected readonly formError = signal<string | null>(null);
  protected readonly confirmDelete = signal(false);

  protected readonly form = this.fb.group({
    code: ['', [Validators.required, Validators.pattern(/^[A-Z0-9]{3,30}$/)]],
    description: ['', Validators.maxLength(255)],
    discount_type: this.fb.control<DiscountType>('percent'),
    discount_value: this.fb.control<number | null>(null),
    max_discount: this.fb.control<number | null>(null, Validators.min(0.01)),
    valid_from: [dmyToInput(todayDmy()), Validators.required],
    valid_till: [''],
    max_uses: this.fb.control<number | null>(null, wholeNumber),
    max_uses_per_clinic: this.fb.control<number | null>(1, wholeNumber),
    is_active: [true],
  });
  protected readonly value = signal(this.form.getRawValue());

  /** Plans on sale that cost something, plus whatever the coupon already names. */
  protected readonly planOptions = computed<{ id: number; name: string }[]>(() => {
    const onSale = this.plans().filter((p) => p.is_active && p.price > 0);
    return [...onSale, ...(this.coupon()?.plans ?? []).filter((p) => !onSale.some((x) => x.id === p.id))];
  });

  protected readonly discount = computed(() => {
    const v = this.value();
    const amount = Math.max(0, Number(v.discount_value) || 0);
    return {
      discount_type: v.discount_type,
      discount_value: v.discount_type === 'percent' ? Math.min(amount, 100) : amount,
      max_discount: v.discount_type === 'percent' ? num(v.max_discount) : null,
    };
  });
  protected readonly offText = computed(() => `${offLabel(this.discount())} off`);
  protected readonly capText = computed(() => {
    const names = this.planIds().map((id) => this.planOptions().find((p) => p.id === id)?.name).filter(Boolean);
    const cap = this.discount().max_discount ? capLabel(this.discount()) + ' · ' : '';
    const text = cap + (names.length ? names.join(', ') : 'All plans');
    return text.charAt(0).toUpperCase() + text.slice(1);
  });
  protected readonly tillText = computed(() => (this.value().valid_till ? `Valid till ${inputToDmy(this.value().valid_till)}` : 'No end date'));

  /** What the discount does to one of the plans it works with. */
  protected readonly example = computed(() => {
    const ids = this.planIds();
    const usable = this.plans().filter((p) => p.price > 0 && (ids.length ? ids.includes(p.id) : p.is_active));
    const plan = usable.find((p) => p.code === 'pro') ?? usable[0];
    if (!plan) return null;
    const off = discountOn(plan.price, this.discount());
    const total = Math.round((plan.price - off) * 100) / 100;
    return { plan, off, total, gst: gstIn(total) };
  });

  constructor() {
    const c = this.form.controls;
    this.setValueRules('percent');
    this.form.valueChanges.subscribe(() => this.value.set(this.form.getRawValue()));
    c.code.valueChanges.subscribe((v) => {
      const clean = v.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (clean !== v) c.code.setValue(clean);
    });
    afterNextRender(() => this.load());
  }

  protected load(): void {
    this.loadError.set(null);
    // Without the plans the form still works for "All plans"; only the example is missing.
    this.api.plans().subscribe({ next: (p) => this.plans.set(p), error: () => {} });
    const id = Number(this.id());
    if (!this.id()) return;
    this.api.coupon(id).subscribe({
      next: (c) => {
        this.setValueRules(c.discount_type);
        this.form.reset({
          code: c.code, description: c.description ?? '', discount_type: c.discount_type, discount_value: c.discount_value, max_discount: c.max_discount,
          valid_from: dmyToInput(c.valid_from), valid_till: dmyToInput(c.valid_till), max_uses: c.max_uses, max_uses_per_clinic: c.max_uses_per_clinic,
          is_active: c.is_active,
        });
        this.planIds.set(c.plans.map((p) => p.id));
        this.coupon.set(c);
      },
      error: (e) => this.loadError.set(apiErrorMessage(e)),
    });
  }

  protected setType(t: DiscountType): void {
    if (this.form.controls.discount_type.value === t) return;
    this.setValueRules(t);
    // 20 means something else in rupees: start again rather than carry the number over.
    this.form.patchValue({ discount_type: t, discount_value: null, max_discount: null });
    this.form.controls.discount_value.markAsUntouched();
  }

  private setValueRules(t: DiscountType): void {
    const c = this.form.controls.discount_value;
    c.setValidators([Validators.required, Validators.min(0.01), ...(t === 'percent' ? [Validators.max(100)] : [])]);
    c.updateValueAndValidity();
  }

  protected togglePlan(id: number): void {
    this.planIds.update((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  }

  protected save(): void {
    this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    const wrong: Record<string, string[]> = {};
    if (v.valid_till && v.valid_till < v.valid_from) wrong['valid_till'] = ['The end date is before the start date.'];
    if (num(v.max_uses) && Number(v.max_uses_per_clinic) > Number(v.max_uses)) wrong['max_uses_per_clinic'] = ['Can’t be more than the total uses.'];
    this.errors.set(wrong);
    if (this.form.invalid || Object.keys(wrong).length) {
      this.formError.set('Fix the highlighted fields.');
      return;
    }
    const body: CouponInput = {
      code: v.code, description: v.description.trim() || null, discount_type: v.discount_type, discount_value: Number(v.discount_value),
      max_discount: v.discount_type === 'percent' ? num(v.max_discount) : null,
      valid_from: inputToDmy(v.valid_from)!, valid_till: v.valid_till ? inputToDmy(v.valid_till) : null,
      max_uses: num(v.max_uses), max_uses_per_clinic: num(v.max_uses_per_clinic), plan_ids: this.planIds(), is_active: v.is_active,
    };
    const id = this.coupon()?.id;
    this.saving.set(true);
    this.formError.set(null);
    (id ? this.api.updateCoupon(id, body) : this.api.createCoupon(body)).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (c) => {
        this.toasts.ok(id ? `${c.code} saved` : `${c.code} created`);
        this.router.navigateByUrl('/platform/coupons');
      },
      error: (e) => {
        const f = (e?.error?.errors ?? {}) as Record<string, string[]>;
        this.errors.set(f);
        this.formError.set(Object.keys(f).length ? 'Fix the highlighted fields.' : apiErrorMessage(e));
      },
    });
  }

  protected remove(): void {
    const c = this.coupon();
    if (!c) return;
    this.saving.set(true);
    this.api
      .deleteCoupon(c.id)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.toasts.ok(`${c.code} deleted`);
          this.router.navigateByUrl('/platform/coupons');
        },
        error: (e) => {
          this.confirmDelete.set(false);
          this.toasts.error(e);
        },
      });
  }
}
