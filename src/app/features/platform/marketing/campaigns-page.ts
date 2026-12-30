import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription as RxSubscription, finalize } from 'rxjs';
import { apiErrorMessage } from '../../../core/api/api-error';
import { CanDirective } from '../../../core/auth/has-permission.directive';
import { PlatformMarketingService } from '../../../core/api/platform-marketing.service';
import { Campaign, CampaignStatus, CampaignSummary, PageMeta } from '../../../core/models';
import { Icon } from '../../../shared/ui/icon';
import { Pagination } from '../../../shared/ui/pagination';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { landingLabel } from './marketing-util';
import { WebsiteTabs } from './website-tabs';

/** /platform/campaigns — §B7. */
@Component({
  selector: 'app-campaigns-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, CanDirective, Icon, Pagination, StatusBadge, WebsiteTabs],
  templateUrl: './campaigns-page.html',
})
export class CampaignsPage {
  private readonly api = inject(PlatformMarketingService);

  protected readonly landingLabel = landingLabel;

  protected readonly search = signal('');
  protected readonly status = signal<CampaignStatus | ''>('');
  protected readonly source = signal('');
  protected readonly page = signal(1);
  protected readonly rows = signal<Campaign[]>([]);
  protected readonly meta = signal<PageMeta | null>(null);
  protected readonly summary = signal<CampaignSummary | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly filtered = computed(() => !!(this.search().trim() || this.status() || this.source()));
  protected readonly kpis = computed(() => {
    const s = this.summary();
    return [
      { label: 'Active campaigns', value: s?.active },
      { label: 'Link visits', value: s?.visits },
      { label: 'Leads from campaigns', value: s?.leads },
    ];
  });

  private debounce: ReturnType<typeof setTimeout> | undefined;
  private request: RxSubscription | undefined;

  constructor() {
    afterNextRender(() => this.load());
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
    this.source.set('');
    this.refilter();
  }

  load(): void {
    clearTimeout(this.debounce);
    this.loading.set(true);
    this.error.set(null);
    this.request?.unsubscribe(); // a slow older answer must not replace this one
    this.request = this.api
      .campaigns({ search: this.search().trim(), status: this.status(), utm_source: this.source(), page: this.page() })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (r) => {
          this.rows.set(r.data);
          this.meta.set(r.meta ?? null);
        },
        error: (e) => this.error.set(apiErrorMessage(e)),
      });
    this.api.campaignSummary().subscribe({ next: (s) => this.summary.set(s), error: () => {} });
  }
}
