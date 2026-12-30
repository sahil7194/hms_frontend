import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription as RxSubscription, finalize } from 'rxjs';
import { apiErrorMessage } from '../../../core/api/api-error';
import { PlatformMarketingService } from '../../../core/api/platform-marketing.service';
import { Lead, LeadStatus, LeadSummary, PageMeta } from '../../../core/models';
import { Icon } from '../../../shared/ui/icon';
import { Pagination } from '../../../shared/ui/pagination';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { stampDate } from '../../../shared/util/account';
import { prettyPhone, timeOf } from '../../../shared/util/format';
import { LEAD_TOPICS } from './marketing-util';
import { WebsiteTabs } from './website-tabs';

/** Picker value for "came without a campaign". Slugs have no dashes, so it cannot be one. */
const NO_CAMPAIGN = '-';

/** /platform/leads — §B6. `?campaign=<slug>` opens it filtered. */
@Component({
  selector: 'app-leads-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Icon, Pagination, StatusBadge, WebsiteTabs],
  templateUrl: './leads-page.html',
})
export class LeadsPage {
  /** Query param. */
  readonly campaign = input<string>();

  private readonly api = inject(PlatformMarketingService);

  protected readonly topics = LEAD_TOPICS;
  protected readonly noCampaign = NO_CAMPAIGN;
  protected readonly stampDate = stampDate;
  protected readonly timeOf = timeOf;
  protected readonly prettyPhone = prettyPhone;

  protected readonly search = signal('');
  protected readonly status = signal<LeadStatus | ''>('');
  protected readonly topic = signal('');
  protected readonly campaignSlug = signal('');
  protected readonly page = signal(1);
  protected readonly rows = signal<Lead[]>([]);
  protected readonly meta = signal<PageMeta | null>(null);
  protected readonly summary = signal<LeadSummary | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly filtered = computed(() => !!(this.search().trim() || this.status() || this.topic() || this.campaignSlug()));
  protected readonly kpis = computed(() => {
    const s = this.summary();
    return [
      { label: 'New', value: s?.new },
      { label: 'Contacted', value: s?.contacted },
      { label: 'Closed', value: s?.closed },
      { label: 'Received in 7 days', value: s?.last_7_days },
    ];
  });

  private debounce: ReturnType<typeof setTimeout> | undefined;
  private request: RxSubscription | undefined;

  constructor() {
    afterNextRender(() => {
      this.campaignSlug.set(this.campaign() ?? '');
      this.load();
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.debounce));
  }

  protected onSearch(q: string): void {
    this.search.set(q);
    this.page.set(1);
    clearTimeout(this.debounce);
    this.debounce = setTimeout(() => this.load(), 300);
  }

  /** After a filter changed. */
  protected refilter(): void {
    this.page.set(1);
    this.load();
  }

  protected clear(): void {
    this.search.set('');
    this.status.set('');
    this.topic.set('');
    this.campaignSlug.set('');
    this.refilter();
  }

  load(): void {
    clearTimeout(this.debounce);
    const slug = this.campaignSlug();
    this.loading.set(true);
    this.error.set(null);
    this.request?.unsubscribe(); // a slow older answer must not replace this one
    this.request = this.api
      .leads({
        search: this.search().trim(), status: this.status(), topic: this.topic(), page: this.page(),
        campaign: slug === NO_CAMPAIGN ? '' : slug, no_campaign: slug === NO_CAMPAIGN ? true : '',
      })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (r) => {
          this.rows.set(r.data);
          this.meta.set(r.meta ?? null);
        },
        error: (e) => this.error.set(apiErrorMessage(e)),
      });
    this.api.leadSummary().subscribe({ next: (s) => this.summary.set(s), error: () => {} });
  }
}
