import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { UsersService } from '../../../core/api/users.service';
import { apiErrorMessage } from '../../../core/api/api-error';
import { ApiError } from '../../../core/models';
import { FieldError } from '../../../shared/ui/field-error';
import { Icon } from '../../../shared/ui/icon';
import { Modal } from '../../../shared/ui/modal';
import { ClinicUser, Role, UserInput } from './user.models';

const E164 = /^\+[1-9]\d{7,14}$/;

/** Add / edit user modal (§A2.1). Password is asked for on create only. */
@Component({
  selector: 'app-user-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, Modal, FieldError, Icon],
  templateUrl: './user-form.html',
})
export class UserForm {
  private readonly api = inject(UsersService);
  private readonly fb = inject(FormBuilder).nonNullable;

  readonly open = input(false);
  /** null = create. */
  readonly user = input<ClinicUser | null>(null);
  readonly roles = input<Role[]>([]);
  readonly saved = output<ClinicUser>();
  readonly closed = output<void>();

  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(150)]],
    email: ['', [Validators.required, Validators.email]],
    phone_number: ['', [Validators.pattern(E164)]],
    password: [''],
    is_active: [true],
  });
  protected readonly roleIds = signal<number[]>([]);
  protected readonly rolesTouched = signal(false);
  protected readonly showPassword = signal(false);
  protected readonly saving = signal(false);
  protected readonly serverErrors = signal<Record<string, string[]>>({});
  /** Plan limit / duplicate / other blocking error shown above the form. */
  protected readonly banner = signal<{ title: string; text: string } | null>(null);

  protected readonly isEdit = computed(() => this.user() !== null);

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const u = this.user();
      this.form.reset({ name: u?.name ?? '', email: u?.email ?? '', phone_number: u?.phone_number ?? '', password: '', is_active: u?.is_active ?? true });
      const pw = this.form.controls.password;
      pw.setValidators(u ? [] : [Validators.required, Validators.minLength(8)]);
      pw.updateValueAndValidity();
      this.roleIds.set(u?.roles.map((r) => r.id) ?? []);
      this.rolesTouched.set(false);
      this.showPassword.set(false);
      this.serverErrors.set({});
      this.banner.set(null);
    });
  }

  protected toggleRole(id: number, on: boolean): void {
    this.rolesTouched.set(true);
    this.roleIds.update((l) => (on ? [...l, id] : l.filter((x) => x !== id)));
  }

  protected permCount(r: Role): string {
    return r.code === 'clinic_admin' ? 'all access' : `${r.permissions.length} perms`;
  }

  protected submit(): void {
    this.form.markAllAsTouched();
    this.rolesTouched.set(true);
    if (this.form.invalid || !this.roleIds().length) return;
    const v = this.form.getRawValue();
    const body: UserInput = {
      name: v.name.trim(),
      email: v.email.trim(),
      phone_number: v.phone_number.replace(/[\s-]/g, '') || null,
      is_active: v.is_active,
      role_ids: this.roleIds(),
      ...(this.isEdit() ? {} : { password: v.password }),
    };
    this.saving.set(true);
    this.serverErrors.set({});
    this.banner.set(null);
    const u = this.user();
    (u ? this.api.update(u.id, body) : this.api.create(body)).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (saved) => this.saved.emit(saved),
      error: (e: unknown) => this.onError(e),
    });
  }

  private onError(e: unknown): void {
    const err = e instanceof HttpErrorResponse ? (e.error as Partial<ApiError> | null) : null;
    this.serverErrors.set(err?.errors ?? {});
    if (err?.error_code === 'PLAN_LIMIT_REACHED') {
      this.banner.set({ title: 'User limit reached', text: apiErrorMessage(e) + '. Deactivate an unused account, or upgrade from Subscription & billing.' });
    } else if (err?.error_code === 'CONFLICT') {
      this.banner.set({ title: 'Already in use', text: apiErrorMessage(e) + '. Each user needs a unique email address.' });
    } else if (err?.error_code !== 'VALIDATION_ERROR' || !Object.keys(err?.errors ?? {}).length) {
      this.banner.set({ title: 'Could not save', text: apiErrorMessage(e) });
    }
  }
}
