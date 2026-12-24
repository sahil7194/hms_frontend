import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { apiErrorMessage, apiFieldErrors } from '../../../core/api/api-error';
import { PlatformBillingService } from '../../../core/api/platform-billing.service';
import { PlatformClinicsService } from '../../../core/api/platform-clinics.service';
import { ClinicDetail, CouponPreview, PlanWithCount, ProvisioningStep } from '../../../core/models';
import { FieldError } from '../../../shared/ui/field-error';
import { Icon } from '../../../shared/ui/icon';
import { ToastService } from '../../../shared/ui/toast';
import { inr } from '../../../shared/util/format';
import { PasswordField } from '../../auth/password-field';
import { CouponField } from '../shared/coupon-field';
import { ClinicFields, E164, clinicProfileForm, profileValue } from './clinic-fields';

export const STEP_LABELS: Record<ProvisioningStep, string> = {
  create_schema: 'Create clinic schema',
  seed_roles: 'Seed default roles',
  seed_settings: 'Seed settings',
  start_subscription: 'Start subscription + invoice',
  create_admin: 'Create admin user',
};
export const STEPS = Object.keys(STEP_LABELS) as ProvisioningStep[];

const slugify = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

/** /platform/clinics/new — §B1.1, board B-ClinicOnboarding. */
@Component({
  selector: 'app-clinic-onboarding',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, Icon, FieldError, ClinicFields, CouponField, PasswordField],
  templateUrl: './clinic-onboarding.html',
})
export class ClinicOnboardingPage {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly api = inject(PlatformClinicsService);
  private readonly billing = inject(PlatformBillingService);
  private readonly toasts = inject(ToastService);

  protected readonly inr = inr;
  protected readonly stepLabels = STEP_LABELS;
  protected readonly provSteps = STEPS;
  protected readonly wizard = ['Clinic details', 'Plan', 'Admin user', 'Review'];
  protected readonly step = signal(0);

  protected readonly profile = clinicProfileForm(this.fb);
  protected readonly slug = this.fb.control('', [Validators.required, Validators.pattern(/^[a-z][a-z0-9-]{2,39}$/)]);
  protected readonly planId = this.fb.control<number | null>(null, Validators.required);
  protected readonly admin = this.fb.group({
    name: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    phone_number: ['', Validators.pattern(E164)],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });

  protected readonly plans = signal<PlanWithCount[]>([]);
  protected readonly selectedPlan = computed(() => this.plans().find((p) => p.id === this.planValue()) ?? null);
  private readonly planValue = signal<number | null>(null);
  protected readonly coupon = signal<CouponPreview | null>(null);
  protected readonly couponError = signal<string | null>(null);
  private readonly couponField = viewChild(CouponField);
  protected readonly errors = signal<Record<string, string[]>>({});
  protected readonly formError = signal<string | null>(null);
  protected readonly saving = signal(false);

  /** After submit: the clinic as it provisions. */
  protected readonly created = signal<ClinicDetail | null>(null);
  protected readonly retrying = signal(false);
  private slugEdited = false;
  private poll: ReturnType<typeof setInterval> | undefined;

  constructor() {
    afterNextRender(() =>
      this.billing.plans('true').subscribe((p) => {
        this.plans.set(p);
        const pro = p.find((x) => x.code === 'pro') ?? p[0];
        if (pro && this.planId.value === null) this.pickPlan(pro.id);
      }),
    );
    this.profile.controls.name.valueChanges.subscribe((n) => {
      if (!this.slugEdited) this.slug.setValue(slugify(n));
    });
    inject(DestroyRef).onDestroy(() => clearInterval(this.poll));
  }

  protected onSlugInput(): void {
    this.slugEdited = true;
  }

  protected pickPlan(id: number): void {
    this.planId.setValue(id);
    this.planValue.set(id);
  }

  protected limits(p: { max_doctors: number | null; max_users: number | null }): string {
    if (p.max_doctors === null && p.max_users === null) return 'Unlimited doctors and users';
    return `${p.max_doctors ?? 'Unlimited'} doctor${p.max_doctors === 1 ? '' : 's'} · ${p.max_users ?? 'unlimited'} users`;
  }

  /** Server errors use dotted keys for the admin (admin_user.email). */
  protected err(key: string): string[] | undefined {
    return this.errors()[key];
  }

  protected next(): void {
    const groups = [[this.profile, this.slug], [this.planId], [this.admin]][this.step()] ?? [];
    groups.forEach((g) => g.markAllAsTouched());
    if (groups.some((g) => g.invalid)) return;
    if (this.step() === 1 && !this.couponField()?.ready()) return;
    this.step.update((s) => Math.min(3, s + 1));
  }

  protected back(): void {
    this.step.update((s) => Math.max(0, s - 1));
  }

  protected goTo(i: number): void {
    if (i < this.step()) this.step.set(i);
  }

  protected submit(): void {
    if (this.profile.invalid || this.slug.invalid || this.planId.invalid || this.admin.invalid) {
      this.formError.set('Some details are missing. Go back and complete each step.');
      return;
    }
    const a = this.admin.getRawValue();
    this.saving.set(true);
    this.errors.set({});
    this.formError.set(null);
    this.api
      .create({
        ...profileValue(this.profile), slug: this.slug.value, subscription_plan_id: this.planId.value!, coupon_code: this.coupon()?.code ?? null,
        admin_user: { name: a.name.trim(), email: a.email.trim(), phone_number: a.phone_number || null, password: a.password },
      })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (c) => {
          this.created.set(c);
          this.startPolling(c.id);
        },
        error: (e) => {
          const f = apiFieldErrors(e);
          const conflict = (e?.error?.errors ?? {}) as Record<string, string[]>;
          this.errors.set({ ...f, ...conflict });
          const keys = Object.keys({ ...f, ...conflict });
          const onPlanStep = ['subscription_plan_id', 'coupon_code'];
          if (keys.includes('coupon_code')) {
            this.coupon.set(null);
            this.couponError.set(this.errors()['coupon_code'][0]);
          }
          if (keys.some((k) => !k.startsWith('admin_user') && !onPlanStep.includes(k))) this.step.set(0);
          else if (keys.some((k) => onPlanStep.includes(k))) this.step.set(1);
          else if (keys.length) this.step.set(2);
          this.formError.set(keys.length ? 'Fix the highlighted fields.' : apiErrorMessage(e));
        },
      });
  }

  protected stepState(s: ProvisioningStep): 'done' | 'fail' | 'now' | 'todo' {
    const c = this.created();
    if (!c) return 'todo';
    if (c.status === 'active') return 'done';
    const p = c.provisioning;
    if (!p) return 'todo';
    if (p.done.includes(s)) return 'done';
    if (p.failed_step === s) return 'fail';
    return STEPS.find((x) => !p.done.includes(x)) === s ? 'now' : 'todo';
  }

  protected retry(): void {
    const c = this.created();
    if (!c) return;
    this.retrying.set(true);
    this.api
      .retryProvisioning(c.id)
      .pipe(finalize(() => this.retrying.set(false)))
      .subscribe({
        next: (d) => {
          this.created.set(d);
          this.startPolling(d.id);
        },
        error: (e) => this.toasts.error(e),
      });
  }

  private startPolling(id: number): void {
    clearInterval(this.poll);
    this.poll = setInterval(() => {
      this.api.get(id).subscribe((d) => {
        this.created.set(d);
        if (d.status !== 'provisioning' || d.provisioning?.failed_step) {
          clearInterval(this.poll);
          if (d.status === 'active') this.toasts.ok(`${d.name} is live`);
        }
      });
    }, 700);
  }
}
