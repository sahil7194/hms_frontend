import { ChangeDetectionStrategy, Component, ElementRef, effect, input, output, viewChild } from '@angular/core';
import { Icon } from './icon';

/**
 * Dialog on the native <dialog> element (focus trap, Esc, backdrop for free).
 * Desktop: centred card. Mobile (<640px): bottom sheet.
 *
 * <app-modal [open]="show()" title="Walk-in token" (closed)="show.set(false)">
 *   …body…
 *   <ng-container footer><button class="btn-primary">Save</button></ng-container>
 * </app-modal>
 */
@Component({
  selector: 'app-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <dialog #dlg (close)="closed.emit()" (click)="onBackdrop($event)" [attr.aria-labelledby]="'modal-title'"
      class="m-0 mt-auto max-h-[92dvh] w-full max-w-none rounded-t-xl border border-border bg-surface p-0 text-ink shadow-xl backdrop:bg-slate-900/40 sm:m-auto sm:rounded-lg"
      [style.max-width.px]="width() ?? (wide() ? 720 : 520)">
      <div class="flex max-h-[92dvh] flex-col">
        <header class="flex items-start gap-3 border-b border-border px-5 py-4">
          <div class="flex-1">
            <h2 id="modal-title" class="text-base font-semibold">{{ title() }}</h2>
            @if (subtitle()) { <p class="mt-0.5 text-[13px] text-muted">{{ subtitle() }}</p> }
          </div>
          <button type="button" class="btn-ghost -mt-1 -mr-2 size-8 p-0" aria-label="Close" (click)="dlg.close()">
            <app-icon name="x" />
          </button>
        </header>
        <div class="flex-1 overflow-y-auto px-5 py-4"><ng-content /></div>
        <footer class="flex justify-end gap-2 border-t border-border px-5 py-3 empty:hidden"><ng-content select="[footer]" /></footer>
      </div>
    </dialog>
  `,
})
export class Modal {
  readonly open = input(false);
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
  readonly wide = input(false);
  /** Max width in px, when neither default fits. */
  readonly width = input<number>();
  readonly closed = output<void>();

  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');

  constructor() {
    effect(() => {
      const el = this.dlg().nativeElement;
      if (this.open() && !el.open) el.showModal();
      if (!this.open() && el.open) el.close();
    });
  }

  protected onBackdrop(e: MouseEvent): void {
    if (e.target === this.dlg().nativeElement) this.dlg().nativeElement.close();
  }
}
