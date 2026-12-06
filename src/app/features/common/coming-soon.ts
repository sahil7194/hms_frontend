import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Placeholder for screens designed on the canvas but not coded yet. */
@Component({
  selector: 'app-coming-soon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="p-4 md:px-8 md:py-7">
      <h1 class="text-2xl font-semibold">{{ title() }}</h1>
      <div class="card mt-5 flex flex-col items-center gap-2 px-6 py-16 text-center">
        <p class="text-base font-semibold">Screen not built yet</p>
        <p class="max-w-md text-sm text-muted">The design for this screen is on the canvas. It will be wired to the API next.</p>
      </div>
    </div>
  `,
})
export class ComingSoonPage {
  readonly title = input('Coming soon');
}
