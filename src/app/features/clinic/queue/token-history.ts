import { ChangeDetectionStrategy, Component, afterNextRender, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { apiErrorMessage } from '../../../core/api/api-error';
import { QueueService, TokenHistoryFilters } from '../../../core/api/queue.service';
import { IdName, PageMeta, QueueStatus, QueueToken } from '../../../core/models';
import { Icon } from '../../../shared/ui/icon';
import { Pagination } from '../../../shared/ui/pagination';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { addDaysDmy, dmyToInput, inputToDmy, todayDmy } from '../../../shared/util/format';

const STATUSES: QueueStatus[] = ['waiting', 'called', 'in_consultation', 'completed', 'skipped', 'cancelled'];

/** /queue/history — §C5.6 past tokens with doctor / status / date filters. */
@Component({
  selector: 'app-token-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Icon, Pagination, StatusBadge],
  template: `
    <div class="flex flex-col gap-5 p-4 md:px-8 md:py-7">
      <nav aria-label="Breadcrumb" class="text-[13px] text-muted"><a routerLink="/queue" class="hover:text-ink">Live queue</a> / <span class="font-medium text-ink">History</span></nav>
      <div class="flex flex-col gap-1">
        <h1 class="text-2xl font-semibold">Token history</h1>
        <p class="text-sm text-muted">Every token issued, newest first. Tokens are never deleted – cancelled ones stay here.</p>
      </div>

      @if (error(); as msg) {
        <div role="alert" class="flex items-center gap-2.5 rounded-md border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800">
          <app-icon name="alert" /><span class="flex-1">{{ msg }}</span><button type="button" class="font-semibold underline" (click)="load()">Retry</button>
        </div>
      }

      <section class="card">
        <div class="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
          <select aria-label="Doctor" class="input h-[38px] w-auto" [ngModel]="doctor()" (ngModelChange)="doctor.set($event); reload()">
            <option [ngValue]="''">All doctors</option>
            @for (d of doctors(); track d.id) { <option [ngValue]="d.id">{{ d.name }}</option> }
          </select>
          <select aria-label="Status" class="input h-[38px] w-auto" [ngModel]="status()" (ngModelChange)="status.set($event); reload()">
            <option [ngValue]="''">Any status</option>
            @for (s of statuses; track s) { <option [ngValue]="s">{{ label(s) }}</option> }
          </select>
          <label class="flex items-center gap-2 text-[13px] text-muted">From <input type="date" class="input h-[38px] w-auto" [ngModel]="from()" (ngModelChange)="from.set($event); reload()" /></label>
          <label class="flex items-center gap-2 text-[13px] text-muted">To <input type="date" class="input h-[38px] w-auto" [ngModel]="to()" (ngModelChange)="to.set($event); reload()" /></label>
        </div>

        <div class="hidden relative overflow-x-auto md:block">
          <table class="w-full text-sm">
            <thead>
              <tr class="border-b border-border text-left text-xs text-muted">
                <th class="px-4 py-2.5 font-semibold">Date</th><th class="px-4 py-2.5 font-semibold">Token</th><th class="px-4 py-2.5 font-semibold">Patient</th>
                <th class="px-4 py-2.5 font-semibold">Doctor</th><th class="px-4 py-2.5 font-semibold">Source</th>
                <th class="px-4 py-2.5 font-semibold">In · called · done</th><th class="px-4 py-2.5 font-semibold">Status</th><th class="px-4 py-2.5"></th>
              </tr>
            </thead>
            <tbody [class.opacity-60]="loading()">
              @for (t of rows(); track t.id) {
                <tr class="border-b border-slate-100 last:border-0">
                  <td class="px-4 py-3 tabular-nums whitespace-nowrap">{{ t.queue_date }}</td>
                  <td class="px-4 py-3 font-bold tabular-nums">#{{ t.token_number }}@if (t.priority > 0) { <span class="ml-1 text-[11px] font-semibold text-red-700">P</span> }</td>
                  <td class="px-4 py-3">
                    <a [routerLink]="['/patients', t.patient.id]" class="font-medium hover:text-primary">{{ t.patient.full_name }}</a>
                    <div class="text-[13px] text-muted">{{ t.patient.patient_code }}</div>
                  </td>
                  <td class="px-4 py-3">{{ t.doctor.name }}</td>
                  <td class="px-4 py-3 text-muted">{{ t.appointment_id ? 'Appointment' : 'Walk-in' }}</td>
                  <td class="px-4 py-3 text-muted tabular-nums whitespace-nowrap">{{ hm(t.checked_in_at) }} · {{ hm(t.called_at) }} · {{ hm(t.completed_at) }}</td>
                  <td class="px-4 py-3"><app-status-badge [status]="t.status" /></td>
                  <td class="px-4 py-3 text-right">
                    @if (t.consultation_id) { <a [routerLink]="['/consultations', t.consultation_id]" class="text-[13px] font-semibold text-primary">Visit</a> }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="8" class="px-4 py-12 text-center text-muted">{{ loading() ? 'Loading…' : 'No tokens in this range.' }}</td></tr>
              }
            </tbody>
          </table>
        </div>
        <ul class="divide-y divide-slate-100 md:hidden">
          @for (t of rows(); track t.id) {
            <li class="flex items-center gap-3 px-4 py-3">
              <span class="w-12 text-lg font-bold tabular-nums">#{{ t.token_number }}</span>
              <span class="min-w-0 flex-1">
                <span class="block truncate font-medium">{{ t.patient.full_name }}</span>
                <span class="block truncate text-[13px] text-muted">{{ t.queue_date }} · {{ t.doctor.name }}</span>
              </span>
              <app-status-badge [status]="t.status" />
            </li>
          } @empty {
            <li class="px-4 py-12 text-center text-muted">{{ loading() ? 'Loading…' : 'No tokens in this range.' }}</li>
          }
        </ul>
        <app-pagination [meta]="meta()" noun="tokens" (page)="page.set($event); load()" />
      </section>
    </div>
  `,
})
export class TokenHistoryPage {
  private readonly api = inject(QueueService);

  protected readonly statuses = STATUSES;
  protected readonly doctors = signal<IdName[]>([]);
  protected readonly doctor = signal<number | ''>('');
  protected readonly status = signal<QueueStatus | ''>('');
  protected readonly from = signal(dmyToInput(addDaysDmy(todayDmy(), -7)));
  protected readonly to = signal(dmyToInput(todayDmy()));
  protected readonly page = signal(1);
  protected readonly rows = signal<QueueToken[]>([]);
  protected readonly meta = signal<PageMeta | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  constructor() {
    afterNextRender(() => {
      this.api.doctors().subscribe((d) => this.doctors.set(d));
      this.load();
    });
  }

  protected reload(): void {
    this.page.set(1);
    this.load();
  }

  load(): void {
    const f: TokenHistoryFilters = {
      doctor_id: this.doctor(), status: this.status(), page: this.page(),
      from: inputToDmy(this.from()) ?? '', to: inputToDmy(this.to()) ?? '',
    };
    this.loading.set(true);
    this.error.set(null);
    this.api
      .history(f)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (r) => {
          this.rows.set(r.data);
          this.meta.set(r.meta ?? null);
        },
        error: (e) => this.error.set(apiErrorMessage(e)),
      });
  }

  protected hm(iso: string | null): string {
    return iso ? iso.slice(11, 16) : '–';
  }

  protected label(s: string): string {
    return s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');
  }
}
