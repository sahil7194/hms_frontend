import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService, SignOutReason } from '../../core/auth/auth.service';
import { apiErrorMessage } from '../../core/api/api-error';
import { environment } from '../../core/environment';
import { DEMO_ACCOUNTS, DemoAccount, resetMockDb } from '../../core/mock/dev';
import { Icon } from '../../shared/ui/icon';
import { Logo } from '../../shared/ui/logo';

@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, Icon, Logo],
  templateUrl: './login.html',
})
export class LoginPage {
  /** Bound from ?returnUrl= by withComponentInputBinding(). */
  readonly returnUrl = input<string>();
  /** Bound from ?reason= when the app sent the user back here. */
  readonly reason = input<SignOutReason>();

  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly form = inject(NonNullableFormBuilder).group({
    login: ['', [Validators.required]],
    password: ['', [Validators.required]],
  });
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly showPassword = signal(false);
  /** Mock mode only: one login per role, grouped by scope. */
  protected readonly demoGroups = environment.useMockApi
    ? [...new Set(DEMO_ACCOUNTS.map((a) => a.group))].map((group) => ({ group, accounts: DEMO_ACCOUNTS.filter((a) => a.group === group) }))
    : [];

  protected readonly notice = computed(() => {
    switch (this.reason()) {
      case 'expired': return 'Your session expired. Sign in again to continue.';
      case 'revoked': return 'You were signed out on this device. Sign in again to continue.';
      case 'password_reset': return 'Password reset successful – sign in with your new password.';
      default: return null;
    }
  });

  /** Wipes saved mock changes and reloads with fresh seed data. */
  resetDemo(): void {
    resetMockDb();
  }

  useDemo(account: DemoAccount): void {
    this.form.setValue({ login: account.login, password: account.password });
    this.submit();
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    this.auth
      .login(this.form.getRawValue())
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: () => {
          const raw = this.returnUrl();
          // In-app paths only: "/x" yes; "//host", "/\\host", "https://…" never.
          const target = raw && /^\/(?![\/\\])/.test(raw) ? raw : null;
          const sameScope = target && target.startsWith('/platform') === this.auth.isPlatformUser();
          this.router.navigateByUrl(sameScope ? target : this.auth.homeUrl());
        },
        error: (err) => this.error.set(apiErrorMessage(err)),
      });
  }
}
