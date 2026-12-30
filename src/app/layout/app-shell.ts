import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { NewLeadsService } from '../core/api/new-leads.service';
import { AuthService } from '../core/auth/auth.service';
import { Icon } from '../shared/ui/icon';
import { NavGroup } from './nav';

/**
 * One responsive shell for both scopes:
 *  - ≥1024px: 256px sidebar (white for clinic, dark for platform)
 *  - 768–1023px: 72px icon rail
 *  - <768px: top bar + bottom tab bar
 */
@Component({
  selector: 'app-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon],
  host: { class: 'block min-h-dvh' },
  templateUrl: './app-shell.html',
})
export class AppShell {
  readonly variant = input.required<'clinic' | 'platform'>();
  readonly nav = input.required<NavGroup[]>();

  protected readonly auth = inject(AuthService);
  protected readonly newLeads = inject(NewLeadsService);
  protected readonly dark = computed(() => this.variant() === 'platform');

  protected readonly groups = computed(() =>
    this.nav()
      .map((g) => ({ ...g, items: g.items.filter((i) => !i.permission || this.auth.hasPermission(i.permission)) }))
      .filter((g) => g.items.length),
  );
  protected readonly mobileItems = computed(() => this.groups().flatMap((g) => g.items).filter((i) => i.mobile).slice(0, 5));

  /** My account lives inside each shell. */
  protected readonly accountUrl = computed(() => (this.dark() ? '/platform/account' : '/account'));

  constructor() {
    effect(() => {
      if (this.dark()) this.newLeads.refresh();
    });
  }

  protected readonly initials = computed(() =>
    (this.auth.user()?.name ?? '')
      .replace(/^Dr\.?\s+/, '')
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase(),
  );
  protected readonly roleLabel = computed(() => {
    const roles = (this.auth.user()?.roles ?? []).map((r) => r.name).join(' · ');
    return this.dark() ? `SSS · ${roles}` : roles;
  });
}
