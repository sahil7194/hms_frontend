import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { apiErrorMessage, apiFieldErrors } from '../../../core/api/api-error';
import { NewLeadsService } from '../../../core/api/new-leads.service';
import { PlatformMarketingService } from '../../../core/api/platform-marketing.service';
import { AuthService } from '../../../core/auth/auth.service';
import { CampaignRef, Lead, LeadStatus } from '../../../core/models';
import { FieldError } from '../../../shared/ui/field-error';
import { Icon } from '../../../shared/ui/icon';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { ToastService } from '../../../shared/ui/toast';
import { stamp } from '../../../shared/util/account';
import { prettyPhone } from '../../../shared/util/format';
import { linkParts, planLabel, tagValue } from './marketing-util';

const DONE: Record<LeadStatus, string> = { new: 'Lead reopened', contacted: 'Marked contacted', closed: 'Lead closed' };

/** /platform/leads/:id — §B6. */
@Component({
  selector: 'app-lead-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, FieldError, Icon, StatusBadge],
  templateUrl: './lead-detail.html',
})
export class LeadDetailPage {
  /** Route param. */
  readonly id = input.required<string>();

  private readonly api = inject(PlatformMarketingService);
  private readonly auth = inject(AuthService);
  private readonly newLeads = inject(NewLeadsService);
  private readonly toasts = inject(ToastService);

  protected readonly stamp = stamp;
  protected readonly prettyPhone = prettyPhone;
  protected readonly planLabel = planLabel;
  protected readonly canEdit = this.auth.hasPermission('platform.lead.update');
  protected readonly canSeeCampaign = this.auth.hasPermission('platform.campaign.view');

  protected readonly lead = signal<Lead | null>(null);
  protected readonly campaigns = signal<CampaignRef[]>([]);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);

  // campaign box
  protected readonly slug = signal('');
  protected readonly source = signal('');
  protected readonly saving = signal(false);
  protected readonly errors = signal<Record<string, string[]>>({});
  protected readonly changed = computed(() => {
    const l = this.lead();
    return !!l && (this.slug() !== (l.campaign?.slug ?? '') || tagValue(this.source()) !== (l.utm_source ?? ''));
  });
  /** The lead's own campaign is always in the list, also when the list could not load. */
  protected readonly options = computed(() => {
    const own = this.lead()?.campaign;
    const all = this.campaigns();
    return own && !all.some((c) => c.id === own.id) ? [own, ...all] : all;
  });

  protected readonly link = computed(() => linkParts(this.lead()?.metadata ?? null));

  constructor() {
    effect(() => this.load(Number(this.id())));
  }

  protected load(id = Number(this.id())): void {
    this.error.set(null);
    this.lead.set(null);
    this.api.lead(id).subscribe({ next: (l) => this.show(l), error: (e) => this.error.set(apiErrorMessage(e)) });
    if (this.canEdit) this.api.leadSummary().subscribe({ next: (s) => this.campaigns.set(s.campaigns), error: () => {} });
  }

  private show(l: Lead): void {
    this.lead.set(l);
    this.slug.set(l.campaign?.slug ?? '');
    this.source.set(l.utm_source ?? '');
  }

  protected setStatus(status: LeadStatus): void {
    this.busy.set(true);
    this.api.setLeadStatus(this.lead()!.id, status).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: (l) => {
        this.lead.set(l); // keeps what is typed in the campaign box
        this.newLeads.refresh();
        this.toasts.ok(DONE[status]);
      },
      error: (e) => this.toasts.error(e),
    });
  }

  protected saveCampaign(): void {
    if (!this.changed() || this.saving()) return;
    this.saving.set(true);
    this.errors.set({});
    this.api
      .setLeadCampaign(this.lead()!.id, { campaign_slug: this.slug() || null, utm_source: tagValue(this.source()) || null })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (l) => {
          this.show(l);
          this.toasts.ok('Campaign saved');
        },
        error: (e) => {
          const f = apiFieldErrors(e);
          this.errors.set(f);
          if (!Object.keys(f).length) this.toasts.error(e);
        },
      });
  }
}
