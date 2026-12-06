import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { CanDirective } from '../../../core/auth/has-permission.directive';
import { QueueService } from '../../../core/api/queue.service';
import { environment } from '../../../core/environment';
import { ApiResponse, Appointment, Consultation, IdName, LiveQueue } from '../../../core/models';
import { Icon } from '../../../shared/ui/icon';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { inr, todayDmy } from '../../../shared/util/format';

interface Kpi {
  label: string;
  value: string;
  hint?: string;
  dot: string;
}

interface HourBar {
  hour: number;
  label: string;
  count: number;
}

const REFRESH_MS = 30_000;
/** Chart always covers clinic hours; widened if data falls outside. */
const OPEN_HOUR = 9;
const CLOSE_HOUR = 20;

/**
 * Today at a glance, built from existing endpoints only:
 * /doctors + /queue per doctor (KPIs, per-doctor rows), /appointments?date= (upcoming), /consultations?date=&status=completed (revenue, chart).
 * Every source fails independently; its card shows "unavailable" instead of breaking the page.
 */
@Component({
  selector: 'app-dashboard-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, StatusBadge, CanDirective],
  templateUrl: './dashboard-page.html',
})
export class DashboardPage {
  private readonly http = inject(HttpClient);
  private readonly queueApi = inject(QueueService);
  private readonly auth = inject(AuthService);
  private readonly base = environment.apiBaseUrl;

  protected readonly loading = signal(true);
  /** null = not loaded / failed; see the *Failed flags. */
  protected readonly queues = signal<{ doctor: IdName; queue: LiveQueue | null }[]>([]);
  protected readonly queuesFailed = signal(false);
  protected readonly appointments = signal<Appointment[] | null>(null);
  protected readonly consultations = signal<Consultation[] | null>(null);
  protected readonly updatedAt = signal<string>('');

  protected readonly canQueue = this.auth.hasPermission('queue.view');
  protected readonly canAppointments = this.auth.hasPermission('appointment.view');
  protected readonly canConsultations = this.auth.hasPermission('consultation.view');

  protected readonly greeting = (() => {
    const h = new Date().getHours();
    const part = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
    const name = this.auth.user()?.name ?? '';
    const short = /^Dr\.?\s/.test(name) ? `Dr. ${name.split(/\s+/).pop()}` : name.split(/\s+/)[0];
    return short ? `${part}, ${short}` : part;
  })();
  protected readonly today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
  protected readonly clinicName = this.auth.clinic()?.name ?? '';

  protected readonly kpis = computed<Kpi[]>(() => {
    const qs = this.queues().map((q) => q.queue).filter((q): q is LiveQueue => !!q);
    const none = !qs.length;
    const sum = (k: keyof LiveQueue['summary']) => qs.reduce((n, q) => n + q.summary[k], 0);
    const cards: Kpi[] = [
      { label: 'Waiting', value: none ? '–' : String(sum('waiting') + sum('called')), hint: none ? undefined : `${sum('called')} called`, dot: '#64748B' },
      { label: 'In consultation', value: none ? '–' : String(sum('in_consultation')), dot: '#7C3AED' },
      { label: 'Completed', value: none ? '–' : String(sum('completed')), dot: '#16A34A' },
      { label: 'Avg wait', value: none ? '–' : this.avgWait(qs), hint: 'check-in → doctor', dot: '#2563EB' },
    ];
    if (this.canConsultations) {
      const c = this.consultations();
      cards.push({ label: 'Revenue today', value: c ? inr(c.reduce((n, x) => n + (x.fee ?? 0), 0)) : '–', hint: c ? `${c.length} completed visits` : 'unavailable', dot: '#0F766E' });
    }
    return cards;
  });

  protected readonly upcoming = computed(() => {
    const list = this.appointments();
    if (!list) return null;
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    return list
      .filter((a) => a.status === 'booked' || a.status === 'checked_in')
      .sort((a, b) => (a.start_time ?? '99').localeCompare(b.start_time ?? '99'))
      .map((a) => ({ ...a, late: a.status === 'booked' && !!a.start_time && a.start_time < hhmm }))
      .slice(0, 8);
  });
  protected readonly bookedCount = computed(() => this.appointments()?.filter((a) => a.status === 'booked').length ?? 0);

  protected readonly bars = computed<HourBar[] | null>(() => {
    const list = this.consultations();
    if (!list) return null;
    const counts = new Map<number, number>();
    for (const c of list) {
      const ts = c.completed_at ?? c.created_at;
      const h = Number(ts.slice(11, 13));
      if (!Number.isNaN(h)) counts.set(h, (counts.get(h) ?? 0) + 1);
    }
    const hours = [...counts.keys()];
    const from = Math.min(OPEN_HOUR, ...hours);
    const to = Math.max(CLOSE_HOUR, ...hours);
    const out: HourBar[] = [];
    for (let h = from; h <= to; h++) out.push({ hour: h, label: h === 12 ? '12p' : h > 12 ? `${h - 12}p` : `${h}a`, count: counts.get(h) ?? 0 });
    return out;
  });
  protected readonly maxBar = computed(() => Math.max(1, ...(this.bars() ?? []).map((b) => b.count)));
  protected readonly peak = computed(() => {
    const b = this.bars();
    if (!b?.length) return null;
    const top = b.reduce((m, x) => (x.count > m.count ? x : m), b[0]);
    return top.count ? top : null;
  });

  /** Chart geometry (viewBox units). */
  protected readonly chart = { w: 560, h: 160, pad: 22, gap: 6 };
  protected barX(i: number): number {
    const n = this.bars()?.length ?? 1;
    return (i * this.chart.w) / n + this.chart.gap / 2;
  }
  protected barW(): number {
    const n = this.bars()?.length ?? 1;
    return this.chart.w / n - this.chart.gap;
  }
  protected barH(count: number): number {
    return count ? Math.max(3, (count / this.maxBar()) * (this.chart.h - this.chart.pad * 2)) : 0;
  }

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.load();
      const t = setInterval(() => this.load(true), REFRESH_MS);
      destroyRef.onDestroy(() => clearInterval(t));
    });
  }

  load(silent = false): void {
    if (!silent) this.loading.set(true);
    const date = todayDmy();
    forkJoin({
      queues: this.loadQueues(date),
      appointments: this.canAppointments ? this.list<Appointment>('/appointments', { date, per_page: 100 }) : of(null),
      consultations: this.canConsultations ? this.list<Consultation>('/consultations', { date, status: 'completed', per_page: 100 }) : of(null),
    }).subscribe(({ queues, appointments, consultations }) => {
      this.queues.set(queues ?? []);
      this.queuesFailed.set(this.canQueue && queues === null);
      this.appointments.set(appointments);
      this.consultations.set(consultations);
      this.updatedAt.set(new Date().toTimeString().slice(0, 5));
      this.loading.set(false);
    });
  }

  /** Active doctors → one live queue each. A doctor whose queue fails still gets a row. */
  private loadQueues(date: string): Observable<{ doctor: IdName; queue: LiveQueue | null }[] | null> {
    if (!this.canQueue) return of([]);
    const myDoctor = this.auth.user()?.doctor_id;
    return this.queueApi.doctors().pipe(
      catchError(() => of(myDoctor ? [{ id: myDoctor, name: this.auth.user()?.name ?? 'Me' }] : null)),
      switchMap((docs) => {
        if (docs === null) return of(null);
        if (!docs.length) return of([]);
        return forkJoin(docs.map((d) => this.queueApi.live(d.id, date).pipe(map((q) => ({ doctor: d, queue: q })), catchError(() => of({ doctor: d, queue: null })))));
      }),
      catchError(() => of(null)),
    );
  }

  private list<T>(path: string, params: Record<string, string | number>): Observable<T[] | null> {
    return this.http.get<ApiResponse<T[]>>(`${this.base}${path}`, { params }).pipe(
      map((r) => (Array.isArray(r.data) ? r.data : null)),
      catchError(() => of(null)),
    );
  }

  /** Mean minutes from check-in to start for tokens seen today; falls back to current waiting time. */
  private avgWait(qs: LiveQueue[]): string {
    const tokens = qs.flatMap((q) => q.tokens);
    const started = tokens.filter((t) => t.started_at && t.checked_in_at).map((t) => (Date.parse(t.started_at!) - Date.parse(t.checked_in_at)) / 60_000);
    const waiting = tokens.filter((t) => t.status === 'waiting' || t.status === 'called').map((t) => t.wait_minutes);
    const pool = started.length ? started : waiting;
    if (!pool.length) return '0 min';
    const m = Math.round(pool.reduce((a, b) => a + b, 0) / pool.length);
    return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} m` : `${m} min`;
  }
}
