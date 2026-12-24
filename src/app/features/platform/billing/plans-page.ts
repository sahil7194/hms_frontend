import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { apiErrorMessage, apiFieldErrors } from '../../../core/api/api-error';
import { PlatformBillingService } from '../../../core/api/platform-billing.service';
import { AuthService } from '../../../core/auth/auth.service';
import { CanDirective } from '../../../core/auth/has-permission.directive';
import { PlanWithCount } from '../../../core/models';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog';
import { FieldError } from '../../../shared/ui/field-error';
import { Icon } from '../../../shared/ui/icon';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { ToastService } from '../../../shared/ui/toast';
import { inr } from '../../../shared/util/format';

export const FEATURES: { key: string; label: string }[] = [
  { key: 'online_booking', label: 'Online booking' },
  { key: 'sms_reminders', label: 'SMS reminders' },
  { key: 'multi_doctor_queue', label: 'Multi-doctor queue' },
  { key: 'priority_support', label: 'Priority support' },
];
const CODE = /^[a-z][a-z0-9_]{1,49}$/;
const optionalLimit = [Validators.min(1), Validators.pattern(/^\d*$/)];

/** /platform/plans — §B2, board B-Plans. */
@Component({
  selector: 'app-plans-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, CanDirective, ConfirmDialog, FieldError, Icon, StatusBadge],
  template: `
    <div class="flex flex-col gap-5 p-4 md:px-8 md:py-7">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div class="flex flex-col gap-1">
          <h1 class="text-2xl font-semibold">Subscription plans</h1>
          <p class="text-sm text-muted">Price changes don’t affect existing subscriptions – they keep a snapshot.</p>
        </div>
        <div class="flex gap-2">
          <!-- The bottom tabs on phones have no room for Coupons. -->
          <a *appCan="'platform.coupon.view'" routerLink="/platform/coupons" class="btn-outline h-10 md:hidden"><app-icon name="coupon" />Coupons</a>
          <button *appCan="'platform.plan.create'" type="button" class="btn-primary h-10" (click)="openNew()"><app-icon name="plus" />New plan</button>
        </div>
      </div>

      @if (error(); as msg) {
        <div role="alert" class="flex items-center gap-2.5 rounded-md border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800">
          <app-icon name="alert" /><span class="flex-1">{{ msg }}</span><button type="button" class="font-semibold underline" (click)="load()">Retry</button>
        </div>
      }

      <div class="grid items-start gap-5" [class]="editing() !== null ? 'xl:grid-cols-[minmax(0,1fr)_400px]' : ''">
        <div class="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
          @for (p of plans(); track p.id) {
            <article class="card flex flex-col gap-3 p-5" [class]="editing() === p.id ? 'ring-2 ring-primary' : ''">
              <div class="flex items-center justify-between gap-2">
                <span class="font-mono text-xs text-muted">{{ p.code }}</span>
                <app-status-badge [status]="p.is_active ? 'active' : 'inactive'" />
              </div>
              <div>
                <h2 class="text-lg font-semibold">{{ p.name }}</h2>
                <p class="text-sm text-muted">{{ p.description ?? '—' }}</p>
              </div>
              <p class="text-2xl font-bold tabular-nums">{{ inr(p.price) }} <span class="text-sm font-normal text-muted">/ {{ p.validity_months }} mo</span></p>
              <dl class="grid grid-cols-2 gap-2 text-sm">
                <div><dt class="text-xs text-muted">Doctors</dt><dd class="font-medium">{{ p.max_doctors ?? 'Unlimited' }}</dd></div>
                <div><dt class="text-xs text-muted">Users</dt><dd class="font-medium">{{ p.max_users ?? 'Unlimited' }}</dd></div>
              </dl>
              <p class="text-[13px] text-muted">{{ featureText(p) }}</p>
              <div class="mt-auto flex items-center justify-between border-t border-border pt-3 text-sm">
                <span class="text-muted">{{ p.clinics_count }} clinic{{ p.clinics_count === 1 ? '' : 's' }}</span>
                @if (canEdit) { <button type="button" class="font-semibold text-primary hover:text-primary-hover" (click)="edit(p)">Edit</button> }
              </div>
            </article>
          } @empty {
            <p class="text-sm text-muted">{{ loading() ? 'Loading plans…' : 'No plans yet.' }}</p>
          }
        </div>

        @if (editing() !== null) {
          <section class="card p-5 xl:sticky xl:top-6" aria-labelledby="plan-form-h">
            <h2 id="plan-form-h" class="text-base font-semibold">{{ editing() === 0 ? 'New plan' : 'Edit plan · ' + (current()?.name ?? '') }}</h2>
            <form [formGroup]="form" (ngSubmit)="save()" class="mt-4 grid grid-cols-2 gap-4" novalidate>
              <div>
                <label for="p-code" class="label">Code</label>
                <input id="p-code" formControlName="code" class="input h-10 font-mono" [readOnly]="editing() !== 0" />
                @if (editing() !== 0) { <p class="mt-1.5 text-xs text-muted">Can’t change after create.</p> }
                <app-field-error [control]="form.controls.code" [server]="errors()['code']" requiredText="Enter a code." />
              </div>
              <div>
                <label for="p-name" class="label">Name</label>
                <input id="p-name" formControlName="name" class="input h-10" />
                <app-field-error [control]="form.controls.name" [server]="errors()['name']" requiredText="Enter a name." />
              </div>
              <div class="col-span-2">
                <label for="p-desc" class="label">Description</label>
                <input id="p-desc" formControlName="description" class="input h-10" />
              </div>
              <div>
                <label for="p-price" class="label">Price (₹)</label>
                <input id="p-price" type="number" min="0" step="0.01" formControlName="price" class="input h-10 tabular-nums" />
                <app-field-error [control]="form.controls.price" [server]="errors()['price']" requiredText="Enter a price." />
              </div>
              <div>
                <label for="p-months" class="label">Validity (months)</label>
                <input id="p-months" type="number" min="1" max="60" formControlName="validity_months" class="input h-10 tabular-nums" />
                <app-field-error [control]="form.controls.validity_months" [server]="errors()['validity_months']" requiredText="Enter months." />
              </div>
              <div>
                <label for="p-docs" class="label">Max doctors</label>
                <input id="p-docs" type="number" min="1" formControlName="max_doctors" class="input h-10 tabular-nums" placeholder="Unlimited" />
                <app-field-error [control]="form.controls.max_doctors" [server]="errors()['max_doctors']" />
              </div>
              <div>
                <label for="p-users" class="label">Max users</label>
                <input id="p-users" type="number" min="1" formControlName="max_users" class="input h-10 tabular-nums" placeholder="Unlimited" />
                <app-field-error [control]="form.controls.max_users" [server]="errors()['max_users']" />
              </div>
              <p class="col-span-2 -mt-2 text-xs text-muted">Leave a limit empty for unlimited.</p>
              <fieldset class="col-span-2">
                <legend class="label">Features</legend>
                <div class="grid grid-cols-2 gap-2 pt-1">
                  @for (f of features; track f.key) {
                    <label class="flex items-center gap-2 text-sm"><input type="checkbox" class="size-4 accent-primary" [checked]="featureOn(f.key)" (change)="toggleFeature(f.key, $any($event.target).checked)" />{{ f.label }}</label>
                  }
                </div>
              </fieldset>
              <label class="col-span-2 flex items-center gap-2.5 text-sm"><input type="checkbox" formControlName="is_active" class="size-4 accent-primary" />Active – visible to clinics</label>
              <div class="col-span-2 flex flex-wrap items-center gap-2 border-t border-border pt-4">
                @if (editing() !== 0 && canDelete) {
                  <button type="button" class="btn-ghost text-danger" (click)="confirmDelete.set(true)">Delete</button>
                }
                <span class="flex-1"></span>
                <button type="button" class="btn-outline" (click)="editing.set(null)">Cancel</button>
                <button type="submit" class="btn-primary" [disabled]="saving()">{{ saving() ? 'Saving…' : 'Save plan' }}</button>
              </div>
              @if (editing() !== 0) { <p class="col-span-2 text-xs text-muted">Plans with clinics on them can’t be deleted – make them inactive instead.</p> }
            </form>
          </section>
        }
      </div>
    </div>

    <app-confirm-dialog [open]="confirmDelete()" [title]="'Delete ' + (current()?.name ?? '') + '?'" confirmLabel="Delete plan" [danger]="true" [busy]="saving()"
      message="Only plans no subscription has ever used can be deleted." (confirmed)="remove()" (closed)="confirmDelete.set(false)" />
  `,
})
export class PlansPage {
  private readonly api = inject(PlatformBillingService);
  private readonly auth = inject(AuthService);
  private readonly toasts = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly inr = inr;
  protected readonly features = FEATURES;
  protected readonly canEdit = this.auth.hasPermission('platform.plan.update');
  protected readonly canDelete = this.auth.hasPermission('platform.plan.delete');

  protected readonly plans = signal<PlanWithCount[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  /** null = closed, 0 = new plan, otherwise the plan id. */
  protected readonly editing = signal<number | null>(null);
  protected readonly current = computed(() => this.plans().find((p) => p.id === this.editing()) ?? null);
  protected readonly saving = signal(false);
  protected readonly errors = signal<Record<string, string[]>>({});
  protected readonly confirmDelete = signal(false);
  protected readonly featureState = signal<Record<string, boolean>>({});

  protected readonly form = this.fb.group({
    code: ['', [Validators.required, Validators.pattern(CODE)]],
    name: ['', [Validators.required, Validators.maxLength(100)]],
    description: [''],
    price: this.fb.control<number | null>(null, [Validators.required, Validators.min(0)]),
    validity_months: this.fb.control<number | null>(12, [Validators.required, Validators.min(1), Validators.max(60)]),
    max_doctors: this.fb.control<number | null>(null, optionalLimit),
    max_users: this.fb.control<number | null>(null, optionalLimit),
    is_active: [true],
  });

  constructor() {
    afterNextRender(() => this.load());
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .plans()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({ next: (p) => this.plans.set(p), error: (e) => this.error.set(apiErrorMessage(e)) });
  }

  protected featureText(p: PlanWithCount): string {
    const on = FEATURES.filter((f) => p.features[f.key]).map((f) => f.label);
    return on.length ? on.join(', ') : 'No extra features';
  }

  protected featureOn(key: string): boolean {
    return !!this.featureState()[key];
  }

  protected toggleFeature(key: string, on: boolean): void {
    this.featureState.update((f) => ({ ...f, [key]: on }));
  }

  protected openNew(): void {
    this.form.reset({ code: '', name: '', description: '', price: null, validity_months: 12, max_doctors: null, max_users: null, is_active: true });
    this.featureState.set({});
    this.errors.set({});
    this.editing.set(0);
  }

  protected edit(p: PlanWithCount): void {
    this.form.reset({
      code: p.code, name: p.name, description: p.description ?? '', price: p.price, validity_months: p.validity_months,
      max_doctors: p.max_doctors, max_users: p.max_users, is_active: p.is_active,
    });
    this.featureState.set({ ...p.features });
    this.errors.set({});
    this.editing.set(p.id);
  }

  protected save(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    const num = (x: number | null | string) => (x === null || x === '' ? null : Number(x));
    const body = {
      code: v.code, name: v.name.trim(), description: v.description.trim() || null, price: Number(v.price), validity_months: Number(v.validity_months),
      max_doctors: num(v.max_doctors), max_users: num(v.max_users), features: this.featureState(), is_active: v.is_active,
    };
    const id = this.editing();
    this.saving.set(true);
    this.errors.set({});
    (id ? this.api.updatePlan(id, body) : this.api.createPlan(body)).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (p) => {
        this.plans.update((l) => (id ? l.map((x) => (x.id === p.id ? p : x)) : [...l, p]));
        this.editing.set(null);
        this.toasts.ok(id ? `${p.name} saved · existing subscriptions keep their snapshot` : `${p.name} plan created`);
      },
      error: (e) => {
        const f = { ...apiFieldErrors(e), ...((e?.error?.errors ?? {}) as Record<string, string[]>) };
        this.errors.set(f);
        if (!Object.keys(f).length) this.toasts.error(e);
      },
    });
  }

  protected remove(): void {
    const p = this.current();
    if (!p) return;
    this.saving.set(true);
    this.api
      .deletePlan(p.id)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.plans.update((l) => l.filter((x) => x.id !== p.id));
          this.confirmDelete.set(false);
          this.editing.set(null);
          this.toasts.ok(`${p.name} deleted`);
        },
        error: (e) => {
          this.confirmDelete.set(false);
          this.toasts.error(e);
        },
      });
  }
}
