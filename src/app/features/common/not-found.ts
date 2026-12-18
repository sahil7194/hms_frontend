import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { NavigationHistory } from '../../core/navigation-history';
import { CLINIC_NAV, NavItem, PLATFORM_NAV } from '../../layout/nav';
import { Icon } from '../../shared/ui/icon';
import { ErrorAction, ErrorLayout } from './error-layout';
import { SCENE_STYLES } from './error-scene-styles';

/** 404: unknown address. After 2 seconds goes home (the user's start page, or sign-in when signed out). */
@Component({
  selector: 'app-not-found',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, ErrorLayout],
  styles: SCENE_STYLES,
  template: `
    <app-error-layout code="ERROR 404" title="Page not found." lead="This link leads nowhere in AarogyaBuddy."
      body="The page may have been moved or deleted, or the address has a typo."
      countdownTitle="Taking you home" [primary]="home()" [secondary]="back()">
      <svg scene viewBox="0 0 540 620" preserveAspectRatio="xMidYMid slice" class="block h-full w-full" role="img"
        aria-label="A signpost in a hospital corridor, with a lost patient file and a magnifying glass">
        <defs>
          <linearGradient id="nf-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--color-primary-soft)" /><stop offset="1" stop-color="var(--color-mint-pale)" /></linearGradient>
          <pattern id="nf-dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.4" class="fill-primary" opacity="0.18" /></pattern>
        </defs>
        <rect width="540" height="620" fill="url(#nf-bg)" />
        <rect width="540" height="620" fill="url(#nf-dots)" />
        <text x="270" y="250" text-anchor="middle" class="fill-white font-display" font-weight="700" font-size="230" opacity="0.75" letter-spacing="-8">404</text>
        <path d="M-10 132 H120 l14 -26 16 52 18 -64 16 38 H560" fill="none" class="stroke-brand-light" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity="0.55" />
        <path class="twinkle" d="M78 61v18M69 70h18" stroke-width="4" stroke-linecap="round" stroke="var(--color-primary)" />
        <path class="twinkle late" d="M470 89v14M463 96h14" stroke-width="4" stroke-linecap="round" stroke="var(--color-sun)" />
        <path class="twinkle late" d="M452 294v12M446 300h12" stroke-width="4" stroke-linecap="round" stroke="var(--color-primary)" />
        <path class="twinkle" d="M60 324v12M54 330h12" stroke-width="4" stroke-linecap="round" stroke="var(--color-sun)" />
        <ellipse cx="270" cy="520" rx="210" ry="30" class="fill-mint-shadow" />
        <path d="M-20 590 C 80 560 120 530 170 522" fill="none" class="stroke-primary" stroke-width="5" stroke-dasharray="2 16" stroke-linecap="round" opacity="0.6" />
        <!-- signpost -->
        <rect x="258" y="190" width="24" height="330" rx="6" class="fill-navy" />
        <rect x="248" y="508" width="44" height="16" rx="5" class="fill-navy-deep" />
        <g class="bob"><circle cx="270" cy="158" r="30" class="fill-sun" /><text x="270" y="171" text-anchor="middle" class="fill-navy font-display" font-weight="700" font-size="36">?</text></g>
        <path d="M282 214 H420 l26 24 -26 24 H282 Z" class="fill-primary" />
        <text x="300" y="245" class="fill-white font-display" font-weight="600" font-size="19">Queue</text>
        <path d="M392 238 h20 m-7 -7 7 7 -7 7" class="stroke-white" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M258 284 H116 l-26 24 26 24 H258 Z" class="fill-navy" />
        <text x="140" y="315" class="fill-white font-display" font-weight="600" font-size="19">Patients</text>
        <path d="M282 354 H404 l26 24 -26 24 H282 Z" class="fill-white stroke-navy" stroke-width="3" />
        <text x="300" y="385" class="fill-navy font-display" font-weight="600" font-size="19">Billing</text>
        <!-- lost patient file -->
        <g transform="rotate(-12 120 470)">
          <rect x="70" y="420" width="104" height="120" rx="10" class="fill-white stroke-navy" stroke-width="3" />
          <rect x="100" y="410" width="44" height="18" rx="5" class="fill-navy" />
          <rect x="88" y="446" width="56" height="8" rx="4" class="fill-primary-soft" />
          <rect x="88" y="464" width="68" height="8" rx="4" class="fill-border" />
          <rect x="88" y="482" width="48" height="8" rx="4" class="fill-border" />
          <text x="140" y="530" text-anchor="middle" class="fill-warning font-display" font-weight="700" font-size="22">?</text>
        </g>
        <!-- magnifier -->
        <g class="bob late">
          <circle cx="420" cy="470" r="34" class="fill-white stroke-navy" stroke-width="8" />
          <circle cx="420" cy="470" r="22" class="fill-primary-soft" />
          <path d="M443 496 l34 34" class="stroke-navy" stroke-width="14" stroke-linecap="round" />
          <path d="M408 460 a14 14 0 0 1 14 -6" class="stroke-white" stroke-width="5" fill="none" stroke-linecap="round" />
        </g>
      </svg>

      @if (shortcuts().length) {
        <nav aria-label="Shortcuts" class="border-t border-border/70 pt-5">
          <p class="mb-2.5 text-[13px] text-muted">Or jump straight to</p>
          <ul class="flex flex-wrap gap-2">
            @for (s of shortcuts(); track s.path) {
              <li>
                <a [routerLink]="s.path" [replaceUrl]="true"
                  class="inline-flex h-8 items-center gap-1.5 rounded-full bg-mint-pale px-3 text-[13px] font-semibold text-primary-ink hover:bg-primary-soft">
                  <app-icon [name]="s.icon" [size]="14" />{{ s.label }}
                </a>
              </li>
            }
          </ul>
        </nav>
      }
    </app-error-layout>
  `,
})
export class NotFoundPage {
  private readonly auth = inject(AuthService);
  private readonly lastPage = inject(NavigationHistory).lastPage;

  protected readonly home = computed<ErrorAction>(() => ({
    label: 'Go to home now',
    icon: 'home',
    url: this.auth.isAuthenticated() ? this.auth.homeUrl() : '/',
  }));
  protected readonly back = computed<ErrorAction | null>(() => {
    const url = this.lastPage();
    return url && url !== this.home().url ? { label: 'Go back', icon: 'arrowLeft', url } : null;
  });
  /** First three pages from the menu that this user's role can open. */
  protected readonly shortcuts = computed<NavItem[]>(() => {
    if (!this.auth.isAuthenticated()) return [];
    const nav = this.auth.isPlatformUser() ? PLATFORM_NAV : CLINIC_NAV;
    return nav
      .flatMap((g) => g.items)
      .filter((i) => !i.permission || this.auth.hasPermission(i.permission))
      .slice(0, 3);
  });
}
