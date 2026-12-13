import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { Icon } from '../../shared/ui/icon';
import { Logo } from '../../shared/ui/logo';

/** Header + footer around the public website pages (landing, about, pricing, contact, privacy). */
@Component({
  selector: 'app-site-layout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, Logo],
  host: { class: 'flex min-h-dvh flex-col bg-surface text-base text-slate' },
  template: `
    <header class="sticky top-0 z-30 border-b border-border/70 bg-white/90 backdrop-blur">
      <div class="mx-auto flex max-w-[1200px] items-center gap-6 px-6 py-3.5">
        <a routerLink="/" aria-label="AarogyaBuddy home" (click)="menuOpen.set(false)"><app-logo [size]="32" /></a>

        <nav aria-label="Main" class="hidden flex-1 justify-center gap-8 text-[15px] font-medium md:flex">
          @for (l of links; track l.path) {
            <a [routerLink]="l.path" routerLinkActive="font-semibold text-navy" [routerLinkActiveOptions]="{ exact: true }"
              ariaCurrentWhenActive="page" class="text-slate-600 transition-colors hover:text-navy">{{ l.label }}</a>
          }
        </nav>

        <div class="ml-auto hidden items-center gap-2 md:ml-0 md:flex">
          <a [routerLink]="appLink().path" class="inline-flex h-11 items-center px-4 text-[15px] font-semibold text-navy hover:text-primary">{{ appLink().label }}</a>
          <a routerLink="/contact" class="btn-pill h-11 bg-navy px-5 text-white hover:bg-navy-deep">
            Book a demo <app-icon name="arrowRight" [size]="16" />
          </a>
        </div>

        <button type="button" class="ml-auto inline-flex size-11 items-center justify-center rounded-md text-navy md:hidden"
          [attr.aria-expanded]="menuOpen()" aria-controls="site-menu" [attr.aria-label]="menuOpen() ? 'Close menu' : 'Open menu'"
          (click)="menuOpen.set(!menuOpen())">
          <app-icon [name]="menuOpen() ? 'x' : 'menu'" [size]="22" />
        </button>
      </div>

      @if (menuOpen()) {
        <nav id="site-menu" aria-label="Main" class="flex flex-col gap-1 border-t border-border bg-white px-6 pt-3 pb-5 md:hidden">
          @for (l of links; track l.path) {
            <a [routerLink]="l.path" routerLinkActive="bg-primary-soft text-primary-ink" [routerLinkActiveOptions]="{ exact: true }"
              ariaCurrentWhenActive="page" (click)="menuOpen.set(false)"
              class="flex h-11 items-center rounded-md px-3 text-[15px] font-medium text-navy">{{ l.label }}</a>
          }
          <div class="mt-3 grid grid-cols-2 gap-2">
            <a [routerLink]="appLink().path" (click)="menuOpen.set(false)" class="btn-pill border border-border text-navy">{{ appLink().label }}</a>
            <a routerLink="/contact" (click)="menuOpen.set(false)" class="btn-pill bg-navy text-white">Book a demo</a>
          </div>
        </nav>
      }
    </header>

    <main class="flex-1"><router-outlet /></main>

    <footer class="bg-navy-deep text-[15px] text-navy-soft">
      <div class="mx-auto flex max-w-[1200px] flex-wrap gap-12 px-6 pt-16 pb-8">
        <div class="min-w-0 flex-[2_1_300px]">
          <app-logo tone="dark" [size]="32" />
          <p class="mt-3.5 max-w-xs">Your Complete Healthcare Partner.</p>
        </div>
        <nav aria-label="Company" class="flex flex-[1_1_160px] flex-col gap-2.5">
          <p class="mb-1 font-semibold text-white">Company</p>
          <a routerLink="/about" class="hover:text-white">About us</a>
          <a routerLink="/pricing" class="hover:text-white">Pricing</a>
          <a routerLink="/contact" class="hover:text-white">Contact us</a>
        </nav>
        <nav aria-label="Legal" class="flex flex-[1_1_160px] flex-col gap-2.5">
          <p class="mb-1 font-semibold text-white">Legal</p>
          <a routerLink="/privacy" class="hover:text-white">Privacy policy</a>
        </nav>
      </div>
      <div class="mx-auto max-w-[1200px] border-t border-white/10 px-6 pt-5 pb-8 text-sm">© {{ year }} AarogyaBuddy. All rights reserved.</div>
    </footer>
  `,
})
export class SiteLayout {
  private readonly auth = inject(AuthService);

  protected readonly links = [
    { path: '/', label: 'Home' },
    { path: '/about', label: 'About us' },
    { path: '/pricing', label: 'Pricing' },
    { path: '/contact', label: 'Contact us' },
  ];
  protected readonly menuOpen = signal(false);
  protected readonly year = new Date().getFullYear();
  /** Signed-in visitors go straight back to their app; everyone else signs in. */
  protected readonly appLink = computed(() =>
    this.auth.isAuthenticated() ? { path: this.auth.homeUrl(), label: 'Open app' } : { path: '/login', label: 'Sign in' },
  );
}
