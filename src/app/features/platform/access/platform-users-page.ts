import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { apiErrorMessage, apiFieldErrors } from '../../../core/api/api-error';
import { PlatformClinicsService, PlatformUser } from '../../../core/api/platform-clinics.service';
import { PlatformUserFilters, PlatformUsersService } from '../../../core/api/platform-users.service';
import { RolesService } from '../../../core/api/roles.service';
import { AuthService } from '../../../core/auth/auth.service';
import { CanDirective } from '../../../core/auth/has-permission.directive';
import { AuthSession, IdName, PageMeta } from '../../../core/models';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog';
import { FieldError } from '../../../shared/ui/field-error';
import { Icon } from '../../../shared/ui/icon';
import { Modal } from '../../../shared/ui/modal';
import { Pagination } from '../../../shared/ui/pagination';
import { ToastService } from '../../../shared/ui/toast';
import { describeUserAgent, stamp } from '../../../shared/util/account';
import { initials } from '../../../shared/util/format';
import { Role } from '../../clinic/users/user.models';

type Scope = '' | 'platform' | 'clinic';
type Ask = { user: PlatformUser; kind: 'deactivate' | 'activate' | 'logout' | 'delete' };

/** /platform/users — §A2 for the SSS: platform staff (full CRUD) and clinic staff (status, sessions, reset link). Boards A-Users / PlatformSidebar. */
@Component({
  selector: 'app-platform-users-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, CanDirective, ConfirmDialog, FieldError, Icon, Modal, Pagination],
  template: `
    <div class="flex flex-col gap-5 p-4 md:px-8 md:py-7">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div class="flex flex-col gap-1">
          <h1 class="text-2xl font-semibold">Users</h1>
          <p class="text-sm text-muted">Platform staff and every clinic’s staff. Clinic staff are edited by their clinic admin – here you can only lock them out or help them sign in.</p>
        </div>
        <button *appCan="'platform.user.create'" type="button" class="btn-primary h-10" (click)="openForm(null)"><app-icon name="plus" />Add platform user</button>
      </div>

      <div class="flex gap-1 rounded-lg bg-slate-100 p-1 text-sm font-medium self-start" role="tablist" aria-label="Scope">
        @for (s of scopes; track s.v) {
          <button type="button" role="tab" class="rounded-md px-3.5 py-1.5" [attr.aria-selected]="scope() === s.v"
            [class]="scope() === s.v ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'" (click)="setScope(s.v)">{{ s.label }}</button>
        }
      </div>

      @if (resetLink(); as link) {
        <div class="flex flex-wrap items-center gap-2.5 rounded-md border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900">
          <app-icon name="mail" /><span class="flex-1">Dev only – the email isn’t really sent. Reset link for {{ link.email }}:</span>
          <a [routerLink]="['/reset-password', link.token]" class="font-semibold underline">Open link</a>
          <button type="button" class="opacity-70 hover:opacity-100" aria-label="Dismiss" (click)="resetLink.set(null)"><app-icon name="x" [size]="14" /></button>
        </div>
      }
      @if (error(); as msg) {
        <div role="alert" class="flex items-center gap-2.5 rounded-md border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800">
          <app-icon name="alert" /><span class="flex-1">{{ msg }}</span><button type="button" class="font-semibold underline" (click)="load()">Retry</button>
        </div>
      }

      <section class="card">
        <div class="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
          <input type="search" aria-label="Search users" placeholder="Search name, email or phone" class="input h-[38px] w-full sm:w-64"
            [ngModel]="search()" (ngModelChange)="search.set($event); reload()" />
          @if (scope() !== 'platform') {
            <select aria-label="Clinic" class="input h-[38px] w-auto" [ngModel]="clinic()" (ngModelChange)="clinic.set($event); reload()">
              <option [ngValue]="''">All clinics</option>
              @for (c of clinics(); track c.id) { <option [ngValue]="c.id">{{ c.name }}</option> }
            </select>
          }
          @if (scope() === 'platform') {
            <select aria-label="Role" class="input h-[38px] w-auto" [ngModel]="roleId()" (ngModelChange)="roleId.set($event); reload()">
              <option [ngValue]="''">Any role</option>
              @for (r of roles(); track r.id) { <option [ngValue]="r.id">{{ r.name }}</option> }
            </select>
          }
          <select aria-label="Status" class="input h-[38px] w-auto" [ngModel]="active()" (ngModelChange)="active.set($event); reload()">
            <option value="">Active and inactive</option><option value="true">Active</option><option value="false">Inactive</option>
          </select>
        </div>

        <div class="hidden relative overflow-x-auto md:block">
          <table class="w-full text-sm">
            <thead>
              <tr class="border-b border-border text-left text-xs text-muted">
                <th class="px-4 py-2.5 font-semibold">Name</th><th class="px-4 py-2.5 font-semibold">Belongs to</th><th class="px-4 py-2.5 font-semibold">Roles</th>
                <th class="px-4 py-2.5 font-semibold">Last sign-in</th><th class="px-4 py-2.5 font-semibold">Status</th><th class="px-4 py-2.5"></th>
              </tr>
            </thead>
            <tbody [class.opacity-60]="loading()">
              @for (u of rows(); track u.id) {
                <tr class="border-b border-slate-100 last:border-0">
                  <td class="px-4 py-3">
                    <div class="flex items-center gap-3">
                      <span class="grid size-8 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold">{{ initials(u.name) }}</span>
                      <div class="min-w-0"><div class="font-medium">{{ u.name }}@if (u.id === me) { <span class="text-muted"> (you)</span> }</div><div class="truncate text-[13px] text-muted">{{ u.email }}</div></div>
                    </div>
                  </td>
                  <td class="px-4 py-3">
                    @if (u.clinic; as c) { <a [routerLink]="['/platform/clinics', c.id]" class="hover:text-primary">{{ c.name }}</a> } @else { <span class="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">Platform</span> }
                  </td>
                  <td class="px-4 py-3">{{ roleNames(u) }}</td>
                  <td class="px-4 py-3 tabular-nums text-muted">{{ u.last_login_at ? stamp(u.last_login_at) : 'Never' }}</td>
                  <td class="px-4 py-3">
                    <span class="rounded-full px-2.5 py-0.5 text-xs font-semibold" [class]="u.is_active ? 'bg-green-50 text-green-800' : 'bg-slate-100 text-muted'">{{ u.is_active ? 'Active' : 'Inactive' }}</span>
                  </td>
                  <td class="px-4 py-3">
                    <div class="flex justify-end gap-3 text-[13px] font-semibold whitespace-nowrap">
                      @if (canUpdate && !u.clinic) { <button type="button" class="text-primary" (click)="openForm(u)">Edit</button> }
                      <button type="button" class="text-muted hover:text-ink" (click)="openUser(u)">Manage</button>
                    </div>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="6" class="px-4 py-12 text-center text-muted">{{ loading() ? 'Loading…' : 'No users match these filters.' }}</td></tr>
              }
            </tbody>
          </table>
        </div>

        <ul class="divide-y divide-slate-100 md:hidden">
          @for (u of rows(); track u.id) {
            <li>
              <button type="button" class="flex w-full items-center gap-3 px-4 py-3 text-left" (click)="openUser(u)">
                <span class="grid size-9 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold">{{ initials(u.name) }}</span>
                <span class="min-w-0 flex-1">
                  <span class="block font-medium">{{ u.name }}</span>
                  <span class="block truncate text-[13px] text-muted">{{ u.clinic?.name ?? 'Platform' }} · {{ roleNames(u) }}</span>
                </span>
                <span class="size-2 rounded-full" [class]="u.is_active ? 'bg-green-600' : 'bg-slate-300'" [attr.aria-label]="u.is_active ? 'Active' : 'Inactive'"></span>
              </button>
            </li>
          } @empty {
            <li class="px-4 py-12 text-center text-muted">{{ loading() ? 'Loading…' : 'No users match these filters.' }}</li>
          }
        </ul>
        <app-pagination [meta]="meta()" noun="users" (page)="page.set($event); load()" />
      </section>
    </div>

    <!-- manage: status, sessions, reset link, delete -->
    <app-modal [open]="!!sel()" [title]="sel()?.name ?? ''" [subtitle]="selSubtitle()" (closed)="sel.set(null)">
      @if (sel(); as u) {
        <h3 class="mb-2 text-sm font-semibold">Signed-in devices</h3>
        <ul class="mb-5 divide-y divide-slate-100 rounded-md border border-border">
          @for (s of sessions() ?? []; track s.id) {
            <li class="flex items-center gap-3 px-3 py-2.5 text-sm">
              <app-icon [name]="device(s).kind" />
              <span class="flex-1"><span class="block font-medium">{{ device(s).name }}</span><span class="text-[13px] text-muted">{{ s.ip_address }} · since {{ stamp(s.created_at) }}</span></span>
            </li>
          } @empty {
            <li class="px-3 py-4 text-center text-[13px] text-muted">{{ sessions() === null ? 'Loading…' : 'Not signed in anywhere.' }}</li>
          }
        </ul>
        @if (canUpdate) {
          <div class="flex flex-col gap-2">
            <button type="button" class="btn-outline justify-start" [disabled]="!(sessions()?.length)" (click)="ask.set({ user: u, kind: 'logout' })"><app-icon name="monitor" />Log out of all devices</button>
            <button type="button" class="btn-outline justify-start" [disabled]="busy()" (click)="sendReset(u)"><app-icon name="mail" />Send password reset link</button>
            @if (u.id !== me) {
              <button type="button" class="btn-outline justify-start" (click)="ask.set({ user: u, kind: u.is_active ? 'deactivate' : 'activate' })">
                <app-icon [name]="u.is_active ? 'x' : 'check'" />{{ u.is_active ? 'Deactivate' : 'Activate' }}
              </button>
            }
            @if (canDelete && !u.clinic && u.id !== me) {
              <button type="button" class="btn-outline justify-start text-danger" (click)="ask.set({ user: u, kind: 'delete' })">Delete user</button>
            }
          </div>
        } @else {
          <p class="text-[13px] text-muted">You can view this user but not change them.</p>
        }
      }
    </app-modal>

    @if (ask(); as a) {
      @let t = askText();
      <app-confirm-dialog [open]="true" [title]="t.title" [message]="t.message" [confirmLabel]="t.label" [danger]="a.kind !== 'activate'" [busy]="busy()"
        (confirmed)="doAsk()" (closed)="ask.set(null)" />
    }

    <!-- create / edit platform user -->
    <app-modal [open]="formOpen()" [title]="editing() ? 'Edit ' + editing()!.name : 'Add platform user'" subtitle="Platform staff sign in to this console, not to a clinic." (closed)="formOpen.set(false)">
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="sm:col-span-2">
          <label for="u-name" class="label">Full name</label>
          <input id="u-name" class="input h-10" [ngModel]="fName()" (ngModelChange)="fName.set($event)" autocomplete="off" />
          <app-field-error [server]="fErrors()['name']" />
        </div>
        <div>
          <label for="u-email" class="label">Email</label>
          <input id="u-email" type="email" class="input h-10" [ngModel]="fEmail()" (ngModelChange)="fEmail.set($event)" autocomplete="off" />
          <app-field-error [server]="fErrors()['email']" />
        </div>
        <div>
          <label for="u-phone" class="label">Phone (optional)</label>
          <input id="u-phone" type="tel" class="input h-10" placeholder="+919876543210" [ngModel]="fPhone()" (ngModelChange)="fPhone.set($event)" />
          <app-field-error [server]="fErrors()['phone_number']" />
        </div>
        <div class="sm:col-span-2">
          <label for="u-pw" class="label">{{ editing() ? 'New password (leave blank to keep)' : 'Password' }}</label>
          <input id="u-pw" type="password" class="input h-10" autocomplete="new-password" [ngModel]="fPassword()" (ngModelChange)="fPassword.set($event)" />
          <p class="mt-1 text-[12px] text-muted">At least 8 characters with a letter and a number.</p>
          <app-field-error [server]="fErrors()['password']" />
        </div>
        <fieldset class="sm:col-span-2">
          <legend class="label">Roles</legend>
          <div class="flex flex-col gap-2">
            @for (r of roles(); track r.id) {
              <label class="flex items-start gap-2.5 rounded-md border border-border px-3 py-2.5 text-sm" [class]="hasRole(r.id) ? 'border-primary bg-primary/5' : ''">
                <input type="checkbox" class="mt-0.5" [checked]="hasRole(r.id)" (change)="toggleRole(r.id)" />
                <span><span class="font-medium">{{ r.name }}</span>@if (r.description) { <span class="block text-[13px] text-muted">{{ r.description }}</span> }</span>
              </label>
            }
          </div>
          <app-field-error [server]="fErrors()['role_ids']" />
        </fieldset>
        <label class="flex items-center gap-2.5 text-sm sm:col-span-2">
          <input type="checkbox" [checked]="fActive()" (change)="fActive.set(!fActive())" [disabled]="editing()?.id === me" /> Active – can sign in
        </label>
      </div>
      <ng-container footer>
        <button type="button" class="btn-outline" (click)="formOpen.set(false)">Cancel</button>
        <button type="button" class="btn-primary" (click)="save()" [disabled]="busy()">{{ busy() ? 'Saving…' : editing() ? 'Save changes' : 'Add user' }}</button>
      </ng-container>
    </app-modal>
  `,
})
export class PlatformUsersPage {
  /** ?clinic_id= from the clinic detail's Staff tab. */
  readonly clinic_id = input<string>();

  private readonly api = inject(PlatformUsersService);
  private readonly rolesApi = inject(RolesService);
  private readonly clinicsApi = inject(PlatformClinicsService);
  private readonly toasts = inject(ToastService);
  private readonly auth = inject(AuthService);

  protected readonly stamp = stamp;
  protected readonly initials = initials;
  protected readonly device = (s: Omit<AuthSession, 'is_current'>) => describeUserAgent(s.user_agent);
  protected readonly me = this.auth.user()?.id ?? 0;
  protected readonly canUpdate = this.auth.hasPermission('platform.user.update');
  protected readonly canDelete = this.auth.hasPermission('platform.user.delete');
  protected readonly scopes: { v: Scope; label: string }[] = [
    { v: '', label: 'Everyone' }, { v: 'platform', label: 'Platform staff' }, { v: 'clinic', label: 'Clinic staff' },
  ];

  protected readonly scope = signal<Scope>('');
  protected readonly search = signal('');
  protected readonly clinic = signal<number | ''>('');
  protected readonly roleId = signal<number | ''>('');
  protected readonly active = signal<'' | 'true' | 'false'>('');
  protected readonly page = signal(1);
  protected readonly rows = signal<PlatformUser[]>([]);
  protected readonly meta = signal<PageMeta | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly clinics = signal<IdName[]>([]);
  protected readonly roles = signal<Role[]>([]);

  protected readonly sel = signal<PlatformUser | null>(null);
  protected readonly selSubtitle = computed(() => {
    const u = this.sel();
    return u ? `${u.email} · ${u.clinic?.name ?? 'Platform'} · ${this.roleNames(u)}` : '';
  });
  protected readonly sessions = signal<Omit<AuthSession, 'is_current'>[] | null>(null);
  protected readonly ask = signal<Ask | null>(null);
  protected readonly busy = signal(false);
  protected readonly resetLink = signal<{ email: string; token: string } | null>(null);

  protected readonly formOpen = signal(false);
  protected readonly editing = signal<PlatformUser | null>(null);
  protected readonly fName = signal('');
  protected readonly fEmail = signal('');
  protected readonly fPhone = signal('');
  protected readonly fPassword = signal('');
  protected readonly fRoles = signal<number[]>([]);
  protected readonly fActive = signal(true);
  protected readonly fErrors = signal<Record<string, string[]>>({});

  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    afterNextRender(() => {
      const cid = Number(this.clinic_id());
      if (cid) {
        this.scope.set('clinic');
        this.clinic.set(cid);
      }
      this.load();
      this.clinicsApi.list({ per_page: 100 }).subscribe((r) => this.clinics.set(r.data.map((c) => ({ id: c.id, name: c.name }))));
      this.rolesApi.list().subscribe((r) => this.roles.set(r));
    });
  }

  protected roleNames(u: PlatformUser): string {
    return u.roles.map((r) => r.name).join(', ') || '—';
  }

  protected setScope(s: Scope): void {
    this.scope.set(s);
    if (s === 'platform') this.clinic.set('');
    if (s !== 'platform') this.roleId.set('');
    this.reload();
  }

  protected reload(): void {
    this.page.set(1);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.load(), 200);
  }

  load(): void {
    const f: PlatformUserFilters = {
      search: this.search().trim(), scope: this.scope(), clinic_id: this.clinic(), role_id: this.roleId(), is_active: this.active(), page: this.page(),
    };
    this.loading.set(true);
    this.error.set(null);
    this.api
      .list(f)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (r) => {
          this.rows.set(r.data);
          this.meta.set(r.meta ?? null);
        },
        error: (e) => this.error.set(apiErrorMessage(e)),
      });
  }

  // ── manage ──
  protected openUser(u: PlatformUser): void {
    this.sel.set(u);
    this.sessions.set(null);
    this.api.sessions(u.id).subscribe({ next: (s) => this.sessions.set(s), error: () => this.sessions.set([]) });
  }

  protected sendReset(u: PlatformUser): void {
    this.busy.set(true);
    this.api
      .sendResetLink(u.id)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: (r) => {
          this.toasts.ok(`Password reset link sent to ${u.email}`);
          if (r.meta?.dev_reset_token) this.resetLink.set({ email: u.email, token: r.meta.dev_reset_token });
          this.sel.set(null);
        },
        error: (e) => this.toasts.error(e),
      });
  }

  protected askText(): { title: string; message: string; label: string } {
    const a = this.ask();
    if (!a) return { title: '', message: '', label: '' };
    const n = a.user.name;
    switch (a.kind) {
      case 'deactivate':
        return { title: `Deactivate ${n}?`, message: 'They are signed out everywhere and can’t sign in until reactivated.', label: 'Deactivate' };
      case 'activate':
        return { title: `Activate ${n}?`, message: 'They can sign in again with their current password.', label: 'Activate' };
      case 'logout':
        return { title: `Log ${n} out of all devices?`, message: 'They stay active and can sign in again straight away.', label: 'Log out everywhere' };
      default:
        return { title: `Delete ${n}?`, message: 'Their account is removed. Records they created keep their name.', label: 'Delete user' };
    }
  }

  protected doAsk(): void {
    const a = this.ask();
    if (!a) return;
    const done = (msg: string) => {
      this.ask.set(null);
      this.sel.set(null);
      this.toasts.ok(msg);
      this.load();
    };
    const fail = (e: unknown) => this.toasts.error(e);
    this.busy.set(true);
    const stop = finalize(() => this.busy.set(false));
    const u = a.user;
    if (a.kind === 'logout') this.api.revokeSessions(u.id).pipe(stop).subscribe({ next: () => done(`${u.name} logged out everywhere`), error: fail });
    else if (a.kind === 'delete') this.api.remove(u.id).pipe(stop).subscribe({ next: () => done(`${u.name} deleted`), error: fail });
    else this.api.setActive(u.id, a.kind === 'activate').pipe(stop).subscribe({ next: () => done(`${u.name} ${a.kind}d`), error: fail });
  }

  // ── form ──
  protected openForm(u: PlatformUser | null): void {
    this.editing.set(u);
    this.fName.set(u?.name ?? '');
    this.fEmail.set(u?.email ?? '');
    this.fPhone.set(u?.phone_number ?? '');
    this.fPassword.set('');
    this.fRoles.set(u?.roles.map((r) => r.id) ?? []);
    this.fActive.set(u?.is_active ?? true);
    this.fErrors.set({});
    this.formOpen.set(true);
  }

  protected hasRole(id: number): boolean {
    return this.fRoles().includes(id);
  }

  protected toggleRole(id: number): void {
    this.fRoles.update((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  }

  protected save(): void {
    const u = this.editing();
    const body = {
      name: this.fName().trim(), email: this.fEmail().trim(), phone_number: this.fPhone().trim() || null, is_active: this.fActive(),
      role_ids: this.fRoles(), clinic_id: null, ...(this.fPassword() ? { password: this.fPassword() } : {}),
    };
    this.busy.set(true);
    this.fErrors.set({});
    (u ? this.api.update(u.id, body) : this.api.create(body)).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: (r) => {
        this.formOpen.set(false);
        this.toasts.ok(u ? `${r.name} updated` : `${r.name} added`);
        this.load();
      },
      error: (e) => {
        this.fErrors.set(apiFieldErrors(e));
        if (!Object.keys(apiFieldErrors(e)).length) this.toasts.error(e);
      },
    });
  }
}
