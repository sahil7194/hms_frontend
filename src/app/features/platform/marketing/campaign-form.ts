import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { apiErrorMessage, apiFieldErrors } from '../../../core/api/api-error';
import { PlatformMarketingService } from '../../../core/api/platform-marketing.service';
import { Campaign, CampaignInput } from '../../../core/models';
import { FieldError } from '../../../shared/ui/field-error';
import { Icon } from '../../../shared/ui/icon';
import { ToastService } from '../../../shared/ui/toast';
import { dmyToInput, inputToDmy, todayDmy } from '../../../shared/util/format';
import { LANDING_PAGES, bareUrl, fullUrl, landingLabel, shortUrl, tagValue } from './marketing-util';

const UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const;

/** /platform/campaigns/new and /platform/campaigns/:id/edit — §B7.1. */
@Component({
  selector: 'app-campaign-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, FieldError, Icon],
  templateUrl: './campaign-form.html',
})
export class CampaignFormPage {
  /** Missing on /new. */
  readonly id = input<string>();

  private readonly api = inject(PlatformMarketingService);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly campaign = signal<Campaign | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly errors = signal<Record<string, string[]>>({});
  protected readonly formError = signal<string | null>(null);

  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(100)]],
    slug: ['', [Validators.required, Validators.pattern(/^[a-z0-9]{2,4}$/)]],
    landing_path: ['/'],
    starts_on: [dmyToInput(todayDmy()), Validators.required],
    ends_on: [''],
    utm_source: ['', Validators.required],
    utm_medium: ['', Validators.required],
    utm_campaign: [''],
    utm_term: [''],
    utm_content: [''],
  });
  protected readonly value = signal(this.form.getRawValue());

  protected readonly backUrl = computed(() => (this.id() ? `/platform/campaigns/${this.id()}` : '/platform/campaigns'));
  /** The website pages, plus whatever page the campaign already opens. */
  protected readonly pages = computed(() => {
    const own = this.campaign()?.landing_path;
    return !own || LANDING_PAGES.some((p) => p.path === own) ? LANDING_PAGES : [...LANDING_PAGES, { path: own, label: landingLabel(own) }];
  });
  protected readonly shortLink = computed(() => bareUrl(shortUrl(this.value().slug || '…')));
  protected readonly fullLink = computed(() => bareUrl(fullUrl(this.value())));

  constructor() {
    this.form.valueChanges.subscribe(() => this.value.set(this.form.getRawValue()));
    const c = this.form.controls;
    c.slug.valueChanges.subscribe((v) => {
      if (this.errors()['slug']) this.errors.update(({ slug: _, ...rest }) => rest); // "already used" was about the old slug
      const clean = v.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 4);
      if (clean !== v) c.slug.setValue(clean);
    });
    for (const key of UTM) {
      c[key].valueChanges.subscribe((v) => {
        // Not trimmed while typing: a space becomes "_" and the next word follows it.
        const clean = v ? tagValue(v.replace(/^\s+/, '').replace(/\s/g, '_')) : v;
        if (clean !== v) c[key].setValue(clean);
      });
    }
    afterNextRender(() => this.load());
  }

  protected load(): void {
    this.loadError.set(null);
    if (!this.id()) return;
    this.api.campaign(Number(this.id())).subscribe({
      next: (c) => {
        this.form.reset({
          name: c.name, slug: c.slug, landing_path: c.landing_path, starts_on: dmyToInput(c.starts_on), ends_on: dmyToInput(c.ends_on),
          utm_source: c.utm_source, utm_medium: c.utm_medium, utm_campaign: c.utm_campaign ?? '', utm_term: c.utm_term ?? '', utm_content: c.utm_content ?? '',
        });
        this.campaign.set(c);
      },
      error: (e) => this.loadError.set(apiErrorMessage(e)),
    });
  }

  protected save(): void {
    this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    const wrong: Record<string, string[]> = {};
    if (v.ends_on && v.ends_on < v.starts_on) wrong['ends_on'] = ['The end date is before the start date.'];
    this.errors.set(wrong);
    if (this.form.invalid || Object.keys(wrong).length) {
      this.formError.set('Fix the highlighted fields.');
      return;
    }
    const body: CampaignInput = {
      name: v.name.trim(), slug: v.slug, landing_path: v.landing_path, starts_on: inputToDmy(v.starts_on)!, ends_on: v.ends_on ? inputToDmy(v.ends_on) : null,
      utm_source: v.utm_source, utm_medium: v.utm_medium, utm_campaign: v.utm_campaign || null, utm_term: v.utm_term || null, utm_content: v.utm_content || null,
    };
    const id = this.campaign()?.id;
    this.saving.set(true);
    this.formError.set(null);
    (id ? this.api.updateCampaign(id, body) : this.api.createCampaign(body)).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (c) => {
        this.toasts.ok(id ? `${c.name} saved` : `${c.name} created`);
        this.router.navigate(['/platform/campaigns', c.id]); // the links to copy are there
      },
      error: (e) => {
        const f = apiFieldErrors(e);
        this.errors.set(f);
        this.formError.set(Object.keys(f).length ? 'Fix the highlighted fields.' : apiErrorMessage(e));
      },
    });
  }
}
