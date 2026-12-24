import { ChangeDetectionStrategy, Component, afterNextRender, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { BillingService } from '../../../core/api/billing.service';
import { apiErrorMessage } from '../../../core/api/api-error';
import { ApiError, Clinic } from '../../../core/models';
import { FieldError } from '../../../shared/ui/field-error';
import { Icon } from '../../../shared/ui/icon';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { ToastService } from '../../../shared/ui/toast';
import { addressLine, humanize, prettyPhone } from '../../../shared/util/format';

const E164 = /^\+[1-9]\d{7,14}$/;
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Clinic profile (GET/PUT /clinic/profile). Editable only with settings.update. */
@Component({
  selector: 'app-clinic-profile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, FieldError, Icon, StatusBadge],
  templateUrl: './clinic-profile.html',
  host: { class: 'block' },
})
export class ClinicProfile {
  private readonly api = inject(BillingService);
  private readonly toasts = inject(ToastService);
  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly canEdit = inject(AuthService).hasPermission('settings.update');
  protected readonly clinic = signal<Clinic | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly serverErrors = signal<Record<string, string[]>>({});
  protected readonly timezones = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'America/New_York'];

  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(150)]],
    email: ['', [Validators.required, Validators.email]],
    phone_number: ['', [Validators.required, Validators.pattern(E164)]],
    address: ['', Validators.required],
    city: ['', Validators.required],
    state: ['', Validators.required],
    pin_code: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
    gstin: ['', Validators.pattern(GSTIN)],
    timezone: ['Asia/Kolkata', Validators.required],
  });

  protected readonly humanize = humanize;
  protected readonly addressLine = addressLine;
  protected readonly prettyPhone = prettyPhone;

  constructor() {
    afterNextRender(() => this.load());
  }

  load(): void {
    this.error.set(null);
    this.api.profile().subscribe({ next: (c) => this.fill(c), error: (e) => this.error.set(apiErrorMessage(e)) });
  }

  protected discard(): void {
    const c = this.clinic();
    if (c) this.fill(c);
  }

  protected save(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.saving.set(true);
    this.serverErrors.set({});
    this.api
      .saveProfile({ ...v, phone_number: v.phone_number.replace(/[\s-]/g, ''), gstin: v.gstin.trim().toUpperCase() || null })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (c) => {
          this.fill(c);
          this.toasts.ok('Clinic profile saved');
        },
        error: (e: unknown) => {
          const body = e instanceof HttpErrorResponse ? (e.error as Partial<ApiError> | null) : null;
          this.serverErrors.set(body?.errors ?? {});
          this.toasts.error(e);
        },
      });
  }

  private fill(c: Clinic): void {
    this.clinic.set(c);
    this.form.reset({
      name: c.name, email: c.email ?? '', phone_number: c.phone_number ?? '', address: c.address ?? '', city: c.city ?? '', state: c.state ?? '',
      pin_code: c.pin_code ?? '', gstin: c.gstin ?? '', timezone: c.timezone,
    });
  }
}
