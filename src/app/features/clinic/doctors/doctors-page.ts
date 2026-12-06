import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, debounceTime, finalize } from 'rxjs';
import { apiErrorMessage } from '../../../core/api/api-error';
import { ClinicLeave, DoctorsService } from '../../../core/api/doctors.service';
import { CanDirective } from '../../../core/auth/has-permission.directive';
import { Doctor, PageMeta } from '../../../core/models';
import { Icon } from '../../../shared/ui/icon';
import { PageHeader } from '../../../shared/ui/page-header';
import { Pagination } from '../../../shared/ui/pagination';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { ToastService } from '../../../shared/ui/toast';
import { addDaysDmy, fromDmy, initials, inr, prettyPhone, todayDmy } from '../../../shared/util/format';
import { DoctorForm } from './doctor-form';

@Component({
  selector: 'app-doctors-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Icon, PageHeader, Pagination, StatusBadge, CanDirective, DoctorForm],
  templateUrl: './doctors-page.html',
})
export class DoctorsPage {
  private readonly api = inject(DoctorsService);
  private readonly toast = inject(ToastService);

  protected readonly search = signal('');
  protected readonly active = signal<'' | 'true' | 'false'>('');
  protected readonly specialization = signal('');
  protected readonly page = signal(1);

  protected readonly rows = signal<Doctor[]>([]);
  protected readonly meta = signal<PageMeta | null>(null);
  /** Unfiltered list: specialization options + header counts. */
  protected readonly all = signal<Doctor[]>([]);
  protected readonly leaves = signal<ClinicLeave[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly busyId = signal<number | null>(null);

  protected readonly formOpen = signal(false);
  protected readonly editing = signal<Doctor | null>(null);

  protected readonly specializations = computed(() => [...new Set(this.all().map((d) => d.specialization))].sort());
  protected readonly subtitle = computed(() => {
    const list = this.all();
    if (!list.length) return 'Profiles, fees, weekly schedules and leaves';
    const on = list.filter((d) => d.is_active).length;
    return `${on} active of ${list.length} doctor${list.length === 1 ? '' : 's'}`;
  });
  protected readonly filtered = computed(() => !!(this.search() || this.active() || this.specialization()));

  protected readonly statusOptions: { v: '' | 'true' | 'false'; l: string }[] = [
    { v: '', l: 'All' },
    { v: 'true', l: 'Active' },
    { v: 'false', l: 'Inactive' },
  ];
  protected readonly initials = initials;
  protected readonly inr = inr;
  protected readonly prettyPhone = prettyPhone;

  private readonly searchInput = new Subject<string>();

  constructor() {
    this.searchInput.pipe(debounceTime(300), takeUntilDestroyed()).subscribe((v) => {
      this.search.set(v.trim());
      this.page.set(1);
      this.load();
    });
    afterNextRender(() => {
      this.load();
      this.loadAll();
      const today = todayDmy();
      this.api.clinicLeaves(today, addDaysDmy(today, 6)).subscribe({ next: (l) => this.leaves.set(l), error: () => this.leaves.set([]) });
    });
  }

  onSearch(v: string): void {
    this.searchInput.next(v);
  }

  setActive(v: '' | 'true' | 'false'): void {
    this.active.set(v);
    this.page.set(1);
    this.load();
  }

  setSpecialization(v: string): void {
    this.specialization.set(v);
    this.page.set(1);
    this.load();
  }

  clearFilters(): void {
    this.search.set('');
    this.active.set('');
    this.specialization.set('');
    this.page.set(1);
    this.load();
  }

  goTo(p: number): void {
    this.page.set(p);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .list({ search: this.search(), is_active: this.active(), specialization: this.specialization(), page: this.page(), per_page: 24 })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (r) => {
          this.rows.set(r.data);
          this.meta.set(r.meta ?? null);
        },
        error: (e) => this.error.set(apiErrorMessage(e)),
      });
  }

  private loadAll(): void {
    this.api.list({ per_page: 100 }).subscribe({ next: (r) => this.all.set(r.data), error: () => {} });
  }

  openCreate(): void {
    this.editing.set(null);
    this.formOpen.set(true);
  }

  openEdit(d: Doctor): void {
    this.editing.set(d);
    this.formOpen.set(true);
  }

  onSaved(): void {
    this.formOpen.set(false);
    this.load();
    this.loadAll();
  }

  toggleActive(d: Doctor, ev: Event): void {
    const el = ev.target as HTMLInputElement;
    this.busyId.set(d.id);
    this.api
      .setStatus(d.id, !d.is_active)
      .pipe(finalize(() => this.busyId.set(null)))
      .subscribe({
        next: (u) => {
          const patch = (l: Doctor[]) => l.map((x) => (x.id === u.id ? { ...x, ...u } : x));
          this.rows.update(patch);
          this.all.update(patch);
          this.toast.ok(`${u.name} ${u.is_active ? 'activated' : 'deactivated'}`);
        },
        error: (e) => {
          el.checked = d.is_active;
          this.toast.error(e);
        },
      });
  }

  protected weekday(dmy: string): string {
    return fromDmy(dmy).toLocaleDateString('en-GB', { weekday: 'short' });
  }

  protected dayNum(dmy: string): number {
    return fromDmy(dmy).getDate();
  }

  protected leaveWindow(l: ClinicLeave): string {
    return l.start_time && l.end_time ? `${l.start_time}–${l.end_time}` : 'Full day';
  }

  protected doctorName(l: ClinicLeave): string {
    return l.doctor?.name ?? this.all().find((d) => d.id === l.doctor_id)?.name ?? `Doctor #${l.doctor_id}`;
  }
}
