import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { Icon, IconName } from '../../shared/ui/icon';
import { AuthFrame } from '../auth/auth-frame';

type State = 'plan-expired' | 'clinic-suspended' | 'not-found';

/** Board SystemStates: full-page 402 / 403 CLINIC_SUSPENDED / 404. Route: /status/:state */
@Component({
  selector: 'app-system-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, AuthFrame],
  template: `
    <app-auth-frame>
      @let v = view();
      <div class="flex flex-col items-center gap-4 text-center">
        <span class="inline-flex size-12 items-center justify-center rounded-full" [class]="v.tone">
          <app-icon [name]="v.icon" [size]="22" />
        </span>
        <p class="font-mono text-[11px] tracking-[0.06em] text-muted uppercase">{{ v.code }}</p>
        <div class="flex flex-col gap-1.5">
          <h1 class="text-xl font-bold">{{ v.title }}</h1>
          <p class="text-sm text-muted">{{ v.body }}</p>
        </div>
        @if (v.cta; as c) { <a [routerLink]="c.link" class="btn-primary h-11 w-full text-[15px]">{{ c.label }}</a> }
        @if (auth.isAuthenticated()) {
          <button type="button" class="text-sm font-semibold text-primary hover:text-primary-hover" (click)="auth.logout()">Sign out</button>
        } @else {
          <a routerLink="/login" class="text-sm font-semibold text-primary hover:text-primary-hover">Back to sign in</a>
        }
      </div>
    </app-auth-frame>
  `,
})
export class SystemStatePage {
  readonly state = input<State>('not-found');
  protected readonly auth = inject(AuthService);

  protected readonly view = computed<{ code: string; icon: IconName; tone: string; title: string; body: string; cta: { label: string; link: string } | null }>(() => {
    const clinic = this.auth.clinic()?.name ?? 'your clinic';
    switch (this.state()) {
      case 'plan-expired':
        return {
          code: '402 SUBSCRIPTION_EXPIRED', icon: 'billing', tone: 'bg-amber-50 text-warning', title: 'Your plan has expired',
          body: 'Patient records are safe. The clinic can’t be used until the subscription is renewed – your clinic admin or the platform team can renew it.',
          cta: this.auth.hasPermission('billing.view') ? { label: 'View billing', link: '/billing' } : null,
        };
      case 'clinic-suspended':
        return {
          code: '403 CLINIC_SUSPENDED', icon: 'lock', tone: 'bg-amber-50 text-warning', title: 'Clinic suspended',
          body: `Access to ${clinic} is paused by the platform. Your clinic admin has the details.`, cta: null,
        };
      default:
        return {
          code: '404 NOT_FOUND', icon: 'search', tone: 'bg-bg text-muted ring-1 ring-border', title: 'Page not found',
          body: 'It may have been deleted or the link is wrong.',
          cta: { label: 'Go to home', link: this.auth.isAuthenticated() ? this.auth.homeUrl() : '/login' },
        };
    }
  });
}
