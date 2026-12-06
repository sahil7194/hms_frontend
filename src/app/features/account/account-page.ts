import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { AccountService } from '../../core/api/account.service';
import { apiErrorMessage, apiFieldErrors } from '../../core/api/api-error';
import { AuthService } from '../../core/auth/auth.service';
import { AuthSession } from '../../core/models';
import { Icon } from '../../shared/ui/icon';
import { Modal } from '../../shared/ui/modal';
import { PageHeader } from '../../shared/ui/page-header';
import { ToastService } from '../../shared/ui/toast';
import { describeUserAgent, stamp, stampDate } from '../../shared/util/account';
import { initials, prettyPhone } from '../../shared/util/format';
import { PasswordField } from '../auth/password-field';
import { matchPassword } from '../auth/reset-password';

/** §A1.4, §A1.7–A1.10 — board A-AccountSecurity. Same page in the platform and clinic shells. */
@Component({
  selector: 'app-account-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, Icon, Modal, PageHeader, PasswordField],
  template: `
    <app-page-header title="My account" subtitle="Your profile, password and the devices signed in to your account" />

    <div class="grid gap-5 p-4 md:p-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
      <div class="flex flex-col gap-5">
        @if (auth.user(); as u) {
          <section class="card p-5" aria-labelledby="profile-h">
            <h2 id="profile-h" class="sr-only">Profile</h2>
            <div class="flex items-center gap-4">
              <span class="inline-flex size-14 shrink-0 items-center justify-center rounded-full bg-primary-soft text-lg font-bold text-primary-ink">{{ initials(u.name) }}</span>
              <div class="min-w-0">
                <p class="truncate text-lg font-semibold">{{ u.name }}</p>
                <p class="truncate text-sm text-muted">{{ u.email }}@if (u.phone_number) { · {{ prettyPhone(u.phone_number) }} }</p>
              </div>
            </div>
            <dl class="mt-5 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 text-sm">
              <dt class="text-muted">{{ u.clinic ? 'Clinic' : 'Scope' }}</dt>
              <dd class="font-medium">{{ u.clinic?.name ?? 'Platform (SSS)' }}</dd>
              <dt class="text-muted">Roles</dt>
              <dd class="flex flex-wrap gap-1.5">
                @for (r of u.roles; track r.id) { <span class="rounded-full bg-bg px-2 py-0.5 text-xs font-medium ring-1 ring-border">{{ r.name }}</span> }
              </dd>
              <dt class="text-muted">Last login</dt>
              <dd>{{ stamp(u.last_login_at) }}</dd>
              <dt class="text-muted">Permissions</dt>
              <dd>{{ u.permissions.length }}</dd>
            </dl>
          </section>
        }

        <section class="card p-5" aria-labelledby="pw-h">
          <h2 id="pw-h" class="text-base font-semibold">Change password</h2>
          <p class="mt-0.5 text-[13px] text-muted">Other devices are signed out when you change it.</p>
          <form [formGroup]="pwForm" (ngSubmit)="changePassword()" class="mt-4 flex flex-col gap-4" novalidate>
            <div>
              <app-password-field fieldId="current_password" label="Current password" autocomplete="current-password"
                [control]="pwForm.controls.current_password" [server]="pwErrors()['current_password']" requiredText="Enter your current password." />
            </div>
            <div>
              <app-password-field fieldId="new_password" label="New password" autocomplete="new-password" [meter]="true"
                [control]="pwForm.controls.password" [server]="pwErrors()['password']" requiredText="Enter a new password." />
            </div>
            <div>
              <app-password-field fieldId="confirm_new_password" label="Confirm new password" autocomplete="new-password"
                [control]="pwForm.controls.confirm_password" [server]="pwErrors()['confirm_password']" requiredText="Confirm your new password." />
            </div>
            <div><button type="submit" class="btn-primary" [disabled]="pwSaving()">{{ pwSaving() ? 'Updating…' : 'Update password' }}</button></div>
          </form>
        </section>
      </div>

      <section class="card self-start" aria-labelledby="dev-h">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-border p-5">
          <div>
            <h2 id="dev-h" class="text-base font-semibold">Signed-in devices</h2>
            <p class="mt-0.5 text-[13px] text-muted">
              @if (sessions(); as s) { {{ s.length }} active session{{ s.length === 1 ? '' : 's' }} · each lasts 7 days } @else { Loading… }
            </p>
          </div>
          <button type="button" class="btn-outline" (click)="confirmAll.set(true)" [disabled]="!others()">Log out all other devices</button>
        </div>
        @if (loadError(); as msg) {
          <div class="flex items-center justify-between gap-3 p-5 text-sm text-danger">
            <span>{{ msg }}</span><button type="button" class="btn-outline h-8" (click)="load()">Retry</button>
          </div>
        }
        <ul class="divide-y divide-border">
          @for (s of sessions() ?? []; track s.id) {
            @let d = device(s);
            <li class="flex items-center gap-3.5 px-5 py-4">
              <span class="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-bg text-muted ring-1 ring-border">
                <app-icon [name]="d.kind" [size]="20" />
              </span>
              <div class="min-w-0 flex-1">
                <p class="flex flex-wrap items-center gap-2 text-sm font-semibold">
                  {{ d.name }}
                  @if (s.is_current) { <span class="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary-ink">This device</span> }
                </p>
                <p class="mt-0.5 text-[13px] text-muted">{{ s.ip_address }} · signed in {{ stamp(s.created_at) }} · expires {{ stampDate(s.expires_at) }}</p>
              </div>
              @if (!s.is_current) {
                <button type="button" class="btn-ghost h-8 text-danger" (click)="revoke(s)" [disabled]="busyId() === s.id"
                  [attr.aria-label]="'Log out ' + d.name">{{ busyId() === s.id ? 'Logging out…' : 'Log out' }}</button>
              }
            </li>
          }
        </ul>
      </section>
    </div>

    <app-modal [open]="confirmAll()" title="Log out all other devices?" (closed)="confirmAll.set(false)">
      <p class="text-sm text-muted">{{ others() }} other session{{ others() === 1 ? '' : 's' }} will be signed out. This device stays signed in.</p>
      <div class="mt-5 flex justify-end gap-2">
        <button type="button" class="btn-outline" (click)="confirmAll.set(false)">Cancel</button>
        <button type="button" class="btn-danger" (click)="logoutOthers()" [disabled]="allBusy()">{{ allBusy() ? 'Logging out…' : 'Log out others' }}</button>
      </div>
    </app-modal>
  `,
})
export class AccountPage {
  protected readonly auth = inject(AuthService);
  private readonly account = inject(AccountService);
  private readonly toasts = inject(ToastService);

  protected readonly initials = initials;
  protected readonly prettyPhone = prettyPhone;
  protected readonly stamp = stamp;
  protected readonly stampDate = stampDate;
  protected readonly device = (s: AuthSession) => describeUserAgent(s.user_agent);

  protected readonly sessions = signal<AuthSession[] | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly others = computed(() => (this.sessions() ?? []).filter((s) => !s.is_current).length);
  protected readonly busyId = signal<number | null>(null);
  protected readonly confirmAll = signal(false);
  protected readonly allBusy = signal(false);

  protected readonly pwForm = inject(NonNullableFormBuilder).group(
    {
      current_password: ['', Validators.required],
      password: ['', [Validators.required, Validators.minLength(8)]],
      confirm_password: ['', Validators.required],
    },
    { validators: matchPassword },
  );
  protected readonly pwSaving = signal(false);
  protected readonly pwErrors = signal<Record<string, string[]>>({});

  constructor() {
    afterNextRender(() => {
      this.auth.syncMe();
      this.load();
    });
  }

  load(): void {
    this.loadError.set(null);
    this.account.sessions().subscribe({
      next: (s) => this.sessions.set(s),
      error: (e) => this.loadError.set(apiErrorMessage(e)),
    });
  }

  revoke(s: AuthSession): void {
    this.busyId.set(s.id);
    this.account
      .revokeSession(s.id)
      .pipe(finalize(() => this.busyId.set(null)))
      .subscribe({
        next: () => {
          this.toasts.ok(`Logged out ${describeUserAgent(s.user_agent).name}`);
          this.sessions.update((rows) => (rows ?? []).filter((r) => r.id !== s.id));
        },
        error: (e) => this.toasts.error(e),
      });
  }

  logoutOthers(): void {
    this.allBusy.set(true);
    this.account
      .logoutOthers()
      .pipe(finalize(() => this.allBusy.set(false)))
      .subscribe({
        next: (msg) => {
          this.confirmAll.set(false);
          this.toasts.ok(msg.charAt(0).toUpperCase() + msg.slice(1));
          this.sessions.update((rows) => (rows ?? []).filter((r) => r.is_current));
        },
        error: (e) => this.toasts.error(e),
      });
  }

  changePassword(): void {
    if (this.pwForm.invalid) {
      this.pwForm.markAllAsTouched();
      return;
    }
    this.pwSaving.set(true);
    this.pwErrors.set({});
    this.account
      .changePassword(this.pwForm.getRawValue())
      .pipe(finalize(() => this.pwSaving.set(false)))
      .subscribe({
        next: () => {
          this.toasts.ok('Password updated · other devices signed out');
          this.pwForm.reset();
          this.load();
        },
        error: (e) => {
          const f = apiFieldErrors(e);
          this.pwErrors.set(f);
          if (!Object.keys(f).length) this.toasts.error(e);
        },
      });
  }
}
