import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, computed, inject, signal } from '@angular/core';
import { QueueService } from '../../../core/api/queue.service';
import { AuthService } from '../../../core/auth/auth.service';
import { QueueDisplay, QueueDisplayPanel } from '../../../core/models';
import { apiErrorMessage } from '../../../core/api/api-error';

const REFRESH_MS = 5_000;

/**
 * /display/queue — waiting-room TV (board C-QueueDisplay, §C5.8 GET /queue/display).
 * No app shell; opened full screen on a TV browser signed in as a front-desk user.
 * A newly called token flashes and, with sound on, chimes and is read out.
 */
@Component({
  selector: 'app-queue-display',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-h-dvh bg-[#0B1220] text-white' },
  template: `
    <div class="flex min-h-dvh flex-col gap-[2vh] p-[2.5vh_2.5vw]">
      <header class="flex items-center gap-[1.5vw]">
        <div class="grid size-[6vh] place-items-center rounded-xl bg-[#0F766E] text-[2.4vh] font-bold">{{ initials() }}</div>
        <div class="flex-1">
          <h1 class="text-[3.4vh] leading-tight font-semibold">{{ clinicName() }}</h1>
          <p class="text-[2vh] text-slate-400">Please wait for your token number to be called</p>
        </div>
        <div class="text-right">
          <div class="text-[4.6vh] leading-none font-semibold tabular-nums">{{ clock() }}</div>
          <div class="mt-1 text-[1.9vh] text-slate-400">{{ dateLabel() }}</div>
        </div>
      </header>

      @if (error(); as msg) {
        <p role="alert" class="rounded-lg bg-red-900/60 px-4 py-2 text-[2vh]">{{ msg }} · retrying…</p>
      }

      <main class="grid flex-1 gap-[1.6vh_1.2vw]" [class]="columns()">
        @for (p of panels(); track p.doctor.id) {
          <section class="flex min-h-0 flex-col overflow-hidden rounded-2xl bg-[#111A2E] ring-1 ring-white/5"
            [class]="flashing() === p.doctor.id ? 'animate-[pulse_1s_ease-in-out_3] ring-4 ring-amber-300' : ''">
            <div class="flex items-baseline justify-between gap-3 border-b border-white/10 px-[1.4vw] py-[1.4vh]">
              <h2 class="truncate text-[2.8vh] font-semibold">{{ p.doctor.name }}</h2>
              <span class="shrink-0 text-[1.9vh] text-slate-400">{{ p.doctor.specialization }}</span>
            </div>

            @if (p.on_leave) {
              <div class="grid flex-1 place-items-center px-4 text-center text-[3vh] text-slate-400">On leave today</div>
            } @else {
              <div class="flex flex-1 flex-wrap items-center gap-[1.4vw] px-[1.4vw] py-[2vh]">
                @if (p.current; as c) {
                  <div class="grid min-w-[22vh] place-items-center rounded-xl px-[1vw] py-[1.5vh]"
                    [class]="c.status === 'called' ? 'bg-amber-300 text-[#1F1300]' : 'bg-[#0F766E]'">
                    <span class="text-[1.8vh] font-semibold tracking-[0.12em] uppercase">Token</span>
                    <span class="text-[11vh] leading-none font-bold tabular-nums">{{ c.token_number }}</span>
                  </div>
                  <div class="min-w-0">
                    <p class="text-[2.2vh] font-semibold tracking-[0.06em] uppercase" [class]="c.status === 'called' ? 'text-amber-300' : 'text-teal-300'">
                      {{ c.status === 'called' ? 'Please go in' : 'In consultation' }}
                    </p>
                    <p class="truncate text-[3.6vh] font-semibold">{{ c.patient_name }}</p>
                  </div>
                } @else {
                  <p class="text-[3vh] text-slate-400">{{ p.waiting ? 'Calling shortly' : 'No one waiting' }}</p>
                }
              </div>

              <div class="flex flex-wrap items-center gap-[0.8vw] border-t border-white/10 px-[1.4vw] py-[1.4vh]">
                <span class="mr-1 text-[1.9vh] font-semibold tracking-[0.08em] text-slate-400 uppercase">Next</span>
                @for (n of p.next; track n.token_number) {
                  <span class="rounded-lg bg-white/10 px-[0.9vw] py-[0.6vh] text-[3vh] font-semibold tabular-nums">
                    {{ n.token_number }}@if (n.priority > 0) { <span class="ml-1 align-middle text-[1.5vh] text-amber-300">●</span> }
                  </span>
                } @empty {
                  <span class="text-[2.2vh] text-slate-500">—</span>
                }
                <span class="ml-auto text-[1.9vh] text-slate-400">{{ p.waiting }} waiting</span>
              </div>
            }
          </section>
        } @empty {
          <p class="col-span-full grid place-items-center text-[3vh] text-slate-400">{{ loaded() ? 'No doctors are seeing patients today.' : 'Loading…' }}</p>
        }
      </main>

      <footer class="flex items-center gap-3 text-[1.7vh] text-slate-500">
        <span><span class="text-amber-300">●</span> priority patient</span>
        <span class="flex-1"></span>
        <button type="button" class="rounded-md px-3 py-1.5 ring-1 ring-white/15 hover:bg-white/10" (click)="toggleSound()">
          Sound {{ sound() ? 'on' : 'off' }}
        </button>
        <button type="button" class="rounded-md px-3 py-1.5 ring-1 ring-white/15 hover:bg-white/10" (click)="fullscreen()">Full screen</button>
      </footer>
    </div>
  `,
})
export class QueueDisplayPage {
  private readonly api = inject(QueueService);
  private readonly auth = inject(AuthService);

  protected readonly data = signal<QueueDisplay | null>(null);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly now = signal(new Date());
  protected readonly flashing = signal<number | null>(null);
  protected readonly sound = signal(localStorage.getItem('display.sound') === '1');

  protected readonly panels = computed(() => this.data()?.panels ?? []);
  protected readonly clinicName = computed(() => this.auth.user()?.clinic?.name ?? 'Clinic');
  protected readonly initials = computed(() => this.clinicName().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase());
  protected readonly clock = computed(() => this.now().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }));
  protected readonly dateLabel = computed(() => this.now().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }));
  /** Landscape TV: 1 doctor = full width, 2–4 = two columns, more = three. Portrait screen: one column. */
  protected readonly columns = computed(() => {
    const n = this.panels().length;
    return n <= 1 ? 'grid-cols-1' : n <= 4 ? 'grid-cols-1 landscape:grid-cols-2' : 'grid-cols-1 landscape:grid-cols-3';
  });

  /** doctor id → "token:status" last seen, to spot a fresh call. */
  private seen = new Map<number, string>();

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.load();
      const poll = setInterval(() => this.load(), REFRESH_MS);
      const tick = setInterval(() => this.now.set(new Date()), 15_000);
      destroyRef.onDestroy(() => {
        clearInterval(poll);
        clearInterval(tick);
      });
    });
  }

  private load(): void {
    this.api.display().subscribe({
      next: (d) => {
        const first = !this.loaded();
        this.data.set(d);
        this.loaded.set(true);
        this.error.set(null);
        for (const p of d.panels) this.check(p, first);
      },
      error: (e) => this.error.set(apiErrorMessage(e)),
    });
  }

  private check(p: QueueDisplayPanel, first: boolean): void {
    const key = p.current ? `${p.current.token_number}:${p.current.status}` : '';
    const before = this.seen.get(p.doctor.id);
    this.seen.set(p.doctor.id, key);
    if (first || !p.current || p.current.status !== 'called' || before === key) return;
    this.flashing.set(p.doctor.id);
    setTimeout(() => this.flashing.set(null), 3200);
    if (this.sound()) this.announce(p);
  }

  private announce(p: QueueDisplayPanel): void {
    try {
      const ctx = new AudioContext();
      [880, 660].forEach((f, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = f;
        g.gain.setValueAtTime(0.25, ctx.currentTime + i * 0.35);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.35 + 0.3);
        o.connect(g).connect(ctx.destination);
        o.start(ctx.currentTime + i * 0.35);
        o.stop(ctx.currentTime + i * 0.35 + 0.32);
      });
      const u = new SpeechSynthesisUtterance(`Token number ${p.current!.token_number}, please go to ${p.doctor.name}`);
      u.lang = 'en-IN';
      setTimeout(() => speechSynthesis.speak(u), 800);
    } catch {
      /* no audio on this device */
    }
  }

  protected toggleSound(): void {
    this.sound.update((v) => !v);
    localStorage.setItem('display.sound', this.sound() ? '1' : '0');
  }

  protected fullscreen(): void {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.();
  }
}
