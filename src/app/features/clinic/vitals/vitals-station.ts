import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { apiErrorMessage } from '../../../core/api/api-error';
import { ConsultationsService } from '../../../core/api/consultations.service';
import { QueueService } from '../../../core/api/queue.service';
import { ApiError, Consultation, QueueToken, VitalsInput } from '../../../core/models';
import { Icon } from '../../../shared/ui/icon';
import { ToastService } from '../../../shared/ui/toast';
import { timeOf, todayDmy } from '../../../shared/util/format';

type Key = keyof VitalsInput;
interface Field {
  key: Key;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  /** Normal range shown as a hint; outside it the tile turns red. */
  normal: [number, number] | null;
  decimal: boolean;
}

const FIELDS: Field[] = [
  { key: 'temperature_c', label: 'Temperature', unit: '°C', min: 30, max: 45, step: 0.1, normal: [35, 37.4], decimal: true },
  { key: 'pulse_bpm', label: 'Pulse', unit: 'bpm', min: 20, max: 250, step: 1, normal: [50, 100], decimal: false },
  { key: 'spo2_percent', label: 'SpO₂', unit: '%', min: 0, max: 100, step: 1, normal: [94, 100], decimal: false },
  { key: 'respiratory_rate', label: 'Resp. rate', unit: '/min', min: 4, max: 80, step: 1, normal: [10, 24], decimal: false },
  { key: 'weight_kg', label: 'Weight', unit: 'kg', min: 0.5, max: 350, step: 0.1, normal: null, decimal: true },
  { key: 'height_cm', label: 'Height', unit: 'cm', min: 30, max: 250, step: 0.5, normal: null, decimal: true },
];
const EMPTY: VitalsInput = {
  height_cm: null, weight_kg: null, temperature_c: null, pulse_bpm: null, bp_systolic: null, bp_diastolic: null, spo2_percent: null, respiratory_rate: null,
};
const REFRESH_MS = 15_000;

/**
 * /vitals — nurse station, built for a tablet (board C-TabletVitals).
 * Left: today's open visits (draft consultations, §C6.9) and who is still waiting for the doctor.
 * Right: large-touch vitals form → PUT /consultations/{id}/vitals (§C6.4, perm vitals.record, draft only).
 */
@Component({
  selector: 'app-vitals-station',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Icon],
  template: `
    <div class="flex xl:h-dvh xl:min-h-[560px]">
      <!-- Patient list -->
      <aside class="w-full shrink-0 flex-col border-r border-border bg-surface xl:w-[360px]" [class]="sel() ? 'hidden xl:flex' : 'flex'">
        <div class="border-b border-border px-5 py-4">
          <h1 class="text-xl font-semibold">Vitals</h1>
          <p class="text-[13px] text-muted">Today · refreshes every 15 s</p>
          <div class="mt-3 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 text-sm font-medium" role="tablist">
            <button type="button" role="tab" class="h-9 rounded-md" [attr.aria-selected]="tab() === 'todo'" [class]="tab() === 'todo' ? 'bg-surface shadow-sm' : 'text-muted'" (click)="tab.set('todo')">
              To do · {{ todo().length }}
            </button>
            <button type="button" role="tab" class="h-9 rounded-md" [attr.aria-selected]="tab() === 'done'" [class]="tab() === 'done' ? 'bg-surface shadow-sm' : 'text-muted'" (click)="tab.set('done')">
              Recorded · {{ done().length }}
            </button>
          </div>
        </div>

        <ul class="flex-1 divide-y divide-slate-100 overflow-y-auto">
          @for (c of (tab() === 'todo' ? todo() : done()); track c.id) {
            <li>
              <button type="button" class="flex w-full items-center gap-3.5 px-5 py-4 text-left active:bg-slate-100" (click)="pick(c)"
                [class]="sel()?.id === c.id ? 'bg-primary-soft' : 'hover:bg-slate-50'">
                <span class="grid size-12 shrink-0 place-items-center rounded-lg bg-slate-100 text-lg font-bold tabular-nums">{{ c.queue_token?.token_number ?? '–' }}</span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-base font-semibold">{{ c.patient.full_name }}</span>
                  <span class="block truncate text-[13px] text-muted">{{ c.patient.age_years }} y · {{ gender(c) }} · {{ c.doctor.name }}</span>
                </span>
                @if (c.vitals) { <span class="text-[12px] text-green-700">{{ time(c.vitals.recorded_at) }}</span> }
                <app-icon name="chevronRight" class="text-slate-400" />
              </button>
            </li>
          } @empty {
            <li class="px-5 py-10 text-center text-sm text-muted">
              {{ loading() ? 'Loading…' : tab() === 'todo' ? 'Nobody needs vitals right now.' : 'No vitals recorded yet today.' }}
            </li>
          }
        </ul>

        @if (waiting().length) {
          <div class="border-t border-border bg-slate-50 px-5 py-3">
            <p class="text-xs font-semibold tracking-[0.06em] text-muted uppercase">Waiting for the doctor · {{ waiting().length }}</p>
            <p class="mt-1 text-[13px] text-muted">Vitals open once the doctor starts the visit.</p>
            <div class="mt-2 flex flex-wrap gap-1.5">
              @for (t of waiting().slice(0, 12); track t.id) {
                <span class="rounded-md bg-surface px-2 py-1 text-[13px] ring-1 ring-border"><b class="tabular-nums">#{{ t.token_number }}</b> {{ first(t.patient.full_name) }}</span>
              }
            </div>
          </div>
        }
      </aside>

      <!-- Form -->
      <section class="min-w-0 flex-1 flex-col overflow-y-auto bg-bg" [class]="sel() ? 'flex' : 'hidden xl:flex'">
        @if (sel(); as c) {
          <header class="sticky top-14 z-10 flex items-center gap-3 md:top-0 border-b border-border bg-surface px-5 py-3.5 md:px-8">
            <button type="button" class="btn-ghost size-11 p-0 xl:hidden" aria-label="Back to list" (click)="sel.set(null)"><app-icon name="arrowLeft" /></button>
            <span class="grid size-12 place-items-center rounded-lg bg-primary text-lg font-bold text-white tabular-nums">{{ c.queue_token?.token_number ?? '–' }}</span>
            <div class="min-w-0 flex-1">
              <h2 class="truncate text-xl font-semibold">{{ c.patient.full_name }}</h2>
              <p class="text-[13px] text-muted">{{ c.patient.patient_code }} · {{ c.patient.age_years }} y · {{ gender(c) }} · {{ c.doctor.name }}</p>
            </div>
            @if (c.vitals) { <span class="hidden text-right text-[13px] text-muted sm:block">Last saved {{ time(c.vitals.recorded_at) }} by {{ c.vitals.recorded_by.name }}</span> }
          </header>

          <div class="flex flex-col gap-5 p-5 md:p-8">
            @if (c.patient.allergies) {
              <div class="flex items-center gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[15px] text-red-800">
                <app-icon name="alert" /><span><b>Allergies:</b> {{ c.patient.allergies }}</span>
              </div>
            }
            @if (formError(); as msg) {
              <div role="alert" class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{{ msg }}</div>
            }

            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3">
              <!-- BP as one tile -->
              <div class="card flex flex-col gap-2 p-4 sm:col-span-2 2xl:col-span-1" [class]="bpBad() ? 'border-red-300 bg-red-50/40' : ''">
                <div class="flex flex-wrap items-baseline justify-between gap-x-2">
                  <span class="text-[15px] font-semibold">Blood pressure</span><span class="text-[13px] text-muted">mmHg · normal &lt; 140/90</span>
                </div>
                <div class="flex items-center gap-2">
                  <input aria-label="BP systolic" type="number" inputmode="numeric" min="50" max="280" placeholder="120"
                    class="input h-16 flex-1 text-center text-3xl font-semibold tabular-nums" [ngModel]="v().bp_systolic" (ngModelChange)="set('bp_systolic', $event)" />
                  <span class="text-3xl text-slate-400">/</span>
                  <input aria-label="BP diastolic" type="number" inputmode="numeric" min="20" max="200" placeholder="80"
                    class="input h-16 flex-1 text-center text-3xl font-semibold tabular-nums" [ngModel]="v().bp_diastolic" (ngModelChange)="set('bp_diastolic', $event)" />
                </div>
                @if (errs()['bp_systolic'] ?? errs()['bp_diastolic']; as e) { <p class="text-[13px] text-danger">{{ e[0] }}</p> }
              </div>

              @for (f of fields; track f.key) {
                <div class="card flex flex-col gap-2 p-4" [class]="bad(f) ? 'border-red-300 bg-red-50/40' : ''">
                  <div class="flex flex-wrap items-baseline justify-between gap-x-2">
                    <label [for]="'v-' + f.key" class="text-[15px] font-semibold">{{ f.label }}</label>
                    <span class="text-[13px] text-muted">{{ f.unit }}@if (f.normal) { · {{ f.normal[0] }}–{{ f.normal[1] }} }</span>
                  </div>
                  <div class="flex items-center gap-2">
                    <button type="button" class="btn-outline size-14 shrink-0 p-0 text-2xl" [attr.aria-label]="'Decrease ' + f.label" (click)="step(f, -1)">−</button>
                    <input [id]="'v-' + f.key" type="number" [attr.inputmode]="f.decimal ? 'decimal' : 'numeric'" [min]="f.min" [max]="f.max" [step]="f.step"
                      class="input h-14 w-full min-w-0 flex-1 px-1 text-center text-3xl font-semibold tabular-nums" [ngModel]="v()[f.key]" (ngModelChange)="set(f.key, $event)" />
                    <button type="button" class="btn-outline size-14 shrink-0 p-0 text-2xl" [attr.aria-label]="'Increase ' + f.label" (click)="step(f, 1)">+</button>
                  </div>
                  @if (errs()[f.key]; as e) { <p class="text-[13px] text-danger">{{ e[0] }}</p> }
                </div>
              }

              <div class="card flex flex-col justify-center gap-1 p-4" [class]="bmiBad() ? 'border-amber-300 bg-amber-50/50' : ''">
                <span class="text-[15px] font-semibold">BMI</span>
                <span class="text-3xl font-semibold tabular-nums">{{ bmi() ?? '—' }}</span>
                <span class="text-[13px] text-muted">Worked out from height and weight</span>
              </div>
            </div>

            <div class="sticky bottom-16 -mx-5 md:bottom-0 flex flex-wrap gap-3 border-t border-border bg-surface/95 px-5 py-4 backdrop-blur md:-mx-8 md:px-8">
              <button type="button" class="btn-outline h-14 px-6 text-base" (click)="reset()">Clear</button>
              <span class="flex-1"></span>
              <button type="button" class="btn-outline h-14 px-6 text-base" [disabled]="saving()" (click)="save(false)">Save</button>
              <button type="button" class="btn-primary h-14 px-7 text-base" [disabled]="saving()" (click)="save(true)">
                {{ saving() ? 'Saving…' : nextOf(c) ? 'Save & next patient' : 'Save & finish' }}
              </button>
            </div>
          </div>
        } @else {
          <div class="grid flex-1 place-items-center p-10 text-center text-muted">
            <div><app-icon name="user" [size]="40" class="mx-auto text-slate-300" /><p class="mt-3 text-base">Pick a patient to record vitals.</p></div>
          </div>
        }
      </section>
    </div>
  `,
})
export class VitalsStationPage {
  private readonly consultations = inject(ConsultationsService);
  private readonly queue = inject(QueueService);
  private readonly toasts = inject(ToastService);

  protected readonly fields = FIELDS;
  protected readonly tab = signal<'todo' | 'done'>('todo');
  protected readonly visits = signal<Consultation[]>([]);
  protected readonly waiting = signal<QueueToken[]>([]);
  protected readonly loading = signal(true);
  protected readonly sel = signal<Consultation | null>(null);
  protected readonly v = signal<VitalsInput>({ ...EMPTY });
  protected readonly errs = signal<Record<string, string[]>>({});
  protected readonly formError = signal<string | null>(null);
  protected readonly saving = signal(false);

  protected readonly todo = computed(() => this.visits().filter((c) => !c.vitals));
  protected readonly done = computed(() => this.visits().filter((c) => !!c.vitals));
  protected readonly bmi = computed(() => {
    const { height_cm: h, weight_kg: w } = this.v();
    return h && w ? Math.round((w / (h / 100) ** 2) * 10) / 10 : null;
  });
  protected readonly bmiBad = computed(() => {
    const b = this.bmi();
    return b != null && (b >= 30 || b < 18.5);
  });
  protected readonly bpBad = computed(() => {
    const { bp_systolic: s, bp_diastolic: d } = this.v();
    return (s ?? 0) >= 140 || (d ?? 0) >= 90 || (s != null && d != null && d >= s);
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.load();
      const t = setInterval(() => this.load(), REFRESH_MS);
      destroyRef.onDestroy(() => clearInterval(t));
    });
  }

  private load(): void {
    const today = todayDmy();
    this.consultations
      .list({ date: today, status: 'draft', per_page: 100 })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (r) => this.visits.set([...r.data].sort((a, b) => (a.queue_token?.token_number ?? 0) - (b.queue_token?.token_number ?? 0))),
        error: (e) => this.toasts.error(e),
      });
    this.queue.history({ from: today, to: today, status: 'waiting' }).subscribe({
      next: (r) => this.waiting.set([...r.data].sort((a, b) => b.priority - a.priority || a.token_number - b.token_number)),
      error: () => {},
    });
  }

  protected pick(c: Consultation): void {
    this.sel.set(c);
    this.errs.set({});
    this.formError.set(null);
    const cur = c.vitals;
    this.v.set(cur ? Object.fromEntries(Object.keys(EMPTY).map((k) => [k, cur[k as Key] ?? null])) as unknown as VitalsInput : { ...EMPTY });
  }

  protected set(k: Key, val: unknown): void {
    const n = val === '' || val == null ? null : Number(val);
    this.v.update((cur) => ({ ...cur, [k]: n == null || Number.isNaN(n) ? null : n }));
  }

  protected step(f: Field, dir: 1 | -1): void {
    const cur = this.v()[f.key];
    const base = cur ?? (f.normal ? (dir > 0 ? f.normal[0] : f.normal[1]) : f.key === 'weight_kg' ? 60 : 160);
    const next = cur == null ? base : Math.round((cur + dir * f.step) * 10) / 10;
    this.set(f.key, Math.min(f.max, Math.max(f.min, next)));
  }

  protected bad(f: Field): boolean {
    const x = this.v()[f.key];
    return x != null && (x < f.min || x > f.max || (!!f.normal && (x < f.normal[0] || x > f.normal[1])));
  }

  protected reset(): void {
    this.v.set({ ...EMPTY });
    this.errs.set({});
  }

  protected nextOf(c: Consultation): Consultation | null {
    const list = this.todo().filter((x) => x.id !== c.id);
    return list[0] ?? null;
  }

  protected save(goNext: boolean): void {
    const c = this.sel();
    if (!c) return;
    const body = this.v();
    if (Object.values(body).every((x) => x == null)) {
      this.formError.set('Enter at least one reading.');
      return;
    }
    if (body.bp_systolic != null && body.bp_diastolic != null && body.bp_diastolic >= body.bp_systolic) {
      this.errs.set({ bp_diastolic: ['Diastolic must be lower than systolic.'] });
      return;
    }
    this.saving.set(true);
    this.errs.set({});
    this.formError.set(null);
    this.consultations
      .saveVitals(c.id, body)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (vit) => {
          this.toasts.ok(`Vitals saved for ${c.patient.full_name}`);
          const next = goNext ? this.nextOf(c) : null;
          this.visits.update((l) => l.map((x) => (x.id === c.id ? { ...x, vitals: vit } : x)));
          if (goNext) {
            if (next) this.pick(next);
            else this.sel.set(null);
          } else this.sel.set({ ...c, vitals: vit });
        },
        error: (e) => {
          if (e instanceof HttpErrorResponse && e.status === 422) {
            const errors = (e.error as ApiError | null)?.errors ?? {};
            this.errs.set(errors);
            if (!Object.keys(errors).length) this.formError.set(apiErrorMessage(e));
          } else this.formError.set(apiErrorMessage(e));
        },
      });
  }

  protected gender(c: Consultation): string {
    return c.patient.gender.charAt(0).toUpperCase() + c.patient.gender.slice(1);
  }

  protected first(n: string): string {
    return n.split(' ')[0];
  }

  protected time(iso: string): string {
    return timeOf(iso);
  }
}
