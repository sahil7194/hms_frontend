import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from '@angular/core';
import { apiErrorMessage } from '../../core/api/api-error';
import { Icon } from './icon';

interface Toast {
  id: number;
  kind: 'ok' | 'error';
  text: string;
}

/** `inject(ToastService).ok('Saved')` / `.error(err)` — rendered by <app-toaster> in the shell. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly items = signal<Toast[]>([]);
  private seq = 0;

  ok(text: string): void {
    this.push('ok', text, 3000);
  }

  /** Pass a string or any HTTP error (contract message is extracted). */
  error(err: unknown): void {
    this.push('error', typeof err === 'string' ? err : apiErrorMessage(err), 5000);
  }

  dismiss(id: number): void {
    this.items.update((l) => l.filter((t) => t.id !== id));
  }

  private push(kind: Toast['kind'], text: string, ms: number): void {
    const id = ++this.seq;
    this.items.update((l) => [...l.slice(-2), { id, kind, text }]);
    setTimeout(() => this.dismiss(id), ms);
  }
}

@Component({
  selector: 'app-toaster',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <div class="pointer-events-none fixed right-4 bottom-20 z-50 flex flex-col items-end gap-2 md:bottom-6" aria-live="polite">
      @for (t of toasts.items(); track t.id) {
        <div role="status" class="pointer-events-auto flex max-w-sm items-center gap-2 rounded-md px-4 py-3 text-sm text-white shadow-lg"
          [class]="t.kind === 'error' ? 'bg-danger' : 'bg-ink'">
          <app-icon [name]="t.kind === 'error' ? 'alert' : 'check'" />
          <span class="flex-1">{{ t.text }}</span>
          <button type="button" class="opacity-70 hover:opacity-100" aria-label="Dismiss" (click)="toasts.dismiss(t.id)"><app-icon name="x" [size]="14" /></button>
        </div>
      }
    </div>
  `,
})
export class Toaster {
  protected readonly toasts = inject(ToastService);
}
