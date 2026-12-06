import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from './icon';

/**
 * Page title row. Actions go in the default slot:
 * <app-page-header title="Patients" subtitle="…"><button class="btn-primary">New</button></app-page-header>
 */
@Component({
  selector: 'app-page-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon],
  host: { class: 'block' },
  template: `
    @if (backLink()) {
      <a [routerLink]="backLink()" class="mb-2 inline-flex items-center gap-1 text-[13px] font-medium text-muted hover:text-ink">
        <app-icon name="chevronRight" [size]="14" class="rotate-180" />{{ backLabel() }}
      </a>
    }
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div class="flex min-w-0 flex-col gap-1">
        <h1 class="text-2xl font-semibold tracking-[-0.01em]">{{ title() }}</h1>
        @if (subtitle()) { <p class="text-sm text-muted">{{ subtitle() }}</p> }
      </div>
      <div class="flex flex-wrap items-center gap-2"><ng-content /></div>
    </div>
  `,
})
export class PageHeader {
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
  readonly backLink = input<string | unknown[]>();
  readonly backLabel = input('Back');
}
