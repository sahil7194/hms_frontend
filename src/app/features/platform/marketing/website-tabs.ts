import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';

/** Phones only: the bottom bar has room for Leads, so Campaigns is reached from here. */
@Component({
  selector: 'app-website-tabs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive],
  host: { class: 'md:hidden', '[class.hidden]': '!both' },
  template: `
    <nav aria-label="Website" class="flex rounded-[10px] bg-slate-200/70 p-[3px]">
      @for (t of tabs; track t.path) {
        <a [routerLink]="t.path" routerLinkActive #rla="routerLinkActive" [attr.aria-current]="rla.isActive ? 'page' : null"
          class="flex h-11 flex-1 items-center justify-center rounded-md font-semibold" [class]="rla.isActive ? 'bg-surface text-ink' : 'text-muted'">{{ t.label }}</a>
      }
    </nav>
  `,
})
export class WebsiteTabs {
  private readonly auth = inject(AuthService);
  protected readonly both = this.auth.hasPermission('platform.lead.view') && this.auth.hasPermission('platform.campaign.view');
  protected readonly tabs = [
    { path: '/platform/leads', label: 'Leads' },
    { path: '/platform/campaigns', label: 'Campaigns' },
  ];
}
