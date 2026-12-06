import { ChangeDetectionStrategy, Component, afterNextRender, inject, input, signal } from '@angular/core';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AccountService } from '../../core/api/account.service';
import { apiErrorMessage, apiFieldErrors } from '../../core/api/api-error';
import { ResetTokenInfo } from '../../core/models';
import { Icon } from '../../shared/ui/icon';
import { ToastService } from '../../shared/ui/toast';
import { AuthFrame } from './auth-frame';
import { PasswordField } from './password-field';

/** confirm_password must equal password. */
export const matchPassword = (g: AbstractControl): ValidationErrors | null => {
  const pw = g.get('password')?.value;
  const c = g.get('confirm_password');
  if (!c) return null;
  const mismatch = !!c.value && c.value !== pw;
  const others = { ...(c.errors ?? {}) };
  delete others['mismatch'];
  c.setErrors(mismatch ? { ...others, mismatch: true } : Object.keys(others).length ? others : null);
  return null;
};

/** §A1.11 + §A1.6 — board A-AuthRecovery 3 + 4. Route: /reset-password/:token */
@Component({
  selector: 'app-reset-password',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, Icon, AuthFrame, PasswordField],
  template: `
    <app-auth-frame>
      @switch (state()) {
        @case ('checking') {
          <div class="flex flex-col items-center gap-3 py-8 text-sm text-muted" role="status">
            <span class="size-6 animate-spin rounded-full border-2 border-border border-t-primary"></span> Checking your link…
          </div>
        }
        @case ('invalid') {
          <div class="flex flex-col items-center gap-4 text-center">
            <span class="inline-flex size-12 items-center justify-center rounded-full bg-red-50 text-danger"><app-icon name="clock" [size]="22" /></span>
            <div class="flex flex-col gap-1.5">
              <h1 class="text-xl font-bold">This link has expired or was already used</h1>
              <p class="text-sm text-muted">Reset links work once and only for 30 minutes. Request a new one to continue.</p>
            </div>
            <a routerLink="/forgot-password" class="btn-primary h-11 w-full text-[15px]">Request a new link</a>
            <a routerLink="/login" class="text-sm font-semibold text-primary hover:text-primary-hover">Back to sign in</a>
          </div>
        }
        @default {
          <form [formGroup]="form" (ngSubmit)="submit()" class="flex flex-col gap-5" novalidate>
            <div class="flex flex-col gap-1.5">
              <h1 class="text-2xl font-bold tracking-[-0.01em]">Choose a new password</h1>
              @if (info(); as i) {
                <p class="text-sm text-muted">For <span class="font-medium text-ink">{{ i.email }}</span> · link valid until {{ i.expires_at.slice(11, 16) }}</p>
              }
            </div>
            @if (error(); as msg) {
              <div role="alert" class="flex gap-2.5 rounded-md border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800">
                <app-icon name="alert" class="mt-px" /><span>{{ msg }}</span>
              </div>
            }
            <div>
              <app-password-field fieldId="password" label="New password" autocomplete="new-password" [meter]="true"
                [control]="form.controls.password" [server]="serverErrors()['password']" requiredText="Enter a new password." />
            </div>
            <div>
              <app-password-field fieldId="confirm_password" label="Confirm password" autocomplete="new-password"
                [control]="form.controls.confirm_password" [server]="serverErrors()['confirm_password']" requiredText="Confirm your new password." />
            </div>
            <button type="submit" class="btn-primary h-11 text-[15px]" [disabled]="loading()">{{ loading() ? 'Saving…' : 'Reset password' }}</button>
            <p class="text-center text-[13px] text-muted">You’ll be signed out on all devices.</p>
          </form>
        }
      }
    </app-auth-frame>
  `,
})
export class ResetPasswordPage {
  /** Route param. */
  readonly token = input.required<string>();

  private readonly account = inject(AccountService);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);

  protected readonly form = inject(NonNullableFormBuilder).group(
    {
      password: ['', [Validators.required, Validators.minLength(8)]],
      confirm_password: ['', [Validators.required]],
    },
    { validators: matchPassword },
  );
  protected readonly state = signal<'checking' | 'invalid' | 'ready'>('checking');
  protected readonly info = signal<ResetTokenInfo | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly serverErrors = signal<Record<string, string[]>>({});

  constructor() {
    afterNextRender(() =>
      this.account.checkResetToken(this.token()).subscribe({
        next: (i) => {
          this.info.set(i);
          this.state.set('ready');
        },
        error: () => this.state.set('invalid'),
      }),
    );
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    this.serverErrors.set({});
    this.account
      .resetPassword({ token: this.token(), ...this.form.getRawValue() })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: () => {
          this.toasts.ok('Password reset successful – sign in again.');
          this.router.navigate(['/login'], { queryParams: { reason: 'password_reset' } });
        },
        error: (e) => {
          const fields = apiFieldErrors(e);
          if (fields['token']) return this.state.set('invalid');
          this.serverErrors.set(fields);
          if (!Object.keys(fields).length) this.error.set(apiErrorMessage(e));
        },
      });
  }
}
