import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { CanDirective } from '../../../core/auth/has-permission.directive';
import { BillingService } from '../../../core/api/billing.service';
import { RolesService } from '../../../core/api/roles.service';
import { UsersService } from '../../../core/api/users.service';
import { apiErrorMessage } from '../../../core/api/api-error';
import { PageMeta } from '../../../core/models';
import { Icon } from '../../../shared/ui/icon';
import { Modal } from '../../../shared/ui/modal';
import { Pagination } from '../../../shared/ui/pagination';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { ToastService } from '../../../shared/ui/toast';
import { initials, prettyPhone } from '../../../shared/util/format';
import { ClinicUser, Role } from './user.models';
import { UserForm } from './user-form';

type Confirm = { kind: 'deactivate' | 'delete'; user: ClinicUser };

@Component({
  selector: 'app-users-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, NgTemplateOutlet, Icon, StatusBadge, Pagination, Modal, CanDirective, UserForm],
  templateUrl: './users-page.html',
  host: { '(document:click)': 'menuFor.set(null)' },
})
export class UsersPage {
  private readonly api = inject(UsersService);
  private readonly rolesApi = inject(RolesService);
  private readonly billing = inject(BillingService);
  private readonly auth = inject(AuthService);
  private readonly toasts = inject(ToastService);

  protected readonly rows = signal<ClinicUser[]>([]);
  protected readonly meta = signal<PageMeta | null>(null);
  protected readonly roles = signal<Role[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly usage = signal<{ used: number; max: number | null; plan: string } | null>(null);

  protected readonly search = signal('');
  protected readonly roleId = signal<number | ''>('');
  protected readonly active = signal<'true' | 'false' | ''>('');
  protected readonly page = signal(1);

  protected readonly menuFor = signal<number | null>(null);
  protected readonly busyId = signal<number | null>(null);
  protected readonly formOpen = signal(false);
  protected readonly editing = signal<ClinicUser | null>(null);
  protected readonly confirm = signal<Confirm | null>(null);

  protected readonly meId = this.auth.user()?.id ?? null;
  protected readonly usagePct = computed(() => {
    const u = this.usage();
    return u?.max ? Math.min(100, Math.round((u.used / u.max) * 100)) : 0;
  });
  protected readonly subtitle = computed(() => {
    const u = this.usage();
    if (!u) return `Staff accounts for ${this.auth.clinic()?.name ?? 'your clinic'}`;
    return u.max == null ? `${u.used} active users · ${u.plan} plan (unlimited)` : `${u.used} of ${u.max} users on ${u.plan} plan`;
  });

  protected readonly initials = initials;
  protected readonly prettyPhone = prettyPhone;
  private searchTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    afterNextRender(() => {
      this.load();
      this.rolesApi.list().subscribe({ next: (r) => this.roles.set(r), error: (e) => this.toasts.error(e) });
      this.loadUsage();
    });
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .list({ search: this.search().trim(), role_id: this.roleId(), is_active: this.active(), page: this.page() })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (r) => {
          this.rows.set(r.data);
          this.meta.set(r.meta ?? null);
        },
        error: (e) => this.error.set(apiErrorMessage(e)),
      });
  }

  private loadUsage(): void {
    if (!this.auth.hasPermission('billing.view')) return;
    this.billing.current().subscribe({
      next: (s) => s && this.usage.set({ used: s.usage.users, max: s.max_users, plan: s.plan.name }),
      error: () => {},
    });
  }

  protected onSearch(v: string): void {
    this.search.set(v);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.goTo(1), 300);
  }

  protected setRole(v: string): void {
    this.roleId.set(v ? Number(v) : '');
    this.goTo(1);
  }

  protected setActive(v: 'true' | 'false' | ''): void {
    this.active.set(v);
    this.goTo(1);
  }

  protected goTo(p: number): void {
    this.page.set(p);
    this.load();
  }

  protected toggleMenu(e: Event, id: number): void {
    e.stopPropagation();
    this.menuFor.update((cur) => (cur === id ? null : id));
  }

  protected openCreate(): void {
    this.editing.set(null);
    this.formOpen.set(true);
  }

  protected openEdit(u: ClinicUser): void {
    this.menuFor.set(null);
    this.editing.set(u);
    this.formOpen.set(true);
  }

  protected onSaved(u: ClinicUser): void {
    this.toasts.ok(this.editing() ? `${u.name} updated` : `${u.name} added`);
    this.formOpen.set(false);
    this.load();
    this.loadUsage();
  }

  protected setStatus(u: ClinicUser, isActive: boolean): void {
    this.menuFor.set(null);
    if (!isActive && !this.confirm()) {
      this.confirm.set({ kind: 'deactivate', user: u });
      return;
    }
    this.confirm.set(null);
    this.busyId.set(u.id);
    this.api
      .setActive(u.id, isActive)
      .pipe(finalize(() => this.busyId.set(null)))
      .subscribe({
        next: () => {
          this.toasts.ok(isActive ? `${u.name} can sign in again` : `${u.name} deactivated and signed out`);
          this.load();
          this.loadUsage();
        },
        error: (e) => this.toasts.error(e),
      });
  }

  protected askDelete(u: ClinicUser): void {
    this.menuFor.set(null);
    this.confirm.set({ kind: 'delete', user: u });
  }

  protected doDelete(u: ClinicUser): void {
    this.confirm.set(null);
    this.busyId.set(u.id);
    this.api
      .remove(u.id)
      .pipe(finalize(() => this.busyId.set(null)))
      .subscribe({
        next: () => {
          this.toasts.ok(`${u.name} deleted`);
          this.load();
          this.loadUsage();
        },
        error: (e) => this.toasts.error(e),
      });
  }

  protected sendReset(u: ClinicUser): void {
    this.menuFor.set(null);
    this.busyId.set(u.id);
    this.api
      .sendResetLink(u.id)
      .pipe(finalize(() => this.busyId.set(null)))
      .subscribe({ next: () => this.toasts.ok(`Password reset link sent to ${u.email}`), error: (e) => this.toasts.error(e) });
  }

  /** "Today, 09:02" / "05-12-2026, 18:10" / "Never" */
  protected lastLogin(iso: string | null): string {
    if (!iso) return 'Never';
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const time = iso.slice(11, 16);
    if (iso.startsWith(today)) return `Today, ${time}`;
    return `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}, ${time}`;
  }
}
