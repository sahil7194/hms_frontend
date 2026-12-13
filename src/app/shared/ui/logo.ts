import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * AarogyaBuddy logo: the mark (from the brand kit's vector master) plus the wordmark.
 * `tone="dark"` is for navy backgrounds. `[wordmark]="false"` draws the mark alone.
 */
@Component({
  selector: 'app-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex items-center gap-2.5' },
  template: `
    <svg viewBox="0 -10 500 440" [attr.width]="size() * 1.12" [attr.height]="size()" aria-hidden="true" class="shrink-0">
      <path d="M20 390 L190 28 Q204 0 232 0 L278 0 Q304 0 316 29 L474 390 L370 390 L250 116 L132 390 Z" [attr.class]="c().body" />
      <path d="M251 78 v92 M205 124 h92" [attr.class]="c().cross" stroke-width="30" stroke-linecap="round" />
      <path d="M12 300 C120 455 345 422 474 260" fill="none" [attr.class]="c().swoosh" stroke-width="34" stroke-linecap="round" />
    </svg>
    @if (wordmark()) {
      <span class="font-display font-bold tracking-[-0.01em]" [style.font-size.px]="size() * 0.66">
        <span [class]="tone() === 'dark' ? 'text-white' : 'text-navy'">Aarogya</span><span class="text-brand-light">Buddy</span>
      </span>
    }
  `,
})
export class Logo {
  readonly tone = input<'light' | 'dark'>('light');
  readonly size = input(32);
  readonly wordmark = input(true);

  protected readonly c = computed(() =>
    this.tone() === 'dark'
      ? { body: 'fill-white', cross: 'stroke-navy', swoosh: 'stroke-brand-light' }
      : { body: 'fill-navy', cross: 'stroke-white', swoosh: 'stroke-primary' },
  );
}
