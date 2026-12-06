import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { apiErrorMessage } from '../../../core/api/api-error';
import { DoctorsService } from '../../../core/api/doctors.service';
import { AuthService } from '../../../core/auth/auth.service';
import { environment } from '../../../core/environment';
import { ApiError, ApiResponse, Doctor, DoctorInput } from '../../../core/models';
import { FieldError } from '../../../shared/ui/field-error';
import { Icon } from '../../../shared/ui/icon';
import { Modal } from '../../../shared/ui/modal';
import { ToastService } from '../../../shared/ui/toast';

/** Subset of the A2.2 user object used for the "linked login" picker. */
interface LoginOption {
  id: number;
  name: string;
  email: string;
}

const PHONE_RE = /^(\+\d{10,15}|\d{10})$/;
const money = (n: number | null | undefined) => (n == null ? null : Number(n).toFixed(2));

/**
 * Add / edit doctor (§C2.1) in a modal.
 * <app-doctor-form [open]="show()" [doctor]="editing()" (saved)="…" (closed)="show.set(false)" />
 */
@Component({
  selector: 'app-doctor-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, Modal, FieldError, Icon],
  templateUrl: './doctor-form.html',
})
export class DoctorForm {
  private readonly api = inject(DoctorsService);
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly open = input(false);
  /** null = create. */
  readonly doctor = input<Doctor | null>(null);
  readonly saved = output<Doctor>();
  readonly closed = output<void>();

  protected readonly saving = signal(false);
  protected readonly serverErrors = signal<Record<string, string[]>>({});
  protected readonly banner = signal<{ title: string; text: string } | null>(null);
  protected readonly logins = signal<LoginOption[]>([]);

  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(120)]],
    phone_number: ['', [Validators.required, Validators.pattern(PHONE_RE)]],
    email: ['', [Validators.email]],
    specialization: ['', Validators.required],
    qualification: ['', Validators.required],
    registration_number: ['', Validators.required],
    consultation_fee: this.fb.control<string | number | null>(null, [Validators.required, Validators.min(0)]),
    follow_up_fee: this.fb.control<string | number | null>(null, [Validators.required, Validators.min(0)]),
    follow_up_days: this.fb.control<number | null>(7, [Validators.required, Validators.min(0), Validators.max(365)]),
    is_active: [true],
    user_id: this.fb.control<number | null>(null),
  });

  private loginsLoaded = false;

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const d = this.doctor();
      untracked(() => {
        this.reset(d);
        this.loadLogins();
      });
    });
  }

  private reset(d: Doctor | null): void {
    this.serverErrors.set({});
    this.banner.set(null);
    this.form.reset({
      name: d?.name ?? '',
      phone_number: d?.phone_number ?? '',
      email: d?.email ?? '',
      specialization: d?.specialization ?? '',
      qualification: d?.qualification ?? '',
      registration_number: d?.registration_number ?? '',
      consultation_fee: money(d?.consultation_fee),
      follow_up_fee: money(d?.follow_up_fee),
      follow_up_days: d?.follow_up_days ?? 7,
      is_active: d?.is_active ?? true,
      user_id: d?.user?.id ?? null,
    });
  }

  /** Clinic logins for linking (needs user.view; the picker just hides without it). */
  private loadLogins(): void {
    const cur = this.doctor()?.user;
    const withCurrent = (list: LoginOption[]) => (cur && !list.some((u) => u.id === cur.id) ? [{ ...cur }, ...list] : list);
    if (this.loginsLoaded || !this.auth.hasPermission('user.view')) {
      this.logins.update(withCurrent);
      return;
    }
    this.http
      .get<ApiResponse<{ id: number; name: string; email: string }[]>>(`${environment.apiBaseUrl}/users`, { params: { per_page: 100, is_active: true } })
      .subscribe({
        next: (r) => {
          this.loginsLoaded = true;
          this.logins.set(withCurrent(r.data.map((u) => ({ id: u.id, name: u.name, email: u.email }))));
        },
        error: () => this.logins.set(withCurrent([])),
      });
  }

  protected submit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    const phone = v.phone_number.trim();
    const body: DoctorInput = {
      name: v.name.trim(),
      phone_number: /^\d{10}$/.test(phone) ? `+91${phone}` : phone,
      email: v.email.trim() || null,
      specialization: v.specialization.trim(),
      qualification: v.qualification.trim(),
      registration_number: v.registration_number.trim(),
      consultation_fee: Math.round(Number(v.consultation_fee) * 100) / 100,
      follow_up_fee: Math.round(Number(v.follow_up_fee) * 100) / 100,
      follow_up_days: Number(v.follow_up_days),
      is_active: v.is_active,
      user_id: v.user_id != null ? Number(v.user_id) : null,
    };
    const d = this.doctor();
    this.saving.set(true);
    this.serverErrors.set({});
    this.banner.set(null);
    (d ? this.api.update(d.id, body) : this.api.create(body)).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (doc) => {
        this.toast.ok(d ? `${doc.name} updated` : `${doc.name} added`);
        this.saved.emit(doc);
      },
      error: (e: unknown) => this.onError(e),
    });
  }

  private onError(e: unknown): void {
    const err = e instanceof HttpErrorResponse ? (e.error as Partial<ApiError> | null) : null;
    if (err?.error_code === 'VALIDATION_ERROR' && err.errors) {
      this.serverErrors.set(err.errors);
      this.banner.set({ title: 'Check the highlighted fields', text: 'Some details need fixing before the doctor can be saved.' });
    } else if (err?.error_code === 'PLAN_LIMIT_REACHED') {
      this.banner.set({
        title: 'Doctor limit reached',
        text: `${apiErrorMessage(e)}. You can save this doctor as inactive, or ask the platform team to upgrade your plan.`,
      });
    } else {
      this.banner.set({ title: 'Could not save', text: apiErrorMessage(e) });
    }
  }

  protected close(): void {
    this.closed.emit();
  }
}
