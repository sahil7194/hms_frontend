import { Injectable, inject, signal } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { PlatformMarketingService } from './platform-marketing.service';

/** How many website leads nobody has contacted yet, for the menu. */
@Injectable({ providedIn: 'root' })
export class NewLeadsService {
  private readonly api = inject(PlatformMarketingService);
  private readonly auth = inject(AuthService);
  readonly count = signal(0);

  refresh(): void {
    if (!this.auth.hasPermission('platform.lead.view')) return this.count.set(0);
    this.api.leadSummary().subscribe({ next: (s) => this.count.set(s.new), error: () => {} });
  }
}
