import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { apiErrorMessage } from '../../../core/api/api-error';
import { Paged, PatientsService, VisitVitals } from '../../../core/api/patients.service';
import { AuthService } from '../../../core/auth/auth.service';
import { CanDirective } from '../../../core/auth/has-permission.directive';
import { Appointment, Consultation, PatientDetail } from '../../../core/models';
import { Icon } from '../../../shared/ui/icon';
import { Modal } from '../../../shared/ui/modal';
import { Pagination } from '../../../shared/ui/pagination';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { ToastService } from '../../../shared/ui/toast';
import { humanize, initials, prettyDate, prettyPhone, timeOf } from '../../../shared/util/format';

type Tab = 'overview' | 'visits' | 'appointments' | 'vitals';

interface Spark {
  label: string;
  unit: string;
  latest: string;
  lines: { points: string; color: string }[];
  dots: { x: number; y: number; color: string }[];
}

const SPARK_W = 240;
const SPARK_H = 56;

/** Map series onto a SPARK_W×SPARK_H box sharing one y-scale. */
function sparkLines(series: { values: (number | null)[]; color: string }[]): Pick<Spark, 'lines' | 'dots'> {
  const all = series.flatMap((s) => s.values).filter((v): v is number => v != null);
  if (!all.length) return { lines: [], dots: [] };
  const min = Math.min(...all);
  const max = Math.max(...all);
  const span = max - min || 1;
  const n = Math.max(...series.map((s) => s.values.length));
  const x = (i: number) => (n === 1 ? SPARK_W / 2 : 4 + (i * (SPARK_W - 8)) / (n - 1));
  const y = (v: number) => 6 + (SPARK_H - 12) * (1 - (v - min) / span);
  const lines: Spark['lines'] = [];
  const dots: Spark['dots'] = [];
  for (const s of series) {
    const pts = s.values.map((v, i) => (v == null ? null : { x: x(i), y: y(v) })).filter((p): p is { x: number; y: number } => !!p);
    lines.push({ points: pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '), color: s.color });
    if (pts.length) dots.push({ ...pts[pts.length - 1], color: s.color });
  }
  return { lines, dots };
}

@Component({
  selector: 'app-patient-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, Modal, Pagination, StatusBadge, CanDirective],
  templateUrl: './patient-detail.html',
})
export class PatientDetailPage {
  private readonly api = inject(PatientsService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);

  readonly id = input<string>();

  protected readonly patient = signal<PatientDetail | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly notFound = signal(false);
  protected readonly tab = signal<Tab>('overview');

  protected readonly visits = signal<Paged<Consultation> | null>(null);
  protected readonly visitsLoading = signal(false);
  protected readonly appts = signal<Paged<Appointment> | null>(null);
  protected readonly apptsLoading = signal(false);
  protected readonly vitals = signal<VisitVitals[] | null>(null);
  protected readonly vitalsLoading = signal(false);

  protected readonly confirmDelete = signal(false);
  protected readonly deleting = signal(false);

  protected readonly initials = initials;
  protected readonly phone = prettyPhone;
  protected readonly humanize = humanize;
  protected readonly prettyDate = prettyDate;
  protected readonly timeOf = timeOf;
  protected readonly sparkW = SPARK_W;
  protected readonly sparkH = SPARK_H;

  private readonly canVisits = computed(() => this.auth.hasPermission('consultation.view'));
  private readonly canAppts = computed(() => this.auth.hasPermission('appointment.view'));

  /** Only what this user may read: an empty tab would look like "no visits". */
  protected readonly tabs = computed(() =>
    [
      { key: 'overview' as Tab, label: 'Overview', show: true },
      { key: 'visits' as Tab, label: 'Visits', count: this.visits()?.meta?.total, show: this.canVisits() },
      { key: 'appointments' as Tab, label: 'Appointments', count: this.appts()?.meta?.total, show: this.canAppts() },
      { key: 'vitals' as Tab, label: 'Vitals', count: this.vitals()?.length, show: this.canVisits() },
    ].filter((t) => t.show),
  );

  protected readonly info = computed(() => {
    const p = this.patient();
    if (!p) return [];
    const address = [p.address, [p.city, p.pin_code].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    return [
      { k: 'Phone', v: prettyPhone(p.phone_number) },
      { k: 'Email', v: p.email ?? '—' },
      { k: 'Date of birth', v: p.date_of_birth ?? 'Not known (age given)' },
      { k: 'Address', v: address || '—' },
      { k: 'Last visit', v: p.last_visit_date ?? '—' },
      { k: 'Registered', v: `${p.created_at.slice(0, 10).split('-').reverse().join('-')}${p.created_by ? ` by ${p.created_by.name}` : ''}` },
    ];
  });

  /** Newest first for the table. */
  protected readonly vitalsRows = computed(() => [...(this.vitals() ?? [])].reverse());

  protected readonly sparks = computed<Spark[]>(() => {
    const v = this.vitals() ?? [];
    if (v.length < 2) return [];
    const last = v[v.length - 1];
    return [
      {
        label: 'Weight', unit: 'kg', latest: last.weight_kg != null ? `${last.weight_kg} kg` : '—',
        ...sparkLines([{ values: v.map((r) => r.weight_kg), color: '#0F766E' }]),
      },
      {
        label: 'Blood pressure', unit: 'mmHg', latest: last.bp_systolic != null ? `${last.bp_systolic}/${last.bp_diastolic}` : '—',
        ...sparkLines([
          { values: v.map((r) => r.bp_systolic), color: '#B42318' },
          { values: v.map((r) => r.bp_diastolic), color: '#2563EB' },
        ]),
      },
    ];
  });

  constructor() {
    // Reload whenever the route id changes (component is reused across /patients/:id links).
    effect(() => {
      const id = this.id();
      if (id) untracked(() => this.load(id));
    });
  }

  load(id: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.notFound.set(false);
    this.patient.set(null);
    this.visits.set(null);
    this.appts.set(null);
    this.vitals.set(null);
    this.tab.set('overview');
    this.api
      .get(id)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (p) => {
          this.patient.set(p);
          if (this.canVisits()) {
            this.loadVisits(1);
            this.loadVitals();
          }
          if (this.canAppts()) this.loadAppts(1);
        },
        error: (e) => {
          if (e instanceof HttpErrorResponse && e.status === 404) this.notFound.set(true);
          else this.error.set(apiErrorMessage(e));
        },
      });
  }

  loadVisits(page: number): void {
    const id = this.id();
    if (!id) return;
    this.visitsLoading.set(true);
    this.api
      .consultations(id, page, 10)
      .pipe(finalize(() => this.visitsLoading.set(false)))
      .subscribe({ next: (r) => this.visits.set(r), error: (e) => (this.toasts.error(e), this.visits.set({ data: [], meta: null })) });
  }

  loadAppts(page: number): void {
    const id = this.id();
    if (!id) return;
    this.apptsLoading.set(true);
    this.api
      .appointments(id, page, 10)
      .pipe(finalize(() => this.apptsLoading.set(false)))
      .subscribe({ next: (r) => this.appts.set(r), error: (e) => (this.toasts.error(e), this.appts.set({ data: [], meta: null })) });
  }

  loadVitals(): void {
    const id = this.id();
    if (!id) return;
    this.vitalsLoading.set(true);
    this.api
      .vitals(id)
      .pipe(finalize(() => this.vitalsLoading.set(false)))
      .subscribe({ next: (r) => this.vitals.set(r), error: (e) => (this.toasts.error(e), this.vitals.set([])) });
  }

  remove(): void {
    const p = this.patient();
    if (!p) return;
    this.deleting.set(true);
    this.api
      .delete(p.id)
      .pipe(finalize(() => this.deleting.set(false)))
      .subscribe({
        next: () => {
          this.confirmDelete.set(false);
          this.toasts.ok(`${p.full_name} deleted`);
          this.router.navigate(['/patients']);
        },
        error: (e) => {
          this.confirmDelete.set(false);
          this.toasts.error(e);
        },
      });
  }

  protected tokenTone(status: string): string {
    if (status === 'in_consultation') return 'bg-[#EDE9FE] text-[#5B21B6]';
    if (status === 'called') return 'bg-[#DBEAFE] text-[#1D4ED8]';
    return 'bg-[#F1F5F9] text-[#334155]';
  }

  protected tokenText(status: string): string {
    if (status === 'in_consultation') return 'In consultation with';
    if (status === 'called') return 'Called in by';
    return 'Waiting for';
  }
}
