import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { Icon } from '../../shared/ui/icon';

@Component({
  selector: 'app-forbidden',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon],
  template: `
    <div class="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      <span class="inline-flex size-12 items-center justify-center rounded-full bg-red-50 text-danger"><app-icon name="lock" [size]="22" /></span>
      <h1 class="text-xl font-semibold">You don't have access to this page</h1>
      <p class="max-w-sm text-sm text-muted">Ask your admin to add the permission to your role.</p>
      <a [routerLink]="auth.homeUrl()" class="btn-primary mt-2">Go to home</a>
    </div>
  `,
})
export class ForbiddenPage {
  protected readonly auth = inject(AuthService);
}
