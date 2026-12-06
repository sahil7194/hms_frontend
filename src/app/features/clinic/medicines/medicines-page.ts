import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subject, debounceTime, finalize } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiError, Medicine, MedicineForm, MedicineInput, PageMeta } from '../../../core/models';
import { MedicinesService } from '../../../core/api/medicines.service';
import { AuthService } from '../../../core/auth/auth.service';
import { CanDirective } from '../../../core/auth/has-permission.directive';
import { FieldError } from '../../../shared/ui/field-error';
import { Icon } from '../../../shared/ui/icon';
import { Modal } from '../../../shared/ui/modal';
import { PageHeader } from '../../../shared/ui/page-header';
import { Pagination } from '../../../shared/ui/pagination';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { ToastService } from '../../../shared/ui/toast';
import { humanize } from '../../../shared/util/format';

export const MEDICINE_FORMS: MedicineForm[] = ['tablet', 'capsule', 'syrup', 'injection', 'ointment', 'drops', 'inhaler', 'other'];

@Component({
  selector: 'app-medicines-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, Icon, Modal, PageHeader, Pagination, StatusBadge, FieldError, CanDirective],
  templateUrl: './medicines-page.html',
})
export class MedicinesPage {
  private readonly api = inject(MedicinesService);
  private readonly auth = inject(AuthService);
  private readonly toasts = inject(ToastService);
  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly forms = MEDICINE_FORMS;
  protected readonly humanize = humanize;

  protected readonly rows = signal<Medicine[]>([]);
  protected readonly meta = signal<PageMeta | undefined>(undefined);
  protected readonly loading = signal(true);
  protected readonly search = signal('');
  protected readonly form = signal<MedicineForm | ''>('');
  protected readonly active = signal<'true' | 'false' | ''>('true');
  protected readonly page = signal(1);
  protected readonly busyId = signal<number | null>(null);

  // Modal
  protected readonly editing = signal<Medicine | null>(null);
  protected readonly modalOpen = signal(false);
  protected readonly saving = signal(false);
  protected readonly serverErrors = signal<Record<string, string[]>>({});
  protected readonly f = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(150)]],
    generic_name: [''],
    form: ['tablet' as MedicineForm, Validators.required],
    strength: [''],
    default_dosage: [''],
    default_frequency: [''],
    default_duration_days: [null as number | null, [Validators.min(1), Validators.max(365)]],
    is_active: [true],
  });

  private readonly search$ = new Subject<void>();

  constructor() {
    this.search$.pipe(debounceTime(300), takeUntilDestroyed(inject(DestroyRef))).subscribe(() => {
      this.page.set(1);
      this.load();
    });
    afterNextRender(() => this.load());
  }

  protected canEdit(): boolean {
    return this.auth.hasPermission('medicine.update');
  }

  onSearch(v: string): void {
    this.search.set(v);
    this.search$.next();
  }

  setFilter(kind: 'form' | 'active', v: string): void {
    if (kind === 'form') this.form.set(v as MedicineForm | '');
    else this.active.set(v as 'true' | 'false' | '');
    this.page.set(1);
    this.load();
  }

  goTo(p: number): void {
    this.page.set(p);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    const a = this.active();
    this.api
      .list({ search: this.search(), form: this.form(), is_active: a === '' ? null : a === 'true', page: this.page(), per_page: 20 })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (r) => {
          this.rows.set(r.data);
          this.meta.set(r.meta);
        },
        error: (e) => this.toasts.error(e),
      });
  }

  openNew(): void {
    this.editing.set(null);
    this.f.reset({ name: '', generic_name: '', form: 'tablet', strength: '', default_dosage: '', default_frequency: '', default_duration_days: null, is_active: true });
    this.serverErrors.set({});
    this.modalOpen.set(true);
  }

  openEdit(m: Medicine): void {
    if (!this.canEdit()) return;
    this.editing.set(m);
    this.f.reset({
      name: m.name, generic_name: m.generic_name ?? '', form: m.form, strength: m.strength ?? '', default_dosage: m.default_dosage ?? '',
      default_frequency: m.default_frequency ?? '', default_duration_days: m.default_duration_days, is_active: m.is_active,
    });
    this.serverErrors.set({});
    this.modalOpen.set(true);
  }

  save(): void {
    if (this.f.invalid) {
      this.f.markAllAsTouched();
      return;
    }
    const v = this.f.getRawValue();
    const body: MedicineInput = {
      name: v.name.trim(),
      generic_name: v.generic_name.trim() || null,
      form: v.form,
      strength: v.strength.trim() || null,
      default_dosage: v.default_dosage.trim() || null,
      default_frequency: v.default_frequency.trim() || null,
      default_duration_days: v.default_duration_days === null || (v.default_duration_days as unknown) === '' ? null : Number(v.default_duration_days),
      is_active: v.is_active,
    };
    const cur = this.editing();
    this.saving.set(true);
    this.serverErrors.set({});
    (cur ? this.api.update(cur.id, body) : this.api.create(body)).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (m) => {
        this.toasts.ok(cur ? `${m.name} updated` : `${m.name} added`);
        this.modalOpen.set(false);
        this.load();
      },
      error: (e) => {
        if (e instanceof HttpErrorResponse && (e.status === 409 || e.status === 422)) {
          const errs = (e.error as ApiError | null)?.errors ?? {};
          this.serverErrors.set(e.status === 409 && !errs['name'] ? { name: ['A medicine with this name already exists.'] } : errs);
          if (Object.keys(errs).length || e.status === 409) return;
        }
        this.toasts.error(e);
      },
    });
  }

  toggleActive(m: Medicine): void {
    this.busyId.set(m.id);
    const req = m.is_active
      ? this.api.deactivate(m.id)
      : this.api.update(m.id, {
          name: m.name, generic_name: m.generic_name, form: m.form, strength: m.strength, default_dosage: m.default_dosage,
          default_frequency: m.default_frequency, default_duration_days: m.default_duration_days, is_active: true,
        });
    req.pipe(finalize(() => this.busyId.set(null))).subscribe({
      next: (u) => {
        this.toasts.ok(`${u.name} ${u.is_active ? 'reactivated' : 'deactivated'}`);
        this.load();
      },
      error: (e) => this.toasts.error(e),
    });
  }

  clearServer(field: string): void {
    if (this.serverErrors()[field]) this.serverErrors.update(({ [field]: _x, ...rest }) => rest);
  }
}
