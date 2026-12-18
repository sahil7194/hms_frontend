import { Injectable, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

/** Error pages are never a place to send someone "back" to. */
const ERROR_PAGE = /^\/(forbidden|not-found|status\/)/;

/** Remembers the last real page the user opened in this tab, for "go back" on error pages. */
@Injectable({ providedIn: 'root' })
export class NavigationHistory {
  /** null when the user arrived straight on an error page (no earlier page in the app). */
  readonly lastPage = signal<string | null>(null);

  constructor() {
    inject(Router)
      .events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => {
        if (!ERROR_PAGE.test(e.urlAfterRedirects)) this.lastPage.set(e.urlAfterRedirects);
      });
  }
}
