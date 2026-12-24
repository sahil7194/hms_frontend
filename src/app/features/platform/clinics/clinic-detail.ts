import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { apiErrorMessage, apiFieldErrors } from '../../../core/api/api-error';
import { PlatformBillingService } from '../../../core/api/platform-billing.service';
import { PlatformClinicsService, PlatformUser } from '../../../core/api/platform-clinics.service';
import { AuthService } from '../../../core/auth/auth.service';
import { CanDirective } from '../../../core/auth/has-permission.directive';
import { ClinicDetail, ClinicStatus, Invoice, PlanWithCount, Subscription } from '../../../core/models';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog';
import { Icon } from '../../../shared/ui/icon';
import { Modal } from '../../../shared/ui/modal';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { ToastService } from '../../../shared/ui/toast';
import { stamp, stampDate } from '../../../shared/util/account';
import { addressLine, inr, prettyPhone } from '../../../shared/util/format';
import { ExtendDialog, SubscriptionDialog } from '../shared/subscription-dialog';
import { leftLabel, daysUntil } from '../shared/billing-util';
import { ClinicFields, clinicProfileForm, profileValue } from './clinic-fields';
import { STEPS, STEP_LABELS } from './clinic-onboarding';

type Tab = 'overview' | 'subscriptions' | 'invoices' | 'staff';

/** /platform/clinics/:id — §B1.5 detail + §B3 history + §B4 invoices + staff. Board B-ClinicDetail. */
@Component({
  selector: 'app-clinic-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, CanDirective, ConfirmDialog, Icon, Modal, StatusBadge, ClinicFields, SubscriptionDialog, ExtendDialog],
  templateUrl: './clinic-detail.html',
})
export class ClinicDetailPage {
  /** Route param. */
  readonly id = input.required<string>();

  private readonly api = inject(PlatformClinicsService);
  private readonly billing = inject(PlatformBillingService);
  protected readonly auth = inject(AuthService);
  private readonly toasts = inject(ToastService);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly inr = inr;
  protected readonly addressLine = addressLine;
  protected readonly stamp = stamp;
  protected readonly stampDate = stampDate;
  protected readonly prettyPhone = prettyPhone;
  protected readonly leftLabel = leftLabel;
  protected readonly daysUntil = daysUntil;
  protected readonly stepLabels = STEP_LABELS;
  protected readonly steps = STEPS;

  protected readonly clinic = signal<ClinicDetail | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly tab = signal<Tab>('overview');
  protected readonly subs = signal<Subscription[] | null>(null);
  protected readonly invoices = signal<Invoice[] | null>(null);
  protected readonly staff = signal<PlatformUser[] | null>(null);
  protected readonly plans = signal<PlanWithCount[]>([]);

  protected readonly canSubs = this.auth.hasPermission('platform.subscription.manage');
  protected readonly canInvoices = this.auth.hasPermission('platform.invoice.view');
  protected readonly canStaff = this.auth.hasPermission('platform.user.view');
  protected readonly canUpdate = this.auth.hasPermission('platform.clinic.update');

  protected readonly current = computed(() => {
    const c = this.clinic();
    if (!c?.current_subscription) return null;
    return this.subs()?.find((s) => s.id === c.current_subscription!.id) ?? null;
  });
  /** First clinic admin, from the staff list (newest first) (needs platform.user.view). */
  protected readonly admin = computed(() => this.staff()?.filter((u) => u.roles.some((r) => r.code === 'clinic_admin')).at(-1) ?? null);
  protected readonly tabs = computed(() => {
    const t: { id: Tab; label: string }[] = [{ id: 'overview', label: 'Overview' }];
    if (this.canSubs) t.push({ id: 'subscriptions', label: `Subscriptions${this.subs() ? ' · ' + this.subs()!.length : ''}` });
    if (this.canInvoices) t.push({ id: 'invoices', label: `Invoices${this.invoices() ? ' · ' + this.invoices()!.length : ''}` });
    if (this.canStaff) t.push({ id: 'staff', label: `Staff${this.staff() ? ' · ' + this.staff()!.length : ''}` });
    return t;
  });

  // dialogs
  protected readonly editOpen = signal(false);
  protected readonly editForm = clinicProfileForm(this.fb);
  protected readonly editErrors = signal<Record<string, string[]>>({});
  protected readonly editSaving = signal(false);
  protected readonly statusTo = signal<ClinicStatus | null>(null);
  protected readonly statusBusy = signal(false);
  protected readonly confirmDelete = signal(false);
  protected readonly confirmCancel = signal<Subscription | null>(null);
  protected readonly busy = signal(false);
  protected readonly renewOpen = signal(false);
  protected readonly extendSub = signal<Subscription | null>(null);

  private poll: ReturnType<typeof setInterval> | undefined;

  constructor() {
    effect(() => {
      const id = Number(this.id());
      this.load(id);
    });
    inject(DestroyRef).onDestroy(() => clearInterval(this.poll));
  }

  protected load(id = Number(this.id())): void {
    this.error.set(null);
    this.api.get(id).subscribe({
      next: (c) => {
        this.clinic.set(c);
        this.watchProvisioning(c);
      },
      error: (e) => this.error.set(apiErrorMessage(e)),
    });
    if (this.canSubs) {
      this.billing.clinicSubscriptions(id).subscribe({ next: (s) => this.subs.set(s), error: () => this.subs.set([]) });
      this.billing.plans().subscribe((p) => this.plans.set(p));
    }
    if (this.canInvoices) this.billing.invoices({ clinic_id: id, per_page: 100 }).subscribe({ next: (r) => this.invoices.set(r.data), error: () => this.invoices.set([]) });
    if (this.canStaff) this.api.users(id).subscribe({ next: (u) => this.staff.set(u), error: () => this.staff.set([]) });
  }

  private watchProvisioning(c: ClinicDetail): void {
    clearInterval(this.poll);
    if (c.status !== 'provisioning' || c.provisioning?.failed_step) return;
    this.poll = setInterval(() => {
      this.api.get(c.id).subscribe((d) => {
        this.clinic.set(d);
        if (d.status !== 'provisioning' || d.provisioning?.failed_step) {
          clearInterval(this.poll);
          if (d.status === 'active') this.load(d.id);
        }
      });
    }, 800);
  }

  protected stepState(s: (typeof STEPS)[number]): 'done' | 'fail' | 'todo' {
    const p = this.clinic()?.provisioning;
    if (!p) return 'todo';
    return p.done.includes(s) ? 'done' : p.failed_step === s ? 'fail' : 'todo';
  }

  protected roleNames(u: PlatformUser): string {
    return u.roles.map((r) => r.name).join(', ');
  }

  protected overdue(i: Invoice): boolean {
    return (i.status === 'issued' || i.status === 'partially_paid') && !!i.due_date && daysUntil(i.due_date) < 0;
  }

  // ── edit profile ──
  protected openEdit(): void {
    const c = this.clinic();
    if (!c) return;
    this.editForm.reset({
      name: c.name, org_type: c.org_type, timezone: c.timezone, email: c.email ?? '', phone_number: c.phone_number ?? '', address: c.address ?? '',
      city: c.city ?? '', state: c.state ?? '', pin_code: c.pin_code ?? '', gstin: c.gstin ?? '',
    });
    this.editErrors.set({});
    this.editOpen.set(true);
  }

  protected saveEdit(): void {
    const c = this.clinic();
    this.editForm.markAllAsTouched();
    if (!c || this.editForm.invalid) return;
    this.editSaving.set(true);
    this.api
      .update(c.id, profileValue(this.editForm))
      .pipe(finalize(() => this.editSaving.set(false)))
      .subscribe({
        next: (d) => {
          this.clinic.set(d);
          this.editOpen.set(false);
          this.toasts.ok('Clinic profile updated');
        },
        error: (e) => {
          this.editErrors.set(apiFieldErrors(e));
          if (!Object.keys(apiFieldErrors(e)).length) this.toasts.error(e);
        },
      });
  }

  // ── status ──
  protected statusText(): { title: string; message: string; label: string } {
    const n = this.clinic()?.name ?? '';
    switch (this.statusTo()) {
      case 'suspended':
        return { title: `Suspend ${n}?`, message: 'Staff will be blocked with “Clinic suspended” on their next request. Data is kept. You can reactivate any time.', label: 'Suspend clinic' };
      case 'closed':
        return { title: `Close ${n}?`, message: 'Staff are signed out and can’t sign in again. Data and the schema are kept. A closed clinic can then be deleted.', label: 'Close clinic' };
      default:
        return { title: `Reactivate ${n}?`, message: 'Staff can sign in and work again straight away.', label: 'Reactivate' };
    }
  }

  protected setStatus(reason: string): void {
    const c = this.clinic();
    const to = this.statusTo();
    if (!c || !to) return;
    this.statusBusy.set(true);
    this.api
      .setStatus(c.id, to, reason || undefined)
      .pipe(finalize(() => this.statusBusy.set(false)))
      .subscribe({
        next: (d) => {
          this.clinic.set(d);
          this.statusTo.set(null);
          this.toasts.ok(`${c.name} ${to === 'active' ? 'reactivated' : to}`);
        },
        error: (e) => this.toasts.error(e),
      });
  }

  protected retry(): void {
    const c = this.clinic();
    if (!c) return;
    this.busy.set(true);
    this.api
      .retryProvisioning(c.id)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (d) => {
          this.clinic.set(d);
          this.watchProvisioning(d);
          this.toasts.ok(`${d.name} is live`);
        },
        error: (e) => this.toasts.error(e),
      });
  }

  protected doDelete(): void {
    const c = this.clinic();
    if (!c) return;
    this.busy.set(true);
    this.api
      .remove(c.id)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => {
          this.toasts.ok(`${c.name} deleted · schema kept`);
          this.router.navigateByUrl('/platform/clinics');
        },
        error: (e) => {
          this.confirmDelete.set(false);
          this.toasts.error(e);
        },
      });
  }

  // ── subscriptions ──
  protected onRenewed(): void {
    this.renewOpen.set(false);
    this.load();
  }

  protected onExtended(): void {
    this.extendSub.set(null);
    this.load();
  }

  protected toggleAutoRenew(s: Subscription): void {
    this.billing.patchSubscription(s.id, { auto_renew: !s.auto_renew }).subscribe({
      next: (u) => {
        this.subs.update((l) => (l ?? []).map((x) => (x.id === u.id ? u : x)));
        this.toasts.ok(`Auto-renew ${u.auto_renew ? 'on' : 'off'}`);
      },
      error: (e) => this.toasts.error(e),
    });
  }

  protected cancelSub(): void {
    const s = this.confirmCancel();
    if (!s) return;
    this.busy.set(true);
    this.billing
      .cancelSubscription(s.id)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => {
          this.confirmCancel.set(null);
          this.toasts.ok(`${s.plan.name} subscription cancelled`);
          this.load();
        },
        error: (e) => this.toasts.error(e),
      });
  }
}
