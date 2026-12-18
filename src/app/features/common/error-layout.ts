import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Icon, IconName } from '../../shared/ui/icon';
import { Logo } from '../../shared/ui/logo';

export interface ErrorAction {
  label: string;
  icon: IconName;
  url: string;
}

/** How long an error page waits before sending the user on. */
const REDIRECT_SECONDS = 2;

/**
 * Full-page error card (404, 403): an illustrated scene on the left (`[scene]` slot), the message on
 * the right, and a countdown that sends the user to `redirect` unless they press "Stay here".
 */
@Component({
  selector: 'app-error-layout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, Logo],
  styles: `
    @keyframes error-ring-drain {
      to {
        stroke-dashoffset: 113.1;
      }
    }
    .ring {
      animation: error-ring-drain 2s linear forwards;
    }
  `,
  template: `
    <div class="relative flex min-h-dvh flex-col overflow-hidden bg-bg px-4 py-6 sm:px-12 sm:py-8">
      <svg viewBox="0 0 900 820" aria-hidden="true" class="pointer-events-none absolute -top-[420px] -left-[380px] hidden w-[900px] opacity-60 sm:block">
        <path d="M-60 30 C260 60 470 250 430 470 C395 660 140 760 -60 700" fill="none" class="stroke-primary-soft" stroke-width="150" stroke-linecap="round" />
      </svg>
      <header class="relative">
        <a routerLink="/" aria-label="AarogyaBuddy home" class="inline-flex"><app-logo [size]="30" /></a>
      </header>

      <div class="relative flex flex-1 items-center justify-center py-8">
        <main class="flex w-full max-w-[1100px] flex-col overflow-hidden rounded-[32px] border border-border bg-surface shadow-[0_40px_90px_-40px_rgba(23,59,87,0.35)] lg:flex-row">
          <div class="h-[260px] sm:h-[340px] lg:h-auto lg:w-[540px] lg:flex-none">
            <ng-content select="[scene]" />
          </div>

          <div class="flex min-w-0 flex-1 flex-col justify-center gap-6 p-6 sm:p-12 lg:px-[52px] lg:py-14">
            <p class="self-start rounded-full px-3 py-1 font-mono text-xs tracking-[0.06em]"
              [class]="tone() === 'sun' ? 'bg-sun-soft text-sun-ink' : 'bg-mint-pale text-primary-ink'">{{ code() }}</p>
            <h1 class="font-display text-[30px] leading-[1.12] font-semibold tracking-[-0.02em] text-navy sm:text-[40px]">
              {{ title() }} <span class="text-navy-muted">{{ lead() }}</span>
            </h1>
            <p class="text-base leading-relaxed text-muted">{{ body() }}</p>

            <div role="status" class="flex items-center gap-3.5 rounded-2xl border border-border/70 bg-bg px-4 py-3.5">
              @if (!paused()) {
                <span class="relative size-12 flex-none">
                  <svg viewBox="0 0 44 44" class="size-12 -rotate-90" aria-hidden="true">
                    <circle cx="22" cy="22" r="18" fill="none" class="stroke-border" stroke-width="4" />
                    <circle cx="22" cy="22" r="18" fill="none" class="ring stroke-primary" stroke-width="4" stroke-linecap="round" stroke-dasharray="113.1" />
                  </svg>
                  <span class="absolute inset-0 flex items-center justify-center font-display text-lg font-bold text-navy" aria-hidden="true">{{ seconds() }}</span>
                </span>
                <div class="min-w-0 flex-1">
                  <p class="text-[15px] font-semibold text-ink">{{ countdownTitle() }}</p>
                  <p class="text-[13px] text-muted">{{ countdownText() }}</p>
                </div>
                <button type="button" (click)="stay()"
                  class="inline-flex h-10 flex-none items-center gap-1.5 rounded-full border border-slate-300 bg-surface px-3.5 text-sm font-medium text-slate-700 hover:border-navy">
                  <app-icon name="pause" [size]="14" />Stay here
                </button>
              } @else {
                <span class="inline-flex size-12 flex-none items-center justify-center rounded-full bg-surface text-muted ring-1 ring-border"><app-icon name="pause" [size]="18" /></span>
                <div class="min-w-0 flex-1">
                  <p class="text-[15px] font-semibold text-ink">Staying on this page</p>
                  <p class="text-[13px] text-muted">Use a button below when you’re ready.</p>
                </div>
              }
            </div>

            <div class="flex flex-wrap gap-3">
              <a [routerLink]="primary().url" [replaceUrl]="true"
                class="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-[22px] text-[15px] font-semibold text-white hover:bg-primary-hover">
                <app-icon [name]="primary().icon" [size]="18" />{{ primary().label }}
              </a>
              @if (secondary(); as s) {
                <a [routerLink]="s.url" [replaceUrl]="true"
                  class="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-slate-300 bg-surface px-[22px] text-[15px] font-semibold text-navy hover:border-navy">
                  <app-icon [name]="s.icon" [size]="18" />{{ s.label }}
                </a>
              }
            </div>

            <ng-content />
          </div>
        </main>
      </div>
    </div>
  `,
})
export class ErrorLayout implements OnInit {
  readonly code = input.required<string>();
  readonly tone = input<'teal' | 'sun'>('teal');
  readonly title = input.required<string>();
  readonly lead = input('');
  readonly body = input.required<string>();
  /** e.g. "Taking you home"; the line under it says when. */
  readonly countdownTitle = input.required<string>();
  /** Words before "in N seconds", e.g. "to the previous page". */
  readonly countdownWhere = input('');
  /** Where the countdown sends the user; also the main button. */
  readonly primary = input.required<ErrorAction>();
  readonly secondary = input<ErrorAction | null>(null);

  private readonly router = inject(Router);
  protected readonly seconds = signal(REDIRECT_SECONDS);
  protected readonly paused = signal(false);
  protected readonly countdownText = computed(() => {
    const n = this.seconds();
    return `${this.countdownWhere() ? this.countdownWhere() + ' ' : ''}in ${n} second${n === 1 ? '' : 's'}`;
  });

  private tick: ReturnType<typeof setInterval> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearInterval(this.tick));
  }

  ngOnInit(): void {
    this.tick = setInterval(() => {
      const left = this.seconds() - 1;
      if (left > 0) {
        this.seconds.set(left);
        return;
      }
      clearInterval(this.tick);
      // Replace the error page in history, so Back doesn't land on it again.
      this.router.navigateByUrl(this.primary().url, { replaceUrl: true });
    }, 1000);
  }

  protected stay(): void {
    clearInterval(this.tick);
    this.paused.set(true);
  }
}
