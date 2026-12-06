import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, computed, inject, signal } from '@angular/core';
import { finalize } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { CanDirective } from '../../../core/auth/has-permission.directive';
import { QueueService } from '../../../core/api/queue.service';
import { IdName, LiveQueue, QueueCounter, QueueStatus, QueueToken } from '../../../core/models';
import { Icon } from '../../../shared/ui/icon';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { ToastService } from '../../../shared/ui/toast';
import { Router, RouterLink } from '@angular/router';
import { ConsultationsService } from '../../../core/api/consultations.service';
import { WalkInDialog } from '../appointments/walk-in-dialog';
import { Modal } from '../../../shared/ui/modal';

interface RowAction {
  label: string;
  to: QueueStatus;
  tone?: 'primary' | 'danger';
}

/** Primary action first, the rest go in the overflow menu (transitions per contract C5.4). */
const ACTIONS: Record<QueueStatus, RowAction[]> = {
  waiting: [{ label: 'Call', to: 'called', tone: 'primary' }, { label: 'Skip', to: 'skipped' }, { label: 'Cancel token', to: 'cancelled', tone: 'danger' }],
  called: [{ label: 'Start', to: 'in_consultation', tone: 'primary' }, { label: 'Skip', to: 'skipped' }, { label: 'Back to waiting', to: 'waiting' }],
  in_consultation: [{ label: 'Complete', to: 'completed', tone: 'primary' }],
  skipped: [{ label: 'Requeue', to: 'waiting', tone: 'primary' }],
  completed: [],
  cancelled: [],
};

const SUMMARY: { key: QueueStatus; label: string; dot: string }[] = [
  { key: 'waiting', label: 'Waiting', dot: '#64748B' },
  { key: 'called', label: 'Called', dot: '#2563EB' },
  { key: 'in_consultation', label: 'In consultation', dot: '#7C3AED' },
  { key: 'completed', label: 'Completed', dot: '#16A34A' },
  { key: 'skipped', label: 'Skipped', dot: '#D97706' },
];

const REFRESH_MS = 10_000;

@Component({
  selector: 'app-queue-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, StatusBadge, CanDirective, RouterLink, WalkInDialog, Modal],
  templateUrl: './queue-page.html',
})
export class QueuePage {
  private readonly api = inject(QueueService);
  private readonly auth = inject(AuthService);
  private readonly toasts = inject(ToastService);
  private readonly consultations = inject(ConsultationsService);
  private readonly router = inject(Router);
  protected readonly canConsult = this.auth.hasPermission('consultation.create');
  protected readonly canManage = this.auth.hasPermission('queue.manage');
  protected readonly moving = signal<QueueToken | null>(null);
  protected readonly moveTo = signal(0);
  private readonly counters = signal<QueueCounter[]>([]);
  protected readonly nextToken = computed(() => {
    const c = this.counters();
    return (c.find((x) => x.doctor?.id === this.doctorId()) ?? c.find((x) => x.doctor === null))?.next_token ?? null;
  });

  protected readonly doctors = signal<IdName[]>([]);
  protected readonly doctorId = signal<number | null>(this.auth.user()?.doctor_id ?? null);
  protected readonly queue = signal<LiveQueue | null>(null);
  protected readonly loading = signal(true);
  protected readonly busyId = signal<number | 'next' | null>(null);
  protected readonly menuFor = signal<number | null>(null);
  protected readonly filter = signal<QueueStatus | 'all'>('all');
  protected readonly walkInOpen = signal(false);

  protected readonly summaryCards = computed(() => SUMMARY.map((s) => ({ ...s, value: this.queue()?.summary[s.key] ?? 0 })));
  protected readonly tokens = computed(() => {
    const f = this.filter();
    return (this.queue()?.tokens ?? []).filter((t) => f === 'all' || t.status === f);
  });
  protected readonly upNext = computed(() => (this.queue()?.tokens ?? []).filter((t) => t.status === 'waiting').slice(0, 5));
  protected readonly lastDone = computed(() =>
    (this.queue()?.tokens ?? []).filter((t) => t.status === 'completed').sort((a, b) => b.token_number - a.token_number)[0] ?? null,
  );
  protected readonly today = new Date().toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, '-');

  protected readonly actions = ACTIONS;
  protected readonly filters: (QueueStatus | 'all')[] = ['all', 'waiting', 'called', 'in_consultation', 'skipped', 'completed', 'cancelled'];

  constructor() {
    const destroyRef = inject(DestroyRef);
    // Browser only: the shell route renders client-side; polling must never run during SSR.
    afterNextRender(() => {
      this.api.doctors().subscribe({
        next: (list) => {
          this.doctors.set(list);
          if (!list.some((d) => d.id === this.doctorId())) this.doctorId.set(list[0]?.id ?? null);
          this.load();
        },
        error: (e) => this.fail(e),
      });
      const timer = setInterval(() => this.load(true), REFRESH_MS);
      destroyRef.onDestroy(() => clearInterval(timer));
    });
  }

  selectDoctor(id: number): void {
    this.doctorId.set(id);
    this.queue.set(null);
    this.load();
  }

  load(silent = false): void {
    const id = this.doctorId();
    if (id == null) return;
    if (!silent) this.loading.set(true);
    this.api
      .live(id)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({ next: (q) => this.queue.set(q), error: (e) => this.fail(e) });
    this.api.counters().subscribe({ next: (c) => this.counters.set(c), error: () => {} });
  }

  togglePriority(t: QueueToken): void {
    this.menuFor.set(null);
    this.busyId.set(t.id);
    this.api
      .setPriority(t.id, t.priority > 0 ? 0 : 10)
      .pipe(finalize(() => this.busyId.set(null)))
      .subscribe({
        next: (u) => {
          this.notify(u.priority > 0 ? `Token #${u.token_number} moved up as priority` : `Token #${u.token_number} back to normal order`);
          this.load(true);
        },
        error: (e) => this.fail(e),
      });
  }

  openMove(t: QueueToken): void {
    this.menuFor.set(null);
    this.moveTo.set(this.doctors().find((d) => d.id !== t.doctor.id)?.id ?? 0);
    this.moving.set(t);
  }

  confirmMove(): void {
    const t = this.moving();
    const to = this.moveTo();
    if (!t || !to) return;
    this.busyId.set(t.id);
    this.api
      .moveToDoctor(t.id, to)
      .pipe(finalize(() => this.busyId.set(null)))
      .subscribe({
        next: (u) => {
          this.moving.set(null);
          this.notify(`${u.patient.full_name} moved to ${u.doctor.name} as #${u.token_number}`);
          this.load(true);
        },
        error: (e) => this.fail(e),
      });
  }

  callNext(): void {
    const id = this.doctorId();
    if (id == null) return;
    this.busyId.set('next');
    this.api
      .callNext(id)
      .pipe(finalize(() => this.busyId.set(null)))
      .subscribe({
        next: (t) => {
          this.notify(t ? `Token #${t.token_number} · ${t.patient.full_name} called` : 'Queue is empty');
          this.load(true);
        },
        error: (e) => this.fail(e),
      });
  }

  move(t: QueueToken, to: QueueStatus): void {
    this.menuFor.set(null);
    // Starting = opening the doctor's workspace (POST /consultations moves the token to in_consultation).
    if (to === 'in_consultation' && this.canConsult) return this.startConsultation(t);
    this.busyId.set(t.id);
    this.api
      .setStatus(t.id, to)
      .pipe(finalize(() => this.busyId.set(null)))
      .subscribe({
        next: (u) => {
          this.notify(`Token #${u.token_number} → ${u.status.replace(/_/g, ' ')}`);
          this.load(true);
        },
        error: (e) => this.fail(e),
      });
  }

  startConsultation(t: QueueToken): void {
    this.busyId.set(t.id);
    this.consultations
      .start(t.id)
      .pipe(finalize(() => this.busyId.set(null)))
      .subscribe({ next: (c) => this.router.navigate(['/consultations', c.id]), error: (e) => this.fail(e) });
  }

  openConsultation(t: QueueToken): void {
    if (t.consultation_id) this.router.navigate(['/consultations', t.consultation_id]);
    else this.startConsultation(t);
  }

  onWalkIn(t: QueueToken): void {
    // The dialog already toasts the new token number.
    if (t.doctor.id !== this.doctorId()) this.selectDoctor(t.doctor.id);
    else this.load(true);
  }

  toggleMenu(id: number): void {
    this.menuFor.update((cur) => (cur === id ? null : id));
  }

  protected time(iso: string | null): string {
    return iso ? iso.slice(11, 16) : '—';
  }

  protected wait(t: QueueToken): string {
    if (t.status !== 'waiting' && t.status !== 'called') return '—';
    const m = t.wait_minutes;
    return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} m` : `${m} min`;
  }

  protected label(s: string): string {
    return s === 'all' ? 'All' : s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');
  }

  private notify(text: string): void {
    this.toasts.ok(text);
  }

  private fail(e: unknown): void {
    this.toasts.error(e);
  }
}
