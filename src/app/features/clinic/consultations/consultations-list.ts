import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { Subject, debounceTime, finalize } from 'rxjs';
import { ConsultationFilters, ConsultationsService } from '../../../core/api/consultations.service';
import { QueueService } from '../../../core/api/queue.service';
import { AuthService } from '../../../core/auth/auth.service';
import { Consultation, ConsultationStatus, IdName, PageMeta } from '../../../core/models';
import { Icon } from '../../../shared/ui/icon';
import { PageHeader } from '../../../shared/ui/page-header';
import { Pagination } from '../../../shared/ui/pagination';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { ToastService } from '../../../shared/ui/toast';
import { addDaysDmy, dmyToInput, inputToDmy, inr, prettyDate, todayDmy } from '../../../shared/util/format';

type DateMode = 'day' | 'range';

@Component({
  selector: 'app-consultations-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, PageHeader, Pagination, StatusBadge, RouterLink],
  templateUrl: './consultations-list.html',
})
export class ConsultationsList {
  private readonly api = inject(ConsultationsService);
  private readonly queueApi = inject(QueueService);
  private readonly auth = inject(AuthService);
  private readonly toasts = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly inr = inr;
  protected readonly prettyDate = prettyDate;
  protected readonly dmyToInput = dmyToInput;

  protected readonly doctors = signal<IdName[]>([]);
  protected readonly doctorId = signal<number | null>(this.auth.user()?.doctor_id ?? null);
  protected readonly status = signal<ConsultationStatus | ''>('');
  protected readonly dateMode = signal<DateMode>('day');
  protected readonly date = signal<string>(todayDmy());
  protected readonly from = signal<string>(addDaysDmy(todayDmy(), -7));
  protected readonly to = signal<string>(todayDmy());
  protected readonly search = signal('');
  protected readonly page = signal(1);

  protected readonly rows = signal<Consultation[]>([]);
  protected readonly meta = signal<PageMeta | undefined>(undefined);
  protected readonly loading = signal(true);

  /** "Follow-ups due" view (next 7 days by default). */
  protected readonly showFollowUps = signal(false);
  protected readonly fuFrom = signal(todayDmy());
  protected readonly fuTo = signal(addDaysDmy(todayDmy(), 7));
  protected readonly followUps = signal<Consultation[]>([]);
  protected readonly fuMeta = signal<PageMeta | undefined>(undefined);
  protected readonly fuPage = signal(1);
  protected readonly fuLoading = signal(false);

  protected readonly statuses: (ConsultationStatus | '')[] = ['', 'draft', 'completed', 'cancelled'];

  private readonly search$ = new Subject<void>();

  constructor() {
    this.search$.pipe(debounceTime(300), takeUntilDestroyed(inject(DestroyRef))).subscribe(() => this.reload());
    afterNextRender(() => {
      this.queueApi.doctors().subscribe({ next: (d) => this.doctors.set(d), error: () => this.doctors.set([]) });
      this.load();
    });
  }

  protected set<K extends 'doctorId' | 'status' | 'dateMode'>(key: K, v: string): void {
    if (key === 'doctorId') this.doctorId.set(v ? Number(v) : null);
    if (key === 'status') this.status.set(v as ConsultationStatus | '');
    if (key === 'dateMode') this.dateMode.set(v as DateMode);
    this.reload();
    if (key === 'doctorId' && this.showFollowUps()) this.loadFollowUps();
  }

  protected setDate(which: 'date' | 'from' | 'to' | 'fuFrom' | 'fuTo', input: string): void {
    const v = inputToDmy(input) ?? '';
    this[which].set(v);
    if (which.startsWith('fu')) {
      this.fuPage.set(1);
      this.loadFollowUps();
    } else this.reload();
  }

  protected onSearch(v: string): void {
    this.search.set(v);
    this.search$.next();
  }

  protected toggleFollowUps(): void {
    this.showFollowUps.update((v) => !v);
    if (this.showFollowUps()) this.loadFollowUps();
  }

  protected goTo(p: number): void {
    this.page.set(p);
    this.load();
  }

  protected goToFu(p: number): void {
    this.fuPage.set(p);
    this.loadFollowUps();
  }

  protected open(c: Consultation): void {
    this.router.navigate(['/consultations', c.id]);
  }

  private reload(): void {
    this.page.set(1);
    this.load();
  }

  private load(): void {
    const f: ConsultationFilters = { doctor_id: this.doctorId(), status: this.status(), search: this.search(), page: this.page() };
    if (this.dateMode() === 'day') f.date = this.date() || null;
    else Object.assign(f, { from: this.from() || null, to: this.to() || null });
    this.loading.set(true);
    this.api
      .list(f)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (r) => {
          this.rows.set(r.data);
          this.meta.set(r.meta);
        },
        error: (e) => this.toasts.error(e),
      });
  }

  private loadFollowUps(): void {
    this.fuLoading.set(true);
    this.api
      .followUps({ from: this.fuFrom() || null, to: this.fuTo() || null, doctor_id: this.doctorId(), page: this.fuPage() })
      .pipe(finalize(() => this.fuLoading.set(false)))
      .subscribe({
        next: (r) => {
          this.followUps.set(r.data);
          this.fuMeta.set(r.meta);
        },
        error: (e) => this.toasts.error(e),
      });
  }
}
