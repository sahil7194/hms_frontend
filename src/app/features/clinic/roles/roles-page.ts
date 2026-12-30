import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize, forkJoin } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { CanDirective } from '../../../core/auth/has-permission.directive';
import { RolesService } from '../../../core/api/roles.service';
import { apiErrorMessage } from '../../../core/api/api-error';
import { ApiError } from '../../../core/models';
import { FieldError } from '../../../shared/ui/field-error';
import { Icon } from '../../../shared/ui/icon';
import { Modal } from '../../../shared/ui/modal';
import { ToastService } from '../../../shared/ui/toast';
import { PermissionGroup, Role } from '../users/user.models';

const MODULE_LABELS: Record<string, string> = {
  user: 'Users', role: 'Roles', settings: 'Settings', billing: 'Billing', doctor: 'Doctors', patient: 'Patients',
  appointment: 'Appointments', queue: 'Queue', consultation: 'Consultations', vitals: 'Vitals', medicine: 'Medicines',
  // platform scope (platform.<module>.<action>)
  clinic: 'Clinics', plan: 'Subscription plans', coupon: 'Coupons', lead: 'Website leads', campaign: 'Campaigns', subscription: 'Subscriptions', invoice: 'Invoices & payments',
};
const CODE = /^[a-z][a-z0-9_]{1,49}$/;
const slugify = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 50);

@Component({
  selector: 'app-roles-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, ReactiveFormsModule, Icon, Modal, FieldError, CanDirective],
  templateUrl: './roles-page.html',
})
export class RolesPage {
  private readonly api = inject(RolesService);
  private readonly auth = inject(AuthService);
  private readonly toasts = inject(ToastService);
  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly roles = signal<Role[]>([]);
  protected readonly groups = signal<PermissionGroup[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly selectedId = signal<number | null>(null);
  /** Mobile: list → detail flow. */
  protected readonly showDetail = signal(false);

  // Detail draft
  protected readonly draftName = signal('');
  protected readonly draftCode = signal('');
  protected readonly draftDesc = signal('');
  protected readonly draftPerms = signal<number[]>([]);
  protected readonly saving = signal(false);
  protected readonly detailErrors = signal<Record<string, string[]>>({});

  // New role / delete
  protected readonly newOpen = signal(false);
  protected readonly creating = signal(false);
  protected readonly newErrors = signal<Record<string, string[]>>({});
  private codeEdited = false;
  protected readonly newForm = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(100)]],
    code: ['', [Validators.required, Validators.pattern(CODE)]],
    description: [''],
    copy_from: [''],
  });
  protected readonly confirmDelete = signal(false);
  protected readonly deleting = signal(false);

  /** Same page serves /roles (clinic) and /platform/roles (SSS); permission codes differ by scope. */
  protected readonly platform = this.auth.isPlatformUser();
  protected readonly perm = (code: string) => (this.platform ? `platform.${code}` : code);
  protected readonly canEdit = this.auth.hasPermission(this.perm('role.update'));
  protected readonly canDelete = this.auth.hasPermission(this.perm('role.delete'));
  protected readonly labels = MODULE_LABELS;

  protected readonly selected = computed(() => this.roles().find((r) => r.id === this.selectedId()) ?? null);
  protected readonly totalPerms = computed(() => this.groups().reduce((n, g) => n + g.permissions.length, 0));
  protected readonly dirty = computed(() => {
    const r = this.selected();
    if (!r) return false;
    const a = [...this.draftPerms()].sort((x, y) => x - y).join();
    const b = r.permissions.map((p) => p.id).sort((x, y) => x - y).join();
    return a !== b || this.draftName() !== r.name || this.draftCode() !== r.code || this.draftDesc() !== (r.description ?? '');
  });

  constructor() {
    afterNextRender(() => this.load());
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({ roles: this.api.list(), groups: this.api.permissions() })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ roles, groups }) => {
          this.roles.set(roles);
          this.groups.set(groups);
          const keep = roles.find((r) => r.id === this.selectedId()) ?? roles[0];
          if (keep) this.select(keep, false);
        },
        error: (e) => this.error.set(apiErrorMessage(e)),
      });
  }

  protected select(r: Role, openDetail = true): void {
    this.selectedId.set(r.id);
    this.draftName.set(r.name);
    this.draftCode.set(r.code);
    this.draftDesc.set(r.description ?? '');
    this.draftPerms.set(r.permissions.map((p) => p.id));
    this.detailErrors.set({});
    if (openDetail) this.showDetail.set(true);
  }

  protected discard(): void {
    const r = this.selected();
    if (r) this.select(r, false);
  }

  // ── matrix ──
  protected has(id: number): boolean {
    return this.draftPerms().includes(id);
  }

  protected toggle(id: number, on: boolean): void {
    this.draftPerms.update((l) => (on ? [...new Set([...l, id])] : l.filter((x) => x !== id)));
  }

  protected groupCount(g: PermissionGroup): number {
    const set = this.draftPerms();
    return g.permissions.filter((p) => set.includes(p.id)).length;
  }

  protected toggleGroup(g: PermissionGroup, on: boolean): void {
    const ids = g.permissions.map((p) => p.id);
    this.draftPerms.update((l) => (on ? [...new Set([...l, ...ids])] : l.filter((x) => !ids.includes(x))));
  }

  protected roleSummary(r: Role): string {
    const n = r.permissions.length;
    return n === this.totalPerms() && n > 0 ? 'All permissions' : `${n} permission${n === 1 ? '' : 's'}`;
  }

  protected save(): void {
    const r = this.selected();
    if (!r || this.saving()) return;
    const errs: Record<string, string[]> = {};
    if (!r.is_system) {
      if (!this.draftName().trim()) errs['name'] = ['name is required'];
      if (!CODE.test(this.draftCode())) errs['code'] = ['use lower_snake_case, starting with a letter'];
    }
    this.detailErrors.set(errs);
    if (Object.keys(errs).length) return;
    this.saving.set(true);
    this.api
      .update(r.id, { name: this.draftName().trim(), code: this.draftCode(), description: this.draftDesc().trim() || null, permission_ids: this.draftPerms() })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (u) => {
          this.roles.update((l) => l.map((x) => (x.id === u.id ? u : x)));
          this.select(u, false);
          this.toasts.ok(`${u.name} saved · applies at each user's next sign-in refresh`);
        },
        error: (e: unknown) => {
          const body = e instanceof HttpErrorResponse ? (e.error as Partial<ApiError> | null) : null;
          this.detailErrors.set(body?.errors ?? {});
          this.toasts.error(e);
        },
      });
  }

  // ── new role ──
  protected openNew(): void {
    this.codeEdited = false;
    this.newErrors.set({});
    this.newForm.reset({ name: '', code: '', description: '', copy_from: '' });
    this.newOpen.set(true);
  }

  protected onNewName(): void {
    if (!this.codeEdited) this.newForm.controls.code.setValue(slugify(this.newForm.controls.name.value));
  }

  protected onNewCode(): void {
    this.codeEdited = true;
  }

  protected create(): void {
    this.newForm.markAllAsTouched();
    if (this.newForm.invalid) return;
    const v = this.newForm.getRawValue();
    const source = this.roles().find((r) => r.id === Number(v.copy_from));
    this.creating.set(true);
    this.newErrors.set({});
    this.api
      .create({ name: v.name.trim(), code: v.code, description: v.description.trim() || null, permission_ids: source?.permissions.map((p) => p.id) ?? [] })
      .pipe(finalize(() => this.creating.set(false)))
      .subscribe({
        next: (r) => {
          this.roles.update((l) => [...l, r]);
          this.select(r);
          this.newOpen.set(false);
          this.toasts.ok(`${r.name} created${source ? ` with ${source.name}'s permissions` : ''}. Pick its permissions and save`);
        },
        error: (e: unknown) => {
          const body = e instanceof HttpErrorResponse ? (e.error as Partial<ApiError> | null) : null;
          if (body?.errors && Object.keys(body.errors).length) this.newErrors.set(body.errors);
          else this.toasts.error(e);
        },
      });
  }

  // ── delete ──
  protected doDelete(): void {
    const r = this.selected();
    if (!r) return;
    this.deleting.set(true);
    this.api
      .remove(r.id)
      .pipe(finalize(() => this.deleting.set(false)))
      .subscribe({
        next: () => {
          this.confirmDelete.set(false);
          const rest = this.roles().filter((x) => x.id !== r.id);
          this.roles.set(rest);
          if (rest[0]) this.select(rest[0], false);
          this.showDetail.set(false);
          this.toasts.ok(`${r.name} deleted`);
        },
        error: (e) => {
          this.confirmDelete.set(false);
          this.toasts.error(e);
        },
      });
  }
}
