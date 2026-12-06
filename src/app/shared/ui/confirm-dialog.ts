import { ChangeDetectionStrategy, Component, effect, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Modal } from './modal';

/**
 * Confirm an action, optionally asking for a reason (suspend clinic, refund payment…).
 * <app-confirm-dialog [open]="x()" title="Suspend Sunrise?" message="…" confirmLabel="Suspend" [askReason]="true" (confirmed)="go($event)" (closed)="x.set(false)" />
 */
@Component({
  selector: 'app-confirm-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Modal],
  template: `
    <app-modal [open]="open()" [title]="title()" (closed)="closed.emit()">
      @if (message()) { <p class="text-sm text-muted">{{ message() }}</p> }
      @if (askReason()) {
        <div class="mt-4">
          <label for="confirm-reason" class="label">Reason</label>
          <textarea id="confirm-reason" rows="3" class="input h-auto py-2" [ngModel]="reason()" (ngModelChange)="reason.set($event); touched.set(true)"
            [attr.aria-invalid]="touched() && !reason().trim()" [placeholder]="reasonPlaceholder()"></textarea>
          @if (touched() && !reason().trim()) { <p class="mt-1.5 text-[13px] text-danger">Enter a reason.</p> }
        </div>
      }
      <div class="mt-5 flex justify-end gap-2">
        <button type="button" class="btn-outline" (click)="closed.emit()">{{ cancelLabel() }}</button>
        <button type="button" [class]="danger() ? 'btn-danger' : 'btn-primary'" [disabled]="busy()" (click)="confirm()">
          {{ busy() ? 'Working…' : confirmLabel() }}
        </button>
      </div>
    </app-modal>
  `,
})
export class ConfirmDialog {
  readonly open = input(false);
  readonly title = input.required<string>();
  readonly message = input('');
  readonly confirmLabel = input('Confirm');
  readonly cancelLabel = input('Cancel');
  readonly danger = input(false);
  readonly askReason = input(false);
  readonly reasonPlaceholder = input('');
  readonly busy = input(false);
  readonly confirmed = output<string>();
  readonly closed = output<void>();

  protected readonly reason = signal('');
  protected readonly touched = signal(false);

  constructor() {
    effect(() => {
      if (this.open()) {
        this.reason.set('');
        this.touched.set(false);
      }
    });
  }

  protected confirm(): void {
    if (this.askReason() && !this.reason().trim()) {
      this.touched.set(true);
      return;
    }
    this.confirmed.emit(this.reason().trim());
  }
}
