import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { BillingService } from '../../../core/api/billing.service';
import { apiErrorMessage } from '../../../core/api/api-error';
import { Icon } from '../../../shared/ui/icon';
import { Modal } from '../../../shared/ui/modal';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { humanize, inr } from '../../../shared/util/format';
import { CurrentSubscription, Invoice, Plan, Subscription } from './billing.models';
import { ClinicProfile } from './clinic-profile';
import { daysUntil, isoDate, saveBlob } from './billing-util';

interface Usage {
  label: string;
  used: number;
  max: number | null;
  pct: number;
}

@Component({
  selector: 'app-billing-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, Modal, StatusBadge, ClinicProfile],
  templateUrl: './billing-page.html',
})
export class BillingPage {
  private readonly api = inject(BillingService);
  private readonly router = inject(Router);

  protected readonly canSeeProfile = inject(AuthService).hasPermission('settings.view');

  protected readonly current = signal<CurrentSubscription | null>(null);
  protected readonly currentLoaded = signal(false);
  protected readonly currentError = signal<string | null>(null);
  protected readonly plans = signal<Plan[]>([]);
  protected readonly plansError = signal<string | null>(null);
  protected readonly history = signal<Subscription[]>([]);
  protected readonly invoices = signal<Invoice[]>([]);
  protected readonly invoicesLoading = signal(true);
  protected readonly invoicesError = signal<string | null>(null);
  protected readonly downloading = signal<number | null>(null);
  /** Plan picked for renew / upgrade. */
  protected readonly planModal = signal<Plan | null>(null);

  /** 'cancelled' / 'expired' when the plan no longer runs, whatever its end date says. */
  protected readonly ended = computed(() => {
    const s = this.current()?.status;
    return s === 'cancelled' || s === 'expired' ? s : null;
  });
  protected readonly daysLeft = computed(() => {
    const c = this.current();
    if (!c) return null;
    return this.ended() ? -1 : daysUntil(c.valid_till);
  });
  protected readonly usage = computed<Usage[]>(() => {
    const c = this.current();
    if (!c) return [];
    const row = (label: string, used: number, max: number | null): Usage => ({ label, used, max, pct: max ? Math.min(100, Math.round((used / max) * 100)) : 0 });
    return [row('Doctors', c.usage.doctors, c.max_doctors), row('Users', c.usage.users, c.max_users)];
  });
  protected readonly term = computed(() => {
    const m = this.plans().find((p) => p.code === this.current()?.plan.code)?.validity_months ?? 12;
    return m === 12 ? 'year' : `${m} months`;
  });
  protected readonly openInvoice = computed(() => this.invoices().find((i) => i.status === 'issued' || i.status === 'partially_paid') ?? null);

  protected readonly inr = inr;
  protected readonly humanize = humanize;
  protected readonly isoDate = isoDate;

  constructor() {
    afterNextRender(() => this.load());
  }

  load(): void {
    this.currentError.set(null);
    this.api.current().subscribe({
      next: (c) => {
        this.current.set(c);
        this.currentLoaded.set(true);
      },
      error: (e) => this.currentError.set(apiErrorMessage(e)),
    });
    this.api.plans().subscribe({
      next: (p) => this.plans.set([...p].sort((a, b) => a.price - b.price)),
      error: (e) => this.plansError.set(apiErrorMessage(e)),
    });
    this.api.history().subscribe({ next: (h) => this.history.set(h), error: () => this.history.set([]) });
    this.loadInvoices();
  }

  loadInvoices(): void {
    this.invoicesLoading.set(true);
    this.invoicesError.set(null);
    this.api.invoices().subscribe({
      next: (l) => {
        this.invoices.set(l);
        this.invoicesLoading.set(false);
      },
      error: (e) => {
        this.invoicesError.set(apiErrorMessage(e));
        this.invoicesLoading.set(false);
      },
    });
  }

  protected planAction(p: Plan): 'Renew' | 'Upgrade' | 'Switch' {
    const c = this.current();
    if (!c) return 'Upgrade';
    if (p.code === c.plan.code) return 'Renew';
    return p.price > c.price ? 'Upgrade' : 'Switch';
  }

  protected limit(n: number | null, noun: string): string {
    return n == null ? `Unlimited ${noun}s` : `${n} ${noun}${n === 1 ? '' : 's'}`;
  }

  protected featureList(p: Plan): { label: string; on: boolean }[] {
    return Object.entries(p.features).map(([k, on]) => ({ label: humanize(k), on }));
  }

  /** Try the PDF endpoint; if it isn't available, open the invoice in print view instead. */
  protected download(inv: Invoice): void {
    this.downloading.set(inv.id);
    this.api.invoicePdf(inv.id).subscribe({
      next: (blob) => {
        this.downloading.set(null);
        saveBlob(blob, `${inv.invoice_number}.pdf`);
      },
      error: () => {
        this.downloading.set(null);
        this.router.navigate(['/billing/invoices', inv.id], { queryParams: { print: 1 } });
      },
    });
  }
}
