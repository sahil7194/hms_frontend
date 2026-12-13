import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Logo } from '../../shared/ui/logo';

/** Centered card used by the recovery screens (forgot / reset password, system states). */
@Component({
  selector: 'app-auth-frame',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Logo],
  template: `
    <div class="flex min-h-dvh flex-col items-center bg-bg px-4 py-10 sm:justify-center">
      <a routerLink="/" aria-label="AarogyaBuddy home" class="mb-6"><app-logo [size]="34" /></a>
      <main class="w-full max-w-[420px] rounded-xl border border-border bg-surface p-6 shadow-sm sm:p-8">
        <ng-content />
      </main>
    </div>
  `,
})
export class AuthFrame {}
