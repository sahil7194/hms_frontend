import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon, IconName } from '../../shared/ui/icon';
import { PageHero, SectionHeading } from './site-ui';

interface Plan {
  id: 'starter' | 'clinic' | 'hospital';
  icon: IconName;
  name: string;
  lead: string;
  /** ₹ per month: flat for Starter, per user for the others. */
  rate: number;
  perUser: boolean;
  rule: string;
  /** Smallest number of users this plan is for. */
  minUsers: number;
  features: string[];
}

/** Every login (doctor, receptionist, nurse, admin) counts as one user; the plan follows the user count. */
const PLANS: Plan[] = [
  {
    id: 'starter',
    icon: 'doctors',
    name: 'Starter',
    lead: 'For a single doctor running their own practice.',
    rate: 499,
    perUser: false,
    rule: '1 doctor',
    minUsers: 1,
    features: ['Patient registration & profiles', 'Appointment scheduling', 'Consultations & prescriptions', 'Digital medical records'],
  },
  {
    id: 'clinic',
    icon: 'users',
    name: 'Clinic',
    lead: 'For clinics with a few doctors and front-desk staff.',
    rate: 449,
    perUser: true,
    rule: 'Minimum 2 doctors',
    minUsers: 2,
    features: ['Everything in Starter', 'Live queue & vitals station', 'Billing & invoices', 'Roles & access permissions'],
  },
  {
    id: 'hospital',
    icon: 'clinics',
    name: 'Hospital',
    lead: 'For hospitals and multi-department facilities.',
    rate: 439,
    perUser: true,
    rule: '5+ doctors',
    minUsers: 5,
    features: ['Everything in Clinic', 'Multiple departments', 'Onboarding & data migration', 'Priority support'],
  },
];
const MIN_USERS = 1;
const MAX_USERS = 50;
/** The slider covers small teams in steps of one; past this the −/+ buttons keep counting and the slider rests at "15+". */
const SLIDER_MAX = 15;

const inr = (n: number) => n.toLocaleString('en-IN');

@Component({
  selector: 'app-pricing-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, PageHero, SectionHeading],
  template: `
    <app-page-hero eyebrow="Pricing" title="Simple per-user pricing."
      lead="Pay only for the people who sign in. Every plan includes patient records, appointments and doctor management." />

    <!-- Calculator -->
    <section class="bg-bg">
      <div class="mx-auto max-w-[1200px] border-x border-dashed border-border px-6 pt-[88px]">
        <div class="flex flex-wrap overflow-hidden rounded-[28px] border border-border bg-white shadow-[0_40px_80px_-32px_rgba(23,59,87,0.25)]">
          <div class="min-w-0 flex-[1_1_560px] p-7 md:p-11">
            <p class="eyebrow">Price calculator</p>
            <h2 class="mb-2 font-display text-[26px] font-semibold text-navy md:text-[28px]">How many users will sign in?</h2>
            <p class="mb-9 text-[15px] text-slate-600">Every doctor, receptionist, nurse or admin with their own login counts as one user.</p>

            <div class="mb-[18px] flex items-end justify-between gap-4">
              <label for="price-users" class="text-[15px] font-semibold text-navy">Users</label>
              <div class="flex items-center gap-2">
                <button type="button" aria-label="One user fewer" (click)="setUsers(users() - 1)" [disabled]="users() <= min"
                  class="inline-flex size-11 items-center justify-center rounded-full border border-slate-300 text-navy hover:border-navy disabled:opacity-40">
                  <span aria-hidden="true" class="text-2xl leading-none">−</span>
                </button>
                <output for="price-users" class="min-w-[88px] text-center font-display text-[40px] leading-none font-bold text-navy">{{ users() }}</output>
                <button type="button" aria-label="One user more" (click)="setUsers(users() + 1)" [disabled]="users() >= max"
                  class="inline-flex size-11 items-center justify-center rounded-full border border-slate-300 text-navy hover:border-navy disabled:opacity-40">
                  <app-icon name="plus" [size]="18" [stroke]="2.2" />
                </button>
              </div>
            </div>
            <input id="price-users" type="range" [min]="min" [max]="sliderMax" step="1" [value]="sliderValue()"
              (input)="setUsers(+$any($event.target).value)" [attr.aria-valuetext]="users() + (users() === 1 ? ' user' : ' users')"
              class="h-2 w-full cursor-pointer accent-primary" />
            <div class="mt-2.5 flex justify-between text-[13px] text-muted" aria-hidden="true">
              @for (t of ticks; track t) { <span>{{ t }}</span> }
            </div>

            <ul class="mt-7 grid grid-cols-1 gap-2 sm:grid-cols-3">
              @for (p of plans; track p.id) {
                <li class="rounded-xl border px-3 py-2.5"
                  [class]="plan().id === p.id ? 'border-primary bg-primary-soft' : 'border-border/70 bg-bg'">
                  <p class="text-xs text-muted">{{ rangeLabel(p) }}</p>
                  <p class="text-sm font-semibold text-navy">{{ p.name }} · ₹{{ p.rate }}{{ p.perUser ? ' each' : '' }}</p>
                </li>
              }
            </ul>
          </div>

          <div class="flex min-w-0 flex-[1_1_380px] flex-col gap-5 bg-navy p-7 text-slate-300 md:p-11" aria-live="polite">
            <p class="inline-flex items-center gap-2 self-start rounded-full bg-white/10 px-3.5 py-1.5 text-sm font-semibold text-mint-on-dark">
              <app-icon name="sparkle" [size]="16" />{{ plan().name }} plan
            </p>
            <div>
              <p class="mb-1 text-[15px]">Your monthly total</p>
              <p class="font-display text-[48px] leading-[1.05] font-bold tracking-[-0.03em] text-white md:text-[56px]">
                ₹{{ total() }}<span class="font-sans text-base font-medium tracking-normal text-navy-soft"> / month</span>
              </p>
            </div>
            <dl class="flex flex-col gap-2.5 border-t border-white/15 pt-[18px] text-[15px]">
              <div class="flex justify-between gap-3"><dt>{{ breakdown() }}</dt><dd class="font-semibold text-white">₹{{ total() }}</dd></div>
              <div class="flex justify-between gap-3"><dt>Per user</dt><dd class="font-semibold text-white">₹{{ plan().rate }}</dd></div>
            </dl>
            @if (hint(); as h) {
              <p class="rounded-[10px] bg-sun/15 px-3 py-2.5 text-sm text-amber-200">{{ h }}</p>
            }
            <a routerLink="/contact" class="btn-pill mt-auto h-[52px] bg-sun text-base text-navy hover:bg-amber-300">
              Get started with {{ plan().name }} <app-icon name="arrowRight" />
            </a>
            <p class="text-[13px] text-navy-soft">Prices in ₹, billed monthly. Applicable taxes extra.</p>
          </div>
        </div>
      </div>
    </section>

    <!-- Plans -->
    <section class="bg-bg">
      <div class="mx-auto max-w-[1200px] border-x border-dashed border-border px-6 pt-[72px] pb-24 md:pb-[120px]">
        <app-section-heading class="mb-10 max-w-[760px]" title="Pick the plan that fits."
          lead="Same features for every user — the per-user price drops as your team grows." />
        <div class="grid items-stretch gap-6 md:grid-cols-3">
          @for (p of plans; track p.id) {
            @let on = plan().id === p.id;
            <article class="relative flex flex-col gap-[22px] rounded-3xl border p-9"
              [class]="on ? 'border-navy bg-navy text-slate-300 shadow-[0_40px_80px_-24px_rgba(23,59,87,0.45)]' : 'border-border bg-white text-slate-600'">
              @if (on) {
                <span class="absolute top-6 right-6 rounded-full bg-sun px-3 py-1 text-[13px] font-bold text-navy">Your plan</span>
              }
              <span class="inline-flex size-[52px] items-center justify-center rounded-[14px]"
                [class]="on ? 'bg-white/10 text-mint-on-dark' : 'bg-primary-soft text-primary'"><app-icon [name]="p.icon" [size]="26" /></span>
              <div>
                <h3 class="mb-1.5 font-display text-2xl font-semibold" [class]="on ? 'text-white' : 'text-navy'">{{ p.name }}</h3>
                <p class="text-[15px]">{{ p.lead }}</p>
              </div>
              <div>
                <p class="font-display text-[44px] leading-[1.1] font-bold tracking-[-0.02em]" [class]="on ? 'text-white' : 'text-navy'">
                  ₹{{ p.rate }}<span class="font-sans text-[15px] font-medium tracking-normal" [class]="on ? 'text-navy-soft' : 'text-muted'"> {{ p.perUser ? 'per user / month' : '/ month' }}</span>
                </p>
                <p class="mt-2 inline-flex rounded-full px-2.5 py-0.5 text-[13px] font-semibold"
                  [class]="on ? 'bg-mint-on-dark/15 text-mint-on-dark' : 'bg-slate-100 text-slate'">{{ p.rule }}</p>
              </div>
              <button type="button" (click)="choose(p)" [attr.aria-pressed]="on"
                class="btn-pill" [class]="on ? 'bg-sun text-navy' : 'border border-slate-300 text-navy hover:border-navy'">
                {{ on ? 'Selected' : 'Choose ' + p.name }}
              </button>
              <ul class="flex flex-col gap-3.5 border-t pt-5 text-[15px]" [class]="on ? 'border-white/15' : 'border-border/70'">
                @for (f of p.features; track f) {
                  <li class="flex items-start gap-3">
                    <span class="mt-0.5 inline-flex size-[22px] shrink-0 items-center justify-center rounded-full"
                      [class]="on ? 'bg-mint-on-dark text-navy' : 'bg-primary-soft text-primary'"><app-icon name="check" [size]="13" [stroke]="3" /></span>
                    {{ f }}
                  </li>
                }
              </ul>
            </article>
          }
        </div>
      </div>
    </section>

    <!-- FAQ -->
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
  protected readonly min = MIN_USERS;
  protected readonly max = MAX_USERS;
  protected readonly sliderMax = SLIDER_MAX;
  protected readonly ticks = ['1', '3', '5', '7', '9', '11', '13', `${SLIDER_MAX}+`];

  protected readonly users = signal(3);
  protected readonly sliderValue = computed(() => Math.min(this.users(), SLIDER_MAX));
  /** The highest plan whose minimum the user count reaches. */
  protected readonly plan = computed(() => [...PLANS].reverse().find((p) => this.users() >= p.minUsers)!);
  protected readonly total = computed(() => {
    const p = this.plan();
    return inr(p.perUser ? p.rate * this.users() : p.rate);
  });
  protected readonly breakdown = computed(() => {
    const p = this.plan();
    return p.perUser ? `₹${p.rate} × ${this.users()} users` : `${p.name} · ${p.rule}`;
  });
  /** Nudge when one more user changes the plan. */
  protected readonly hint = computed(() => {
    const next = PLANS.find((p) => p.minUsers === this.users() + 1);
    if (!next) return null;
    return this.users() === 1
      ? `Adding a second doctor moves you to ${next.name} at ₹${next.rate} per user.`
      : `Add 1 more user to move to ${next.name} at ₹${next.rate} per user.`;
  });

  protected readonly faq = [
    { q: 'Who counts as a user?', a: 'Anyone with their own login — doctors, receptionists, nurses and admins. Patients never count.' },
    { q: 'What if my team grows?', a: 'Add users any time. Your plan moves up automatically at 2 and 5 users, and the per-user price drops.' },
    { q: 'Are taxes included?', a: 'No. Users are responsible for applicable taxes and charges; these are shown before purchase.' },
    { q: 'How do refunds and cancellations work?', a: 'Refunds, cancellations and renewals follow the commercial terms of your subscription or service agreement.' },
    { q: 'Is my patients’ data safe?', a: 'We use role-based access, secure data transmission, access logs and regular backups. See our privacy policy for details.' },
  ];

  protected setUsers(n: number): void {
    this.users.set(Math.min(MAX_USERS, Math.max(MIN_USERS, Math.round(n) || MIN_USERS)));
  }

  /** Move the slider into the chosen plan's range, keeping the count when it already fits. */
  protected choose(p: Plan): void {
    const nextMin = PLANS[PLANS.indexOf(p) + 1]?.minUsers ?? MAX_USERS + 1;
    const n = this.users();
    this.setUsers(n >= p.minUsers && n < nextMin ? n : p.minUsers);
  }

  protected rangeLabel(p: Plan): string {
    const nextMin = PLANS[PLANS.indexOf(p) + 1]?.minUsers;
    if (p.minUsers === 1 && nextMin === 2) return '1 user';
    return nextMin ? `${p.minUsers}–${nextMin - 1} users` : `${p.minUsers}+ users`;
  }
}
