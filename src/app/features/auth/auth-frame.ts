import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Icon } from '../../shared/ui/icon';

/** Centered card used by the recovery screens (forgot / reset password, system states). */
@Component({
  selector: 'app-auth-frame',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <div class="flex min-h-dvh flex-col items-center bg-bg px-4 py-10 sm:justify-center">
      <div class="mb-6 flex items-center gap-2.5">
        <span class="inline-flex size-9 items-center justify-center rounded-[10px] bg-primary text-white"><app-icon name="plus" [size]="20" [stroke]="2.2" /></span>
        <span class="text-lg font-bold">Clinic</span>
      </div>
      <main class="w-full max-w-[420px] rounded-xl border border-border bg-surface p-6 shadow-sm sm:p-8">
        <ng-content />
      </main>
    </div>
  `,
})
export class AuthFrame {}
