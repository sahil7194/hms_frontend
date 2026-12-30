import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { apiErrorMessage } from '../../../core/api/api-error';
import { PlatformMarketingService } from '../../../core/api/platform-marketing.service';
import { AuthService } from '../../../core/auth/auth.service';
import { Campaign, Lead } from '../../../core/models';
import { Icon } from '../../../shared/ui/icon';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { ToastService } from '../../../shared/ui/toast';
import { stampDate } from '../../../shared/util/account';
import { bareUrl, fullUrl, landingLabel, shortUrl } from './marketing-util';

const LEADS_SHOWN = 5;

/** /platform/campaigns/:id — §B7. */
@Component({
  selector: 'app-campaign-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, StatusBadge],
  templateUrl: './campaign-detail.html',
})
export class CampaignDetailPage {
  /** Route param. */
  readonly id = input.required<string>();

  private readonly api = inject(PlatformMarketingService);
  private readonly auth = inject(AuthService);
  private readonly toasts = inject(ToastService);

  protected readonly stampDate = stampDate;
  protected readonly bareUrl = bareUrl;
  protected readonly canEdit = this.auth.hasPermission('platform.campaign.update');
  protected readonly canSeeLeads = this.auth.hasPermission('platform.lead.view');

  protected readonly campaign = signal<Campaign | null>(null);
  protected readonly leads = signal<Lead[] | null>(null);
  protected readonly leadsError = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);

  protected readonly kpis = computed(() => {
    const c = this.campaign();
    if (!c) return [];
    return [
      { label: 'Link visits', value: c.visits.toLocaleString('en-IN') },
      { label: 'Leads', value: c.leads.toLocaleString('en-IN') },
      // Leads set by hand or from a full link have no counted visit. With more leads than visits the share means nothing.
      { label: 'Visits that became leads', value: c.visits && c.leads <= c.visits ? `${Math.round((c.leads / c.visits) * 1000) / 10}%` : '—' },
    ];
  });
  protected readonly links = computed(() => {
    const c = this.campaign();
    if (!c) return [];
    return [
      { label: 'Short link', hint: 'Share this one. It counts visits.', url: shortUrl(c.slug) },
      { label: 'Full link', hint: 'For ad tools that need the tags. Its visits aren’t counted here.', url: fullUrl(c) },
    ];
  });
  protected readonly setup = computed(() => {
    const c = this.campaign();
    if (!c) return [];
    return [
      { label: 'Slug', value: c.slug }, { label: 'Page to open', value: landingLabel(c.landing_path) },
      { label: 'utm_source', value: c.utm_source }, { label: 'utm_medium', value: c.utm_medium }, { label: 'utm_campaign', value: c.utm_campaign ?? c.slug },
      { label: 'utm_term', value: c.utm_term }, { label: 'utm_content', value: c.utm_content },
    ];
  });

  constructor() {
    effect(() => this.load(Number(this.id())));
  }

  protected load(id = Number(this.id())): void {
    this.error.set(null);
    this.campaign.set(null);
    this.leads.set(null);
    this.api.campaign(id).subscribe({
      next: (c) => {
        this.campaign.set(c);
        this.loadLeads(c.slug);
      },
      error: (e) => this.error.set(apiErrorMessage(e)),
    });
  }

  protected loadLeads(slug: string): void {
    if (!this.canSeeLeads) return;
    this.leadsError.set(null);
    this.api.leads({ campaign: slug, per_page: LEADS_SHOWN }).subscribe({
      next: (r) => this.leads.set(r.data),
      error: (e) => this.leadsError.set(apiErrorMessage(e)),
    });
  }

  protected setPaused(paused: boolean): void {
    this.busy.set(true);
    this.api.setCampaignStatus(this.campaign()!.id, paused ? 'paused' : 'active').pipe(finalize(() => this.busy.set(false))).subscribe({
      next: (c) => {
        this.campaign.set(c);
        this.toasts.ok(paused ? 'Campaign paused' : 'Campaign resumed');
      },
      error: (e) => this.toasts.error(e),
    });
  }

  protected async copy(url: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
      this.toasts.ok('Link copied');
    } catch {
      this.toasts.error('Could not copy. Select the link and copy it.');
    }
  }
}
