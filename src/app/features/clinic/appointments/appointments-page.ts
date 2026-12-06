import { ChangeDetectionStrategy, Component, afterNextRender, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AppointmentsService } from '../../../core/api/appointments.service';
import { apiErrorMessage } from '../../../core/api/api-error';
import { AuthService } from '../../../core/auth/auth.service';
import { CanDirective } from '../../../core/auth/has-permission.directive';
import { Appointment, AppointmentSource, AppointmentStatus, IdName } from '../../../core/models';
import { Icon } from '../../../shared/ui/icon';
import { Modal } from '../../../shared/ui/modal';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { ToastService } from '../../../shared/ui/toast';
import { addDaysDmy, dmyToInput, humanize, inputToDmy, prettyDate, prettyPhone, todayDmy } from '../../../shared/util/format';

type RowAction = 'check_in' | 'reschedule' | 'no_show' | 'cancel';

interface Group {
  key: string;
  label: string;
  rows: Appointment[];
}

const STATUSES: AppointmentStatus[] = ['booked', 'checked_in', 'in_consultation', 'completed', 'cancelled', 'no_show'];
const SOURCES: AppointmentSource[] = ['walk_in', 'phone', 'online'];

@Component({
  selector: 'app-appointments-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Icon, StatusBadge, Modal, CanDirective],
  templateUrl: './appointments-page.html',
})
export class AppointmentsPage {
  private readonly api = inject(AppointmentsService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);

  /** ?date=DD-MM-YYYY (component input binding). */
  readonly date = input<string | undefined>();

  protected readonly day = computed(() => (this.date() && /^\d{2}-\d{2}-\d{4}$/.test(this.date()!) ? this.date()! : todayDmy()));
  protected readonly isToday = computed(() => this.day() === todayDmy());
  protected readonly isPast = computed(() => {
    const [d, m, y] = this.day().split('-').map(Number);
    const [td, tm, ty] = todayDmy().split('-').map(Number);
    return y * 10000 + m * 100 + d < ty * 10000 + tm * 100 + td;
  });

  protected readonly doctors = signal<IdName[]>([]);
  protected readonly doctorId = signal<number | null>(null);
  protected readonly status = signal<AppointmentStatus | ''>('');
  protected readonly source = signal<AppointmentSource | ''>('');

  protected readonly rows = signal<Appointment[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly busyId = signal<number | null>(null);
  protected readonly menuFor = signal<number | null>(null);

  protected readonly cancelling = signal<Appointment | null>(null);
  protected readonly cancelReason = signal('');
  protected readonly cancelError = signal<string | null>(null);
  protected readonly cancelBusy = signal(false);

  private readonly ready = signal(false);

  protected readonly statuses = STATUSES;
  protected readonly sources = SOURCES;
  protected readonly humanize = humanize;
  protected readonly todayDmy = todayDmy;
  protected readonly phone = prettyPhone;
  protected readonly dateInput = computed(() => dmyToInput(this.day()));
  protected readonly dayLabel = computed(() => (this.isToday() ? 'Today · ' : '') + prettyDate(this.day()));

  protected readonly groups = computed<Group[]>(() => {
    const map = new Map<string, Group>();
    for (const a of this.rows()) {
      const key = a.start_time ? a.start_time.slice(0, 2) : 'zz';
      if (!map.has(key)) {
        const h = Number(key);
        map.set(key, { key, label: a.start_time ? `${key}:00 – ${String((h + 1) % 24).padStart(2, '0')}:00` : 'No fixed time (token only)', rows: [] });
      }
      map.get(key)!.rows.push(a);
    }
    return [...map.values()].sort((a, b) => a.key.localeCompare(b.key));
  });

  protected readonly counts = computed(() => {
    const c: Partial<Record<AppointmentStatus, number>> = {};
    this.rows().forEach((a) => (c[a.status] = (c[a.status] ?? 0) + 1));
    return c;
  });

  constructor() {
    afterNextRender(() => {
      this.api.activeDoctors().subscribe({
        next: (list) => this.doctors.set(list.map(({ id, name }) => ({ id, name }))),
        error: () => this.doctors.set([]),
      });
      this.ready.set(true);
    });
    effect(() => {
      if (!this.ready()) return;
      // Reload whenever the day or a filter changes.
      this.day();
      this.doctorId();
      this.status();
      this.source();
      this.load();
    });
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .list({ date: this.day(), doctor_id: this.doctorId(), status: this.status(), source: this.source(), per_page: 100 })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (p) => this.rows.set(p.rows),
        error: (e) => {
          this.rows.set([]);
          this.error.set(apiErrorMessage(e, 'Could not load appointments.'));
        },
      });
  }

  protected goTo(dmy: string | null): void {
    if (!dmy) return;
    this.router.navigate([], { queryParams: { date: dmy === todayDmy() ? null : dmy }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected shift(days: number): void {
    this.goTo(addDaysDmy(this.day(), days));
  }

  protected onDateInput(v: string): void {
    this.goTo(inputToDmy(v));
  }

  protected actionsFor(a: Appointment): RowAction[] {
    if (a.status !== 'booked') return [];
    const out: RowAction[] = [];
    if (this.isToday() && this.auth.hasPermission('queue.manage')) out.push('check_in');
    if (!this.isPast() && this.auth.hasPermission('appointment.update')) out.push('reschedule');
    // No-show only makes sense for today or earlier.
    if ((this.isToday() || this.isPast()) && this.auth.hasPermission('appointment.update')) out.push('no_show');
    if (this.auth.hasPermission('appointment.cancel')) out.push('cancel');
    return out;
  }

  protected readonly actionLabel: Record<RowAction, string> = {
    check_in: 'Check in',
    reschedule: 'Reschedule',
    no_show: 'Mark no-show',
    cancel: 'Cancel',
  };

  protected run(a: Appointment, action: RowAction): void {
    this.menuFor.set(null);
    switch (action) {
      case 'check_in':
        return this.checkIn(a);
      case 'reschedule':
        this.router.navigate(['/appointments/book'], { queryParams: { appointment_id: a.id } });
        return;
      case 'no_show':
        return this.noShow(a);
      case 'cancel':
        this.cancelReason.set('');
        this.cancelError.set(null);
        this.cancelling.set(a);
        return;
    }
  }

  protected toggleMenu(id: number): void {
    this.menuFor.update((cur) => (cur === id ? null : id));
  }

  private checkIn(a: Appointment): void {
    this.busyId.set(a.id);
    this.api
      .checkIn(a.id)
      .pipe(finalize(() => this.busyId.set(null)))
      .subscribe({
        next: (t) => {
          this.toasts.ok(`Token #${t.token_number} · ${a.patient.full_name} checked in`);
          this.load();
        },
        error: (e) => this.toasts.error(e),
      });
  }

  private noShow(a: Appointment): void {
    this.busyId.set(a.id);
    this.api
      .noShow(a.id)
      .pipe(finalize(() => this.busyId.set(null)))
      .subscribe({
        next: () => {
          this.toasts.ok(`${a.patient.full_name} marked no-show`);
          this.load();
        },
        error: (e) => this.toasts.error(e),
      });
  }

  protected confirmCancel(): void {
    const a = this.cancelling();
    const reason = this.cancelReason().trim();
    if (!a) return;
    if (!reason) {
      this.cancelError.set('Enter a reason.');
      return;
    }
    this.cancelBusy.set(true);
    this.api
      .cancel(a.id, reason)
      .pipe(finalize(() => this.cancelBusy.set(false)))
      .subscribe({
        next: () => {
          this.cancelling.set(null);
          this.toasts.ok('Appointment cancelled');
          this.load();
        },
        error: (e) => this.cancelError.set(apiErrorMessage(e)),
      });
  }

  protected timeRange(a: Appointment): string {
    return a.start_time ? `${a.start_time}${a.end_time ? '–' + a.end_time : ''}` : 'Token only';
  }
}
