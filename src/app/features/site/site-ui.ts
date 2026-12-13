import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Two-tone heading used across the public site: the key phrase in navy, the rest muted.
 * <app-section-heading eyebrow="How it works" title="One visit, one connected workflow." lead="Every step…" />
 */
@Component({
  selector: 'app-section-heading',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (eyebrow()) {
      <p class="eyebrow" [class]="dark() ? 'text-mint-on-dark!' : ''">{{ eyebrow() }}</p>
    }
    <h2 class="font-display text-[32px] leading-[1.15] font-semibold tracking-[-0.02em] md:text-[42px]"
      [class]="dark() ? 'text-white' : 'text-navy'">
      {{ title() }} <span [class]="dark() ? 'text-navy-soft' : 'text-navy-muted'">{{ lead() }}</span>
    </h2>
  `,
})
export class SectionHeading {
  readonly eyebrow = input('');
  readonly title = input.required<string>();
  readonly lead = input('');
  readonly dark = input(false);
}

/** The teal swoosh from the AarogyaBuddy logo, enlarged as a hero decoration. Place inside a `relative overflow-hidden` section. */
@Component({
  selector: 'app-hero-ribbon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'pointer-events-none absolute -top-24 -right-36 hidden md:block', 'aria-hidden': 'true' },
  template: `
    <svg viewBox="0 0 900 820" width="900" height="820"
      [class]="animated() ? '[&>path]:draw-on [&>path:nth-child(2)]:[animation-delay:0.15s] [&>path:nth-child(3)]:[animation-delay:0.35s] [&>path:nth-child(4)]:[animation-delay:0.55s]' : ''">
      <path d="M960 30 C640 60 430 250 470 470 C505 660 760 760 960 700" fill="none" class="stroke-primary-soft" stroke-width="150" stroke-linecap="round" />
      <path d="M980 150 C720 170 560 320 590 480 C615 610 790 660 980 620" fill="none" class="stroke-brand-light" stroke-width="56" stroke-linecap="round" opacity="0.9" />
      <path d="M990 250 C800 260 690 360 705 470 C718 560 830 585 990 560" fill="none" class="stroke-primary" stroke-width="26" stroke-linecap="round" />
      <path d="M940 -20 C760 0 600 90 545 230" fill="none" class="stroke-sun" stroke-width="16" stroke-linecap="round" />
    </svg>
  `,
})
export class HeroRibbon {
  /** Draws the ribbons in on load (landing page). Off elsewhere, so inner pages keep a still ribbon. */
  readonly animated = input(false);
}

/** Top-of-page hero for the inner site pages. Extra content (buttons, toggles) is projected under the heading. */
@Component({
  selector: 'app-page-hero',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HeroRibbon],
  host: { class: 'relative block overflow-hidden border-b border-border/70 bg-white' },
  template: `
    <app-hero-ribbon />
    <div class="relative mx-auto max-w-[1200px] border-x border-dashed border-border/80 px-6 pt-20 pb-20 md:pt-24">
      <div class="max-w-[760px]">
        <p class="eyebrow">{{ eyebrow() }}</p>
        <h1 class="font-display text-[38px] leading-[1.1] font-semibold tracking-[-0.025em] text-navy md:text-[54px]">
          {{ title() }} <span class="text-navy-muted">{{ lead() }}</span>
        </h1>
        <ng-content />
      </div>
    </div>
  `,
})
export class PageHero {
  readonly eyebrow = input.required<string>();
  readonly title = input.required<string>();
  readonly lead = input('');
}
