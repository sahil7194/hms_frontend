import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, debounceTime, finalize } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CanDirective } from '../../../core/auth/has-permission.directive';
import { PlatformClinicsService } from '../../../core/api/platform-clinics.service';
import { PlatformBillingService } from '../../../core/api/platform-billing.service';
import { AuthService } from '../../../core/auth/auth.service';
import { ToastService } from '../../../shared/ui/toast';
import { apiErrorMessage } from '../../../core/api/api-error';
import { Clinic, ClinicStatus, OrgType, PageMeta } from '../../../core/models';
import { Icon } from '../../../shared/ui/icon';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { ConfirmDialog } from '../../../shared/ui/confirm-dialog';
import { joinParts } from '../../../shared/util/format';

const ORG_LABEL: Record<OrgType, string> = { clinic: 'Clinic', small_hospital: 'Small hospital' };

/** DD-MM-YYYY → Date */
const parseDmy = (s: string) => {
  const [d, m, y] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

@Component({
  selector: 'app-clinics-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Icon, StatusBadge, CanDirective, ConfirmDialog],
  templateUrl: './clinics-page.html',
})
export class ClinicsPage {
  private readonly api = inject(PlatformClinicsService);
  private readonly billing = inject(PlatformBillingService);
  private readonly auth = inject(AuthService);
  private readonly toasts = inject(ToastService);
  /** Overdue invoices (needs platform.invoice.view; null = not shown). */
  protected readonly overdue = signal<number | null>(null);

  protected readonly search = signal('');
  protected readonly status = signal<ClinicStatus | ''>('');
  protected readonly orgType = signal<OrgType | ''>('');
  protected readonly page = signal(1);

  protected readonly rows = signal<Clinic[]>([]);
  protected readonly meta = signal<PageMeta | null>(null);
  protected readonly all = signal<Clinic[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly menuFor = signal<number | null>(null);

  protected readonly joinParts = joinParts;
  protected readonly orgLabel = ORG_LABEL;
  protected readonly kpis = computed(() => {
    const list = this.all();
    const soon = list.filter((c) => {
      if (!c.current_subscription) return false;
      const days = (parseDmy(c.current_subscription.valid_till).getTime() - Date.now()) / 86_400_000;
      return days >= 0 && days <= 30;
    }).length;
    return [
      { label: 'Active clinics', value: list.filter((c) => c.status === 'active').length },
      { label: 'Suspended', value: list.filter((c) => c.status === 'suspended').length },
      { label: 'Expiring in 30 days', value: soon },
      { label: 'Overdue invoices', value: this.overdue() ?? '—' },
    ];
  });
  protected readonly range = computed(() => {
    const m = this.meta();
    if (!m || !m.total) return 'No clinics';
    const from = (m.page - 1) * m.per_page + 1;
    return `Showing ${from}–${Math.min(m.page * m.per_page, m.total)} of ${m.total}`;
  });

  private readonly searchInput = new Subject<string>();

  constructor() {
    this.searchInput.pipe(debounceTime(300), takeUntilDestroyed()).subscribe((q) => {
      this.search.set(q);
      this.page.set(1);
      this.load();
    });
    afterNextRender(() => {
      this.load();
      this.api.list({ page: 1, per_page: 100 }).subscribe((r) => this.all.set(r.data)); // KPI totals (unfiltered)
      if (this.auth.hasPermission('platform.invoice.view')) {
        this.billing.invoices({ overdue: true, per_page: 1 }).subscribe((r) => this.overdue.set(r.meta?.total ?? r.data.length));
      }
    });
  }

  onSearch(q: string): void {
    this.searchInput.next(q);
  }

  setFilter(kind: 'status' | 'org', value: string): void {
    if (kind === 'status') this.status.set(value as ClinicStatus | '');
    else this.orgType.set(value as OrgType | '');
    this.page.set(1);
    this.load();
  }

  goTo(page: number): void {
    this.page.set(page);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .list({ search: this.search(), status: this.status(), org_type: this.orgType(), page: this.page() })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (r) => {
          this.rows.set(r.data);
          this.meta.set(r.meta ?? null);
        },
        error: (e) => this.error.set(apiErrorMessage(e)),
      });
  }

  /** Pending status change waiting for the confirm dialog. */
  protected readonly pending = signal<{ clinic: Clinic; status: ClinicStatus } | null>(null);
  protected readonly busy = signal(false);

  protected askStatus(c: Clinic, status: ClinicStatus): void {
    this.menuFor.set(null);
    this.pending.set({ clinic: c, status });
  }

  protected dialogText(): { title: string; message: string; label: string } {
    const p = this.pending();
    if (!p) return { title: '', message: '', label: '' };
    const n = p.clinic.name;
    if (p.status === 'suspended') return { title: `Suspend ${n}?`, message: 'Staff will be blocked with “Clinic suspended” on their next request. Data is kept. You can reactivate any time.', label: 'Suspend clinic' };
    if (p.status === 'closed') return { title: `Close ${n}?`, message: 'Staff are signed out and can’t sign in again. Data is kept; a closed clinic can then be deleted.', label: 'Close clinic' };
    return { title: `Reactivate ${n}?`, message: 'Staff can sign in and work again straight away.', label: 'Reactivate' };
  }

  protected changeStatus(reason: string): void {
    const p = this.pending();
    if (!p) return;
    const { clinic: c, status } = p;
    this.busy.set(true);
    this.api.setStatus(c.id, status, reason || undefined).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: (r) => {
        const patch = (list: Clinic[]) => list.map((x) => (x.id === c.id ? r : x));
        this.rows.update(patch);
        this.all.update(patch);
        this.pending.set(null);
        this.toasts.ok(`${c.name} ${status === 'active' ? 'reactivated' : status}`);
      },
      error: (e) => this.toasts.error(e),
    });
  }

  protected expiringSoon(c: Clinic): boolean {
    if (!c.current_subscription) return false;
    return parseDmy(c.current_subscription.valid_till).getTime() - Date.now() < 30 * 86_400_000;
  }
}
