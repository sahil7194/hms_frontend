import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, finalize, map, of, shareReplay, tap, timeout } from 'rxjs';
import { environment } from '../environment';
import { ApiResponse, AuthUser, LoginRequest, LoginResponse, TokenPair } from '../models';

const STORAGE_KEY = 'clinic.session';

interface Session {
  access_token: string;
  refresh_token: string;
  user: AuthUser;
}

/** Why the user was sent back to sign in; shown as a notice on the login page. */
export type SignOutReason = 'expired' | 'password_reset' | 'revoked';

/** First page each role can open, in order of preference. */
const CLINIC_HOMES: [string, string][] = [
  ['queue.view', '/queue'],
  ['appointment.view', '/appointments'],
  ['patient.view', '/patients'],
  ['consultation.view', '/consultations'],
  ['billing.view', '/billing'],
  ['settings.view', '/settings'],
];
const PLATFORM_HOMES: [string, string][] = [
  ['platform.clinic.view', '/platform/clinics'],
  ['platform.invoice.view', '/platform/invoices'],
  ['platform.plan.view', '/platform/plans'],
  ['platform.user.view', '/platform/users'],
  ['platform.lead.view', '/platform/leads'],
  ['platform.campaign.view', '/platform/campaigns'],
];

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly api = environment.apiBaseUrl;

  private readonly session = signal<Session | null>(this.restore());
  /** In-flight refresh, shared by every request that hit TOKEN_EXPIRED at the same time. */
  private refreshing: Observable<string> | null = null;

  readonly user = computed(() => this.session()?.user ?? null);
  readonly accessToken = computed(() => this.session()?.access_token ?? null);
  readonly isAuthenticated = computed(() => this.session() !== null);
  /** Platform (SSS) users have no clinic; they only see /platform/*. */
  readonly isPlatformUser = computed(() => this.isAuthenticated() && this.user()?.clinic === null);
  readonly clinic = computed(() => this.user()?.clinic ?? null);

  login(body: LoginRequest): Observable<AuthUser> {
    return this.http.post<ApiResponse<LoginResponse>>(`${this.api}/auth/login`, body).pipe(
      map((r) => r.data),
      tap(({ access_token, refresh_token, user }) => this.persist({ access_token, refresh_token, user })),
      map((d) => d.user),
    );
  }

  /** §A1.2 — rotates both tokens. Concurrent callers share one request. */
  refresh(): Observable<string> {
    const s = this.session();
    if (!s) throw new Error('no session');
    // Another tab may have rotated the token already; ours would then be refused and sign everyone out.
    const saved = this.restore();
    const refresh_token = saved?.user.id === s.user.id ? saved.refresh_token : s.refresh_token;
    this.refreshing ??= this.http.post<ApiResponse<TokenPair>>(`${this.api}/auth/refresh`, { refresh_token }).pipe(
      map((r) => r.data),
      tap((t) => {
        const cur = this.session();
        if (cur) this.persist({ ...cur, access_token: t.access_token, refresh_token: t.refresh_token });
      }),
      map((t) => t.access_token),
      finalize(() => (this.refreshing = null)),
      shareReplay(1),
    );
    return this.refreshing;
  }

  /** §A1.4 — picks up role / permission / clinic changes made since login. */
  syncMe(): void {
    if (!this.session()) return;
    this.http.get<ApiResponse<AuthUser>>(`${this.api}/auth/me`).subscribe({
      next: (r) => {
        const cur = this.session();
        if (cur) this.persist({ ...cur, user: r.data });
      },
      error: () => {},
    });
  }

  /**
   * §A1.3 — the session stays until the server answers, so an expired access token is refreshed first and the server
   * session really ends. No refresh_token in the body: that refresh rotates it; without one the API ends the current session.
   */
  logout(): void {
    this.http
      .post(`${this.api}/auth/logout`, {})
      .pipe(timeout(3000), catchError(() => of(null)))
      .subscribe(() => {
        this.persist(null);
        this.router.navigateByUrl('/login');
      });
  }

  /** Drop the session locally (token rejected) and send the user to sign in, keeping where they were. */
  clear(reason: SignOutReason = 'expired'): void {
    // Before the first navigation completes router.url is still '/'.
    const returnUrl = this.router.navigated ? this.router.url : location.pathname + location.search;
    this.persist(null);
    const keep = returnUrl && returnUrl !== '/' && !returnUrl.startsWith('/login') ? { returnUrl } : {};
    this.router.navigate(['/login'], { queryParams: { ...keep, reason } });
  }

  hasPermission(code: string | string[]): boolean {
    const perms = this.user()?.permissions ?? [];
    return (Array.isArray(code) ? code : [code]).some((c) => perms.includes(c));
  }

  /** Where a user goes right after login: the first page their role can open. */
  homeUrl(): string {
    // Nurses (vitals without consulting) start at the vitals station.
    if (!this.isPlatformUser() && this.hasPermission('vitals.record') && !this.hasPermission('consultation.create')) return '/vitals';
    const homes = this.isPlatformUser() ? PLATFORM_HOMES : CLINIC_HOMES;
    return homes.find(([perm]) => this.hasPermission(perm))?.[1] ?? (this.isPlatformUser() ? '/platform/account' : '/dashboard');
  }

  private persist(s: Session | null): void {
    this.session.set(s);
    if (s) localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    else localStorage.removeItem(STORAGE_KEY);
  }

  private restore(): Session | null {
    try {
      const s = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Session | null;
      // Sessions saved before the contract-v3 user shape had `full_name` and string roles.
      return s && typeof s.user?.name === 'string' ? s : null;
    } catch {
      return null;
    }
  }
}
