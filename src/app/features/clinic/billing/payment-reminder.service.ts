import { Injectable, effect, inject } from '@angular/core';
import { Observable, catchError, map, of, tap, timeout } from 'rxjs';
import { BillingService } from '../../../core/api/billing.service';
import { AuthService } from '../../../core/auth/auth.service';
import { todayDmy } from '../../../shared/util/format';
import { DueInvoice, dueInvoices } from './payment-status';

const STORAGE_KEY = 'clinic.payment-reminder';

/** The last reminder this user saw. */
interface Seen {
  user: number;
  day: string;
  overdue: boolean;
}

/**
 * Decides when the reminder page interrupts: once a day while an invoice is unpaid, and again at every
 * sign-in once one is overdue. It must never keep anyone out, so a slow or failed check counts as "no".
 */
@Injectable({ providedIn: 'root' })
export class PaymentReminderService {
  private readonly api = inject(BillingService);
  private readonly auth = inject(AuthService);

  /** Where the user was going when the reminder stepped in. */
  private next: string | null = null;
  /** One check per sign-in; coming back from print or the queue display doesn't ask again. */
  private checked = false;

  constructor() {
    effect(() => {
      if (this.auth.isAuthenticated()) return;
      this.checked = false;
      this.next = null;
      if (this.seen()?.overdue) localStorage.removeItem(STORAGE_KEY);
    });
  }

  /** Should the reminder be shown before `url`? Remembers that it was. */
  shouldShow(url: string): Observable<boolean> {
    const user = this.auth.user();
    // Someone opening an invoice or the payments page is already there; /billing itself is the accounts role's home.
    if (this.checked || !user || !this.auth.hasPermission('billing.view') || url.startsWith('/billing/')) return of(false);
    const seen = this.seen();
    if (seen?.user === user.id && seen.day === todayDmy()) return of(false);

    return this.due().pipe(
      timeout(3000),
      catchError(() => of<DueInvoice[]>([])),
      tap(() => (this.checked = true)),
      map((due) => {
        if (!due.length) return false;
        this.next = url;
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ user: user.id, day: todayDmy(), overdue: due[0].overdue } satisfies Seen));
        return true;
      }),
    );
  }

  due(): Observable<DueInvoice[]> {
    return this.api.invoices().pipe(map(dueInvoices));
  }

  continueUrl(): string {
    return this.next ?? this.auth.homeUrl();
  }

  private seen(): Seen | null {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Seen | null;
    } catch {
      return null;
    }
  }
}
