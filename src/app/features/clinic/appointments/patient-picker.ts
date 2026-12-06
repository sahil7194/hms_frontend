import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, model, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subject, Subscription, debounceTime } from 'rxjs';
import { AppointmentsService } from '../../../core/api/appointments.service';
import { Patient } from '../../../core/models';
import { initials, prettyPhone } from '../../../shared/util/format';
import { Icon } from '../../../shared/ui/icon';

/** Search-as-you-type patient select (GET /patients?search=). Two-way bind `[(patient)]`. */
@Component({
  selector: 'app-patient-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, RouterLink],
  template: `
    @if (patient(); as p) {
      <div class="flex min-h-11 items-center gap-2.5 rounded-md border border-border bg-surface px-3 py-1.5">
        <span class="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[11px] font-bold text-primary-ink">{{ initials(p.full_name) }}</span>
        <span class="min-w-0 flex-1 text-sm">
          <span class="font-medium">{{ p.full_name }}</span>
          <span class="text-muted"> · {{ p.patient_code }} · {{ phone(p.phone_number) }}</span>
        </span>
        @if (!locked()) {
          <button type="button" class="text-[13px] font-semibold text-primary hover:text-primary-hover" (click)="clear()">Change</button>
        }
      </div>
    } @else {
      <div class="relative">
        <label class="flex h-11 items-center gap-2 rounded-md border border-border bg-surface px-3 text-muted focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/15">
          <app-icon name="search" [size]="16" />
          <input [id]="inputId()" type="search" autocomplete="off" placeholder="Search name, P-code or phone"
            class="flex-1 bg-transparent text-sm text-ink outline-none" [value]="term()" (input)="onInput($any($event.target).value)" />
        </label>
        @if (term().trim().length >= 2) {
          <div class="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-md border border-border bg-surface p-1 shadow-lg" role="listbox">
            @if (searching()) {
              <p class="px-3 py-2.5 text-[13px] text-muted">Searching…</p>
            } @else if (error()) {
              <p class="px-3 py-2.5 text-[13px] text-danger">Patient search is unavailable right now. Try again in a moment.</p>
            } @else {
              @for (p of results(); track p.id) {
                <button type="button" role="option" class="flex w-full items-center gap-2.5 rounded px-2.5 py-2 text-left hover:bg-bg" (click)="pick(p)">
                  <span class="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[11px] font-bold text-primary-ink">{{ initials(p.full_name) }}</span>
                  <span class="min-w-0 flex-1">
                    <span class="block truncate text-sm font-medium">{{ p.full_name }}</span>
                    <span class="block text-xs text-muted">{{ p.patient_code }} · {{ phone(p.phone_number) }} · {{ p.age_years }} y</span>
                  </span>
                </button>
              } @empty {
                <p class="px-3 py-2.5 text-[13px] text-muted">No patient found. <a routerLink="/patients/new" class="font-semibold text-primary">Register a new patient</a></p>
              }
            }
          </div>
        }
      </div>
    }
  `,
})
export class PatientPicker {
  private readonly api = inject(AppointmentsService);

  readonly patient = model<Patient | null>(null);
  /** Hide "Change" (e.g. while rescheduling). */
  readonly locked = input(false);
  readonly inputId = input('patient-search');

  protected readonly term = signal('');
  protected readonly results = signal<Patient[]>([]);
  protected readonly searching = signal(false);
  protected readonly error = signal(false);
  protected readonly initials = initials;
  protected readonly phone = prettyPhone;

  private readonly terms = new Subject<string>();
  private sub?: Subscription;

  constructor() {
    const s = this.terms.pipe(debounceTime(250)).subscribe((t) => this.search(t));
    inject(DestroyRef).onDestroy(() => {
      s.unsubscribe();
      this.sub?.unsubscribe();
    });
  }

  protected onInput(v: string): void {
    this.term.set(v);
    if (v.trim().length >= 2) {
      this.searching.set(true);
      this.terms.next(v.trim());
    }
  }

  protected pick(p: Patient): void {
    this.patient.set(p);
    this.term.set('');
    this.results.set([]);
  }

  protected clear(): void {
    this.patient.set(null);
  }

  private search(t: string): void {
    this.sub?.unsubscribe();
    this.error.set(false);
    this.searching.set(true);
    this.sub = this.api.searchPatients(t).subscribe({
      next: (rows) => {
        this.results.set(rows);
        this.searching.set(false);
      },
      error: () => {
        this.error.set(true);
        this.searching.set(false);
      },
    });
  }
}
