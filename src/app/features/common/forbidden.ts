import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { NavigationHistory } from '../../core/navigation-history';
import { CLINIC_NAV, PLATFORM_NAV } from '../../layout/nav';
import { ErrorAction, ErrorLayout } from './error-layout';
import { SCENE_STYLES } from './error-scene-styles';

/**
 * 403: the user's role can't open the page. After 2 seconds goes back to the page they came from,
 * or home when they opened the link directly. Route: /forbidden?from=<refused url>
 */
@Component({
  selector: 'app-forbidden',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ErrorLayout],
  styles: SCENE_STYLES,
  template: `
    <app-error-layout code="ERROR 403" tone="sun" title="This area is staff-only." lead="Your role can’t open this page."
      body="Ask your clinic admin to add the permission to your role, then try again."
      [countdownTitle]="lastPage() ? 'Taking you back' : 'Taking you home'"
      [countdownWhere]="lastPage() ? 'to the previous page' : ''"
      [primary]="primary()" [secondary]="secondary()">
      <svg scene viewBox="0 0 540 620" preserveAspectRatio="xMidYMid slice" class="block h-full w-full" role="img"
        aria-label="A locked staff-only door with a padlock, and a staff ID badge">
        <defs>
          <linearGradient id="fb-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--color-sun-soft)" /><stop offset="1" stop-color="#fff9ef" /></linearGradient>
          <pattern id="fb-dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.4" class="fill-warning" opacity="0.14" /></pattern>
        </defs>
        <rect width="540" height="620" fill="url(#fb-bg)" />
        <rect width="540" height="620" fill="url(#fb-dots)" />
        <text x="270" y="250" text-anchor="middle" class="fill-white font-display" font-weight="700" font-size="230" opacity="0.8" letter-spacing="-8">403</text>
        <path class="twinkle" d="M70 81v18M61 90h18" stroke-width="4" stroke-linecap="round" stroke="var(--color-sun)" />
        <path class="twinkle late" d="M470 73v14M463 80h14" stroke-width="4" stroke-linecap="round" stroke="var(--color-primary)" />
        <path class="twinkle late" d="M486 324v12M480 330h12" stroke-width="4" stroke-linecap="round" stroke="var(--color-sun)" />
        <ellipse cx="270" cy="528" rx="220" ry="30" class="fill-sand" />
        <!-- door -->
        <rect x="150" y="132" width="240" height="396" rx="10" class="fill-navy" />
        <rect x="168" y="150" width="204" height="378" rx="6" class="fill-primary" />
        <rect x="190" y="174" width="160" height="96" rx="8" class="fill-mint-on-dark" opacity="0.55" />
        <rect x="190" y="292" width="160" height="96" rx="8" fill="none" class="stroke-primary-hover" stroke-width="3" />
        <rect x="190" y="408" width="160" height="96" rx="8" fill="none" class="stroke-primary-hover" stroke-width="3" />
        <rect x="204" y="196" width="132" height="44" rx="8" class="fill-white" />
        <text x="270" y="225" text-anchor="middle" class="fill-warning font-display" font-weight="700" font-size="17" letter-spacing="1">STAFF ONLY</text>
        <circle cx="348" cy="350" r="9" class="fill-sun" />
        <!-- padlock -->
        <g transform="translate(0 46)">
          <g class="bob">
            <path d="M300 300 v-34 a44 44 0 0 1 88 0 v34" fill="none" class="stroke-sun" stroke-width="16" stroke-linecap="round" />
            <rect x="278" y="292" width="132" height="110" rx="20" class="fill-navy-deep" />
            <circle cx="344" cy="338" r="13" class="fill-sun" />
            <path d="M344 344 v26" class="stroke-sun" stroke-width="9" stroke-linecap="round" />
          </g>
        </g>
        <!-- staff badge on a lanyard -->
        <g class="sway">
          <path d="M104 0 L104 296" class="stroke-primary" stroke-width="6" />
          <g transform="rotate(-6 104 380)">
            <rect x="40" y="296" width="128" height="168" rx="14" class="fill-white stroke-navy" stroke-width="3" />
            <rect x="86" y="306" width="36" height="8" rx="4" class="fill-border" />
            <circle cx="104" cy="356" r="24" class="fill-primary-soft" />
            <circle cx="104" cy="350" r="9" class="fill-navy" />
            <path d="M88 372 a16 14 0 0 1 32 0" class="fill-navy" />
            <rect x="62" y="392" width="84" height="9" rx="4" class="fill-navy" />
            <rect x="72" y="410" width="64" height="20" rx="10" class="fill-sun-soft" />
            <text x="104" y="424" text-anchor="middle" class="fill-warning" font-weight="600" font-size="11">{{ badgeRole() }}</text>
            <rect x="72" y="440" width="64" height="8" rx="4" class="fill-border" />
          </g>
        </g>
        <g class="bob late">
          <circle cx="452" cy="452" r="34" class="fill-white stroke-navy" stroke-width="3" />
          <path d="M438 438 l28 28 M466 438 l-28 28" class="stroke-warning" stroke-width="7" stroke-linecap="round" />
        </g>
      </svg>

      @if (roles() || refusedPage()) {
        <dl class="grid grid-cols-1 gap-3 border-t border-border/70 pt-5 text-sm sm:grid-cols-2">
          @if (roles(); as r) {
            <div>
              <dt class="mb-1 text-[13px] text-muted">Your role</dt>
              <dd class="inline-flex rounded-full bg-mint-pale px-2.5 py-0.5 font-semibold text-primary-ink">{{ r }}</dd>
            </div>
          }
          @if (refusedPage(); as p) {
            <div>
              <dt class="mb-1 text-[13px] text-muted">You tried to open</dt>
              <dd class="inline-flex rounded-full bg-sun-soft px-2.5 py-0.5 font-semibold text-sun-ink">{{ p }}</dd>
            </div>
          }
        </dl>
      }
    </app-error-layout>
  `,
})
export class ForbiddenPage {
  /** The refused URL, from the permission guard's ?from= query param. */
  readonly from = input<string>();

  private readonly auth = inject(AuthService);
  protected readonly lastPage = inject(NavigationHistory).lastPage;

  private readonly homeUrl = computed(() => (this.auth.isAuthenticated() ? this.auth.homeUrl() : '/'));
  protected readonly primary = computed<ErrorAction>(() => {
    const back = this.lastPage();
    return back ? { label: 'Go back now', icon: 'arrowLeft', url: back } : { label: 'Go to home now', icon: 'home', url: this.homeUrl() };
  });
  /** Home as a second way out, unless "back" already is home. */
  protected readonly secondary = computed<ErrorAction | null>(() => {
    const back = this.lastPage();
    return back && back !== this.homeUrl() ? { label: 'Go to home', icon: 'home', url: this.homeUrl() } : null;
  });

  protected readonly roles = computed(() => this.auth.user()?.roles.map((r) => r.name).join(', ') || null);
  protected readonly badgeRole = computed(() => {
    const name = this.auth.user()?.roles[0]?.name ?? 'Staff';
    return name.length > 12 ? name.slice(0, 11) + '…' : name;
  });
  /** Menu name of the refused page (longest matching menu path), else the address itself. */
  protected readonly refusedPage = computed(() => {
    const from = this.from()?.split(/[?#]/)[0];
    if (!from) return null;
    const item = [...CLINIC_NAV, ...PLATFORM_NAV]
      .flatMap((g) => g.items)
      .filter((i) => from === i.path || from.startsWith(i.path + '/'))
      .sort((a, b) => b.path.length - a.path.length)[0];
    return item?.label ?? from;
  });
}
