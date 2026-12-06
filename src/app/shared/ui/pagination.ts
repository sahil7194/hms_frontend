import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { PageMeta } from '../../core/models';

/** Footer for paginated tables: "Showing 1–20 of 134" + Previous/Next. */
@Component({
  selector: 'app-pagination',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex items-center justify-between border-t border-border px-4 py-3 text-[13px] text-muted' },
  template: `
    <span>{{ range() }}</span>
    @if ((meta()?.total_pages ?? 1) > 1) {
      <span class="flex gap-2">
        <button type="button" class="btn-outline h-8" [disabled]="(meta()?.page ?? 1) <= 1" (click)="page.emit((meta()?.page ?? 1) - 1)">Previous</button>
        <button type="button" class="btn-outline h-8" [disabled]="(meta()?.page ?? 1) >= (meta()?.total_pages ?? 1)" (click)="page.emit((meta()?.page ?? 1) + 1)">Next</button>
      </span>
    }
  `,
})
export class Pagination {
  readonly meta = input<PageMeta | null | undefined>();
  readonly noun = input('records');
  readonly page = output<number>();
  protected readonly range = computed(() => {
    const m = this.meta();
    if (!m || !m.total) return `No ${this.noun()}`;
    const from = (m.page - 1) * m.per_page + 1;
    return `Showing ${from}–${Math.min(m.page * m.per_page, m.total)} of ${m.total}`;
  });
}
