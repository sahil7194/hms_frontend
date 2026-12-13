import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon, IconName } from '../../shared/ui/icon';
import { PRIVACY_EFFECTIVE, PRIVACY_SECTIONS, PRIVACY_UPDATED } from './privacy-content';

@Component({
  selector: 'app-privacy-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon],
  template: `
    <section class="bg-grid-dark">
      <div class="mx-auto max-w-[960px] px-6 pt-20 pb-[120px] md:pt-24">
        <p class="eyebrow text-mint-on-dark!">Legal</p>
        <h1 class="mb-5 font-display text-[38px] leading-[1.1] font-semibold tracking-[-0.025em] text-white md:text-[54px]">
          Privacy Policy. <span class="text-navy-soft">Medical information is private — here is how we handle it.</span>
        </h1>
        <p class="flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-300">
          <span class="inline-flex items-center gap-1.5"><span class="text-mint-on-dark"><app-icon name="appointments" [size]="16" /></span>Effective {{ effective }}</span>
          <span class="inline-flex items-center gap-1.5"><span class="text-mint-on-dark"><app-icon name="clock" [size]="16" /></span>Last updated {{ updated }}</span>
        </p>
      </div>
    </section>

    <div class="bg-bg">
      <div class="relative -top-12 mx-auto flex max-w-[960px] flex-col gap-8 px-6 pb-12">
        <ul class="flex flex-wrap gap-4">
          @for (k of keyPoints; track k.title) {
            <li class="flex min-w-0 flex-[1_1_260px] gap-3.5 rounded-2xl border border-border bg-white p-5">
              <span class="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary"><app-icon [name]="k.icon" [size]="22" /></span>
              <div><p class="mb-1 font-semibold text-navy">{{ k.title }}</p><p class="text-sm text-slate-600">{{ k.text }}</p></div>
            </li>
          }
        </ul>

        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 class="font-display text-2xl font-semibold text-navy">Full policy</h2>
          <p class="text-sm text-muted">{{ sections.length }} sections · select one to expand</p>
        </div>

        <div class="flex flex-col gap-3 leading-relaxed">
          @for (s of sections; track s.title; let i = $index) {
            <details class="group rounded-2xl border border-border bg-white" [open]="i === 0" [id]="'section-' + (i + 1)">
              <summary class="flex cursor-pointer list-none items-center gap-4 px-5 py-5 md:px-6 [&::-webkit-details-marker]:hidden">
                <span class="inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-primary-soft font-display text-[15px] font-bold text-primary-ink">{{ i + 1 }}</span>
                <h3 class="flex-1 font-display text-lg font-semibold text-navy group-hover:text-primary">{{ s.title }}</h3>
                <span class="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-navy transition-transform group-open:rotate-180">
                  <app-icon name="chevronDown" />
                </span>
              </summary>
              <div class="flex flex-col gap-3 px-5 pb-6 text-slate-600 md:pr-6 md:pl-[76px]">
                @for (b of s.blocks; track $index) {
                  @switch (b.kind) {
                    @case ('h') { <h4 class="mt-2 font-display text-base font-semibold text-navy">{{ b.text }}</h4> }
                    @case ('ul') {
                      <ul class="flex list-disc flex-col gap-1.5 pl-5 marker:text-primary">
                        @for (it of b.items; track $index) {
                          <li>@if (it.label) { <strong class="text-navy">{{ it.label }}:</strong> }{{ it.text }}</li>
                        }
                      </ul>
                    }
                    @case ('contact') {
                      <dl class="grid gap-x-4 gap-y-1.5 rounded-xl bg-primary-soft p-5 text-navy sm:grid-cols-[auto_1fr]">
                        <dt class="font-semibold sm:col-span-2">AarogyaBuddy</dt>
                        @for (it of b.items; track $index) {
                          <dt class="text-primary-ink">{{ it.label }}</dt><dd>{{ it.text }}</dd>
                        }
                      </dl>
                    }
                    @case ('p') { <p>{{ b.text }}</p> }
                  }
                }
              </div>
            </details>
          }
        </div>

        <p class="text-[15px]">Questions about this policy?
          <a routerLink="/contact" class="font-semibold text-primary hover:text-primary-hover">Contact us</a>.</p>
      </div>
    </div>
  `,
})
export class PrivacyPage {
  protected readonly sections = PRIVACY_SECTIONS;
  protected readonly effective = PRIVACY_EFFECTIVE;
  protected readonly updated = PRIVACY_UPDATED;
  protected readonly keyPoints: { icon: IconName; title: string; text: string }[] = [
    { icon: 'roles', title: 'Never made public', text: 'We do not make patient medical information publicly available.' },
    { icon: 'lock', title: 'Access by role', text: 'Only authorised people who need the information for their work can see it.' },
    { icon: 'user', title: 'Your rights', text: 'Ask to access, correct or delete your information, as the law allows.' },
  ];
}
