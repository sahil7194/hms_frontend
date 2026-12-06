import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AccountService } from '../../core/api/account.service';
import { apiErrorMessage, apiFieldErrors } from '../../core/api/api-error';
import { FieldError } from '../../shared/ui/field-error';
import { Icon } from '../../shared/ui/icon';
import { AuthFrame } from './auth-frame';

const RESEND_AFTER_S = 45;

/** §A1.5 — board A-AuthRecovery 1 + 2. */
@Component({
  selector: 'app-forgot-password',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, Icon, FieldError, AuthFrame],
  template: `
    <app-auth-frame>
      @if (!sent()) {
        <form [formGroup]="form" (ngSubmit)="submit()" class="flex flex-col gap-5" novalidate>
          <div class="flex flex-col gap-1.5">
            <h1 class="text-2xl font-bold tracking-[-0.01em]">Reset your password</h1>
            <p class="text-[15px] text-muted">Enter the email on your account and we’ll send a reset link.</p>
          </div>
          @if (error(); as msg) {
            <div role="alert" class="flex gap-2.5 rounded-md border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800">
              <app-icon name="alert" class="mt-px" /><span>{{ msg }}</span>
            </div>
          }
          <div>
            <label for="email" class="label">Email</label>
            <input id="email" type="email" formControlName="email" autocomplete="email" class="input h-11 text-[15px]"
              [attr.aria-invalid]="form.controls.email.touched && form.controls.email.invalid" />
            <app-field-error [control]="form.controls.email" [server]="serverErrors()['email']" requiredText="Enter your email." />
          </div>
          <button type="submit" class="btn-primary h-11 text-[15px]" [disabled]="loading()">{{ loading() ? 'Sending…' : 'Send reset link' }}</button>
          <a routerLink="/login" class="inline-flex items-center justify-center gap-1.5 text-sm font-semibold text-primary hover:text-primary-hover">
            <app-icon name="arrowLeft" [size]="16" /> Back to sign in
          </a>
        </form>
      } @else {
        <div class="flex flex-col items-center gap-4 text-center">
          <span class="inline-flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary"><app-icon name="mail" [size]="22" /></span>
          <div class="flex flex-col gap-1.5">
            <h1 class="text-xl font-bold">If the email exists, a link is on its way</h1>
            <p class="text-sm text-muted">We never confirm whether an account exists. The link works once and expires in 30 minutes.</p>
          </div>
          @if (devLink(); as link) {
            <div class="w-full rounded-lg border border-dashed border-amber-300 bg-amber-50 p-3 text-left text-[13px] text-amber-900">
              <p class="font-semibold">Mock API · no email is sent</p>
              <a [routerLink]="link" class="mt-1 inline-block font-semibold text-primary underline">Open the reset link</a>
            </div>
          }
          <button type="button" class="btn-outline h-10 w-full" (click)="submit()" [disabled]="countdown() > 0 || loading()">
            {{ countdown() > 0 ? 'Resend in 0:' + (countdown() < 10 ? '0' : '') + countdown() : loading() ? 'Sending…' : 'Resend link' }}
          </button>
          <a routerLink="/login" class="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:text-primary-hover">
            <app-icon name="arrowLeft" [size]="16" /> Back to sign in
          </a>
        </div>
      }
    </app-auth-frame>
  `,
})
export class ForgotPasswordPage {
  private readonly account = inject(AccountService);

  protected readonly form = inject(NonNullableFormBuilder).group({ email: ['', [Validators.required, Validators.email]] });
  protected readonly loading = signal(false);
  protected readonly sent = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly serverErrors = signal<Record<string, string[]>>({});
  protected readonly countdown = signal(0);
  protected readonly devLink = signal<string | null>(null);

  private timer: ReturnType<typeof setInterval> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearInterval(this.timer));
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
      .forgotPassword(this.form.getRawValue().email.trim())
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (r) => {
          this.sent.set(true);
          this.devLink.set(r.meta?.dev_reset_token ? `/reset-password/${r.meta.dev_reset_token}` : null);
          this.startCountdown();
        },
        error: (e) => {
          this.serverErrors.set(apiFieldErrors(e));
          if (!Object.keys(this.serverErrors()).length) this.error.set(apiErrorMessage(e));
        },
      });
  }

  private startCountdown(): void {
    clearInterval(this.timer);
    this.countdown.set(RESEND_AFTER_S);
    this.timer = setInterval(() => {
      this.countdown.update((n) => n - 1);
      if (this.countdown() <= 0) clearInterval(this.timer);
    }, 1000);
  }
}
