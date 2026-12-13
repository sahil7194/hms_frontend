import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon, IconName } from '../../shared/ui/icon';
import { PageHero, SectionHeading } from './site-ui';

interface Plan {
  icon: IconName;
  name: string;
  lead: string;
  /** null = quoted per facility. */
  monthly: number | null;
  yearly: number | null;
  cta: string;
  featured: boolean;
  features: string[];
}

/**
 * Plan names, prices and limits are placeholders until the business confirms them —
 * edit PLANS below (prices in ₹ per month; yearly = per-month price when billed yearly).
 */
const PLANS: Plan[] = [
  {
    icon: 'doctors',
    name: 'Starter',
    lead: 'For a single doctor or small clinic.',
    monthly: null,
    yearly: null,
    cta: 'Get started',
    featured: false,
    features: ['1 doctor, 2 staff accounts', 'Patient registration & profiles', 'Appointment scheduling', 'Digital medical records'],
  },
  {
    icon: 'users',
    name: 'Clinic',
    lead: 'For growing clinics with several doctors.',
    monthly: null,
    yearly: null,
    cta: 'Get started',
    featured: true,
    features: ['Everything in Starter', 'Multiple doctors, unlimited staff', 'Live queue & vitals station', 'Billing & invoices', 'Roles & access permissions'],
  },
  {
    icon: 'clinics',
    name: 'Hospital',
    lead: 'For hospitals and multi-branch facilities.',
    monthly: null,
    yearly: null,
    cta: 'Contact sales',
    featured: false,
    features: ['Everything in Clinic', 'Unlimited doctors & departments', 'Onboarding & data migration', 'Priority support'],
  },
];

@Component({
  selector: 'app-pricing-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, PageHero, SectionHeading],
  template: `
    <app-page-hero eyebrow="Pricing" title="Simple plans for every clinic."
      lead="Start small and grow. Every plan includes patient records, appointments and doctor management.">
      @if (hasPrices) {
      <div role="group" aria-label="Billing period" class="mt-8 inline-flex rounded-full bg-slate-100 p-1">
        @for (p of periods; track p.id) {
          <button type="button" [attr.aria-pressed]="period() === p.id" (click)="period.set(p.id)"
            class="h-11 rounded-full px-5 text-[15px] font-semibold transition-colors"
            [class]="period() === p.id ? 'bg-white text-navy shadow-sm' : 'text-slate-600 hover:text-navy'">{{ p.label }}</button>
        }
      </div>
      }
    </app-page-hero>

    <section class="bg-bg">
      <div class="mx-auto grid max-w-[1200px] items-stretch gap-6 border-x border-dashed border-border px-6 pt-[88px] pb-24 md:grid-cols-3 md:pb-[120px]">
        @for (p of plans; track p.name) {
          <article class="relative flex flex-col gap-6 rounded-3xl p-9"
            [class]="p.featured ? 'bg-navy text-slate-300 shadow-[0_40px_80px_-24px_rgba(23,59,87,0.45)]' : 'border border-border bg-white text-slate-600'">
            @if (p.featured) {
              <span class="absolute top-6 right-6 rounded-full bg-sun px-3 py-1 text-[13px] font-bold text-navy">Most popular</span>
            }
            <span class="inline-flex size-[52px] items-center justify-center rounded-[14px]"
              [class]="p.featured ? 'bg-white/10 text-mint-on-dark' : 'bg-primary-soft text-primary'"><app-icon [name]="p.icon" [size]="26" /></span>
            <div>
              <h2 class="mb-1.5 font-display text-2xl font-semibold" [class]="p.featured ? 'text-white' : 'text-navy'">{{ p.name }}</h2>
              <p class="text-[15px]">{{ p.lead }}</p>
            </div>
            <p class="font-display text-[40px] font-bold tracking-[-0.02em]" [class]="p.featured ? 'text-white' : 'text-navy'">
              @if (price(p); as amount) {
                ₹{{ amount }}<span class="font-sans text-[15px] font-medium tracking-normal" [class]="p.featured ? 'text-navy-soft' : 'text-muted'"> / month</span>
              } @else {
                {{ p.name === 'Hospital' ? 'Custom' : 'On request' }}
              }
            </p>
            <a routerLink="/contact" class="btn-pill"
              [class]="p.featured ? 'bg-sun text-navy hover:bg-amber-300' : p.name === 'Hospital' ? 'bg-navy text-white hover:bg-navy-deep' : 'border border-slate-300 text-navy hover:border-navy'">
              {{ p.cta }} <app-icon name="arrowRight" />
            </a>
            <ul class="flex flex-col gap-3.5 border-t pt-5 text-[15px]" [class]="p.featured ? 'border-white/15' : 'border-border/70'">
              @for (f of p.features; track f) {
                <li class="flex items-start gap-3">
                  <span class="mt-0.5 inline-flex size-[22px] shrink-0 items-center justify-center rounded-full"
                    [class]="p.featured ? 'bg-mint-on-dark text-navy' : 'bg-primary-soft text-primary'"><app-icon name="check" [size]="13" [stroke]="3" /></span>
                  {{ f }}
                </li>
              }
            </ul>
          </article>
        }
      </div>
    </section>

    <section class="bg-white">
      <div class="mx-auto flex max-w-[1200px] flex-wrap gap-14 border-x border-dashed border-border/80 px-6 py-24 md:py-[120px]">
        <div class="min-w-0 flex-[1_1_340px]">
          <app-section-heading eyebrow="FAQ" title="Questions, answered." lead="Can’t find what you need?" />
          <a routerLink="/contact" class="mt-5 inline-flex items-center gap-2 font-semibold text-primary hover:text-primary-hover">Contact us <app-icon name="arrowRight" /></a>
        </div>
        <div class="flex min-w-0 flex-[1_1_560px] flex-col gap-3">
          @for (q of faq; track q.q; let first = $first) {
            <details class="group rounded-2xl border border-border bg-white" [open]="first">
              <summary class="flex cursor-pointer list-none items-center gap-4 px-6 py-5 [&::-webkit-details-marker]:hidden">
                <h3 class="flex-1 font-display text-lg font-semibold text-navy group-hover:text-primary">{{ q.q }}</h3>
                <span class="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-navy transition-transform group-open:rotate-180">
                  <app-icon name="chevronDown" />
                </span>
              </summary>
              <p class="px-6 pb-6 text-slate-600">{{ q.a }}</p>
            </details>
          }
        </div>
      </div>
    </section>
  `,
})
export class PricingPage {
  protected readonly plans = PLANS;
  /** The monthly / yearly switch only shows once real prices are filled in. */
  protected readonly hasPrices = PLANS.some((p) => p.monthly !== null || p.yearly !== null);
  protected readonly periods = [
    { id: 'monthly', label: 'Monthly' },
    { id: 'yearly', label: 'Yearly' },
  ] as const;
  protected readonly period = signal<'monthly' | 'yearly'>('monthly');

  protected readonly faq = [
    { q: 'Is there a free trial?', a: 'Book a demo and we’ll set up a walkthrough of AarogyaBuddy with your own workflow.' },
    { q: 'Are taxes included?', a: 'Users are responsible for applicable taxes and charges; these are shown before purchase.' },
    { q: 'How do refunds and cancellations work?', a: 'Refunds, cancellations and renewals follow the commercial terms of your subscription or service agreement.' },
    { q: 'Is my patients’ data safe?', a: 'We use role-based access, secure data transmission, access logs and regular backups. See our privacy policy for details.' },
  ];

  protected price(p: Plan): string | null {
    const v = this.period() === 'monthly' ? p.monthly : p.yearly;
    return v === null ? null : v.toLocaleString('en-IN');
  }
}
