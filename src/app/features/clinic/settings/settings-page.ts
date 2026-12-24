import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize, map, startWith } from 'rxjs';
import { apiErrorMessage } from '../../../core/api/api-error';
import { SettingsService } from '../../../core/api/settings.service';
import { AuthService } from '../../../core/auth/auth.service';
import { ApiError, ClinicSettings, ClinicSettingsInput, TokenReset } from '../../../core/models';
import { FieldError } from '../../../shared/ui/field-error';
import { Icon } from '../../../shared/ui/icon';
import { PageHeader } from '../../../shared/ui/page-header';
import { ToastService } from '../../../shared/ui/toast';

const TOKEN_OPTIONS: { value: TokenReset; title: string; hint: string }[] = [
  { value: 'daily_per_doctor', title: 'Daily, per doctor', hint: 'Each doctor starts at #1 every morning' },
  { value: 'daily_clinic', title: 'Daily, whole clinic', hint: 'One shared sequence across all doctors' },
];

@Component({
  selector: 'app-settings-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, PageHeader, FieldError, Icon],
  templateUrl: './settings-page.html',
})
export class SettingsPage {
  private readonly api = inject(SettingsService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly canEdit = computed(() => this.auth.hasPermission('settings.update'));
  protected readonly settings = signal<ClinicSettings | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly serverErrors = signal<Record<string, string[]>>({});

  protected readonly slotOptions = [5, 10, 15, 20, 30];
  protected readonly tokenOptions = TOKEN_OPTIONS;

  protected readonly form = this.fb.group({
    patient_code_prefix: ['', [Validators.required, Validators.maxLength(10), Validators.pattern(/^[A-Za-z0-9\-/]+$/)]],
    default_slot_minutes: [15, Validators.required],
    token_reset: this.fb.control<TokenReset>('daily_per_doctor'),
    allow_online_booking: [false],
    prescription_header: ['', Validators.maxLength(500)],
    prescription_footer: ['', Validators.maxLength(300)],
  });

  private readonly value = toSignal(this.form.valueChanges.pipe(map(() => this.form.getRawValue()), startWith(this.form.getRawValue())), { initialValue: this.form.getRawValue() });
  protected readonly dirty = signal(false);

  protected readonly headerLines = computed(() => (this.value().prescription_header ?? '').replace(/\s+$/, '').split('\n').filter((l, i) => i > 0 || l.trim()));
  protected readonly footer = computed(() => this.value().prescription_footer ?? '');
  protected readonly codeExample = computed(() => `${this.value().patient_code_prefix || 'P-'}000123`);
  protected readonly lastUpdated = computed(() => {
    const s = this.settings();
    if (!s) return '';
    const [date, time] = s.updated_at.split('T');
    return `Last updated${s.updated_by ? ` by ${s.updated_by.name}` : ''} · ${date.split('-').reverse().join('-')} ${time?.slice(0, 5) ?? ''}`;
  });

  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.dirty.set(this.form.dirty);
      if (Object.keys(this.serverErrors()).length) this.serverErrors.set({});
    });
    afterNextRender(() => this.load());
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .get()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({ next: (s) => this.fill(s), error: (e) => this.error.set(apiErrorMessage(e)) });
  }

  private fill(s: ClinicSettings): void {
    this.settings.set(s);
    this.form.reset({
      patient_code_prefix: s.patient_code_prefix,
      default_slot_minutes: s.default_slot_minutes,
      token_reset: s.token_reset,
      allow_online_booking: s.allow_online_booking,
      prescription_header: s.prescription_header ?? '',
      prescription_footer: s.prescription_footer ?? '',
    });
    if (this.canEdit()) this.form.enable();
    else this.form.disable();
    this.dirty.set(false);
  }

  discard(): void {
    const s = this.settings();
    if (s) this.fill(s);
  }

  save(): void {
    if (!this.canEdit()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    const body: ClinicSettingsInput = { ...v, patient_code_prefix: v.patient_code_prefix.trim(), default_slot_minutes: Number(v.default_slot_minutes) };
    this.saving.set(true);
    this.api
      .save(body)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (s) => {
          this.fill(s);
          this.toast.ok('Settings saved');
        },
        error: (e: unknown) => {
          const err = e instanceof HttpErrorResponse ? (e.error as Partial<ApiError> | null) : null;
          if (err?.error_code === 'VALIDATION_ERROR' && err.errors) this.serverErrors.set(err.errors);
          this.toast.error(e);
        },
      });
  }
}
