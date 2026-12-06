import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, input, signal, untracked, viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable, catchError, debounceTime, filter, finalize, map, of, shareReplay, switchMap, tap, throwError } from 'rxjs';
import { ConsultationsService } from '../../../core/api/consultations.service';
import { environment } from '../../../core/environment';
import { AuthService } from '../../../core/auth/auth.service';
import { CanDirective } from '../../../core/auth/has-permission.directive';
import { ApiError, Consultation, ConsultationInput, Medicine, PrescriptionItem, PrescriptionItemInput, Vitals } from '../../../core/models';
import { FieldError } from '../../../shared/ui/field-error';
import { Icon } from '../../../shared/ui/icon';
import { Modal } from '../../../shared/ui/modal';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { ToastService } from '../../../shared/ui/toast';
import { addDaysDmy, dmyToInput, humanize, inputToDmy, inr, timeOf } from '../../../shared/util/format';
import { MedicinePicker } from './medicine-picker';
import { VitalsPanel } from './vitals-panel';

const AUTOSAVE_MS = 1500;
export const FREQUENCY_PICKS = ['1-0-1', '1-1-1', '0-0-1', 'SOS'];
export const TIMINGS = ['before food', 'after food', 'with food', 'at bedtime', 'empty stomach'];

type Tab = 'notes' | 'vitals' | 'rx' | 'history';

const rxRow = (it: Partial<PrescriptionItemInput> & { generic?: string | null } = {}) =>
  new FormGroup({
    medicine_id: new FormControl<number | null>(it.medicine_id ?? null),
    medicine_name: new FormControl(it.medicine_name ?? '', { nonNullable: true }),
    generic: new FormControl<string | null>(it.generic ?? null),
    dosage: new FormControl(it.dosage ?? '', { nonNullable: true }),
    frequency: new FormControl(it.frequency ?? '', { nonNullable: true }),
    duration_days: new FormControl<number | null>(it.duration_days ?? null),
    timing: new FormControl(it.timing ?? '', { nonNullable: true }),
    instructions: new FormControl(it.instructions ?? '', { nonNullable: true }),
  });
type RxRow = ReturnType<typeof rxRow>;

const blank = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);

@Component({
  selector: 'app-consultation-workspace',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, Icon, Modal, StatusBadge, FieldError, CanDirective, MedicinePicker, VitalsPanel],
  templateUrl: './consultation-workspace.html',
})
export class ConsultationWorkspace {
  private readonly api = inject(ConsultationsService);
  private readonly auth = inject(AuthService);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  /** Route param. */
  readonly id = input.required<string>();

  protected readonly inr = inr;
  protected readonly humanize = humanize;
  protected readonly freqPicks = FREQUENCY_PICKS;
  protected readonly timings = TIMINGS;

  protected readonly c = signal<Consultation | null>(null);
  protected readonly loading = signal(true);
  protected readonly notFound = signal(false);
  protected readonly history = signal<Consultation[]>([]);
  protected readonly tab = signal<Tab>('notes');
  protected readonly saveState = signal<'idle' | 'pending' | 'saving' | 'saved' | 'error'>('idle');
  protected readonly savedAt = signal<string | null>(null);
  protected readonly serverErrors = signal<Record<string, string[]>>({});
  protected readonly busy = signal<'complete' | 'cancel' | 'copy' | null>(null);
  protected readonly cancelOpen = signal(false);
  protected readonly cancelReason = new FormControl('', { nonNullable: true });
  protected readonly cancelError = signal<string | null>(null);

  protected readonly form = new FormGroup({
    chief_complaint: new FormControl('', { nonNullable: true }),
    history: new FormControl('', { nonNullable: true }),
    examination: new FormControl('', { nonNullable: true }),
    diagnosis: new FormControl('', { nonNullable: true }),
    advice: new FormControl('', { nonNullable: true }),
    follow_up_date: new FormControl('', { nonNullable: true }),
    fee: new FormControl<number | null>(null),
    items: new FormArray<RxRow>([]),
  });
  protected get items(): FormArray<RxRow> {
    return this.form.controls.items;
  }

  protected readonly editable = computed(() => this.c()?.status === 'draft' && this.auth.hasPermission('consultation.update'));
  protected readonly vitalsEditable = computed(() => this.c()?.status === 'draft' && this.auth.hasPermission('vitals.record'));
  protected readonly visitType = computed(() => {
    const c = this.c();
    if (!c) return '';
    return c.appointment ? (c.appointment.type === 'follow_up' ? 'Follow-up' : 'New visit') + ' · appointment' : 'Walk-in';
  });
  protected readonly lastCompleted = computed(() => this.history().find((h) => h.status === 'completed') ?? null);
  protected readonly recentDx = computed(() => [...new Set(this.history().map((h) => h.diagnosis).filter((d): d is string => !!d))].slice(0, 3));
  protected readonly rxCount = signal(0);

  private readonly diagnosisBox = viewChild<ElementRef<HTMLTextAreaElement>>('diagnosisBox');
  private readonly ready = signal(false);
  private dirty = false;
  private inFlight: Observable<void> | null = null;

  constructor() {
    afterNextRender(() => this.ready.set(true));
    effect(() => {
      const id = Number(this.id());
      if (!this.ready() || !id) return;
      untracked(() => this.load(id));
    });

    // Autosave: any edit marks dirty; ~1.5 s of quiet → PUT the full body.
    const edits$ = this.form.valueChanges.pipe(
      filter(() => this.editable()),
      tap(() => {
        this.dirty = true;
        this.saveState.set('pending');
        this.rxCount.set(this.items.length);
      }),
    );
    edits$.pipe(debounceTime(AUTOSAVE_MS), takeUntilDestroyed()).subscribe(() => this.flush().subscribe({ error: () => {} }));

    // Leaving the page with unsaved edits: fire one last save.
    this.destroyRef.onDestroy(() => {
      if (this.dirty && this.editable()) this.flush().subscribe({ error: () => {} });
    });
  }

  // ── load ──
  private load(id: number): void {
    this.loading.set(true);
    this.notFound.set(false);
    // Same component is reused when navigating between visits: save the previous one first.
    const before = this.c() && this.c()!.id !== id ? this.flush().pipe(catchError(() => of(undefined))) : of(undefined);
    before
      .pipe(
        switchMap(() => this.api.get(id)),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (c) => {
          this.apply(c, true);
          this.savedAt.set(timeOf(c.updated_at));
          this.saveState.set('idle');
          this.loadHistory(c);
        },
        error: (e) => {
          if (e instanceof HttpErrorResponse && e.status === 404) this.notFound.set(true);
          else this.toasts.error(e);
        },
      });
  }

  private loadHistory(c: Consultation): void {
    this.api.list({ patient_id: c.patient.id, per_page: 20 }).subscribe({
      next: (r) => this.history.set(r.data.filter((h) => h.id !== c.id && h.status !== 'cancelled')),
      error: () => this.history.set([]),
    });
  }

  /** Put server state into the form (without triggering autosave). */
  private apply(c: Consultation, resetForm: boolean): void {
    this.c.set(c);
    if (resetForm) {
      this.dirty = false;
      this.serverErrors.set({});
      this.form.patchValue(
        {
          chief_complaint: c.chief_complaint ?? '', history: c.history ?? '', examination: c.examination ?? '', diagnosis: c.diagnosis ?? '',
          advice: c.advice ?? '', follow_up_date: dmyToInput(c.follow_up_date), fee: c.fee,
        },
        { emitEvent: false },
      );
      this.setRows(c.prescription_items ?? []);
    }
    if (this.editable()) this.form.enable({ emitEvent: false });
    else this.form.disable({ emitEvent: false });
  }

  private setRows(items: PrescriptionItem[]): void {
    this.items.clear({ emitEvent: false });
    [...items].sort((a, b) => a.sort_order - b.sort_order).forEach((it) => this.items.push(rxRow(it), { emitEvent: false }));
    this.rxCount.set(this.items.length);
  }

  // ── autosave ──
  private body(): ConsultationInput {
    const v = this.form.getRawValue();
    return {
      chief_complaint: blank(v.chief_complaint),
      history: blank(v.history),
      examination: blank(v.examination),
      diagnosis: blank(v.diagnosis),
      advice: blank(v.advice),
      follow_up_date: inputToDmy(v.follow_up_date) || null,
      fee: v.fee === null || (v.fee as unknown) === '' ? null : Number(v.fee),
      prescription_items: v.items
        .filter((r) => r.medicine_name.trim())
        .map((r, i) => ({
          medicine_id: r.medicine_id,
          medicine_name: r.medicine_name.trim(),
          dosage: blank(r.dosage),
          frequency: blank(r.frequency),
          duration_days: r.duration_days === null || (r.duration_days as unknown) === '' ? null : Number(r.duration_days),
          timing: blank(r.timing),
          instructions: blank(r.instructions),
          sort_order: i + 1,
        })),
    };
  }

  /** Save pending edits now. Resolves immediately when nothing is pending. */
  private flush(): Observable<void> {
    const c = this.c();
    if (!c || !this.editable()) return of(undefined);
    if (this.inFlight) return this.inFlight.pipe(switchMap(() => this.flush()));
    if (!this.dirty) return of(undefined);
    this.dirty = false;
    this.saveState.set('saving');
    this.inFlight = this.api.update(c.id, this.body()).pipe(
      tap((u) => {
        this.c.set(u);
        this.serverErrors.set({});
        this.savedAt.set(new Date().toTimeString().slice(0, 5));
        this.saveState.set(this.dirty ? 'pending' : 'saved');
      }),
      map(() => undefined),
      catchError((e: unknown) => {
        this.dirty = true;
        this.saveState.set('error');
        if (e instanceof HttpErrorResponse && e.status === 422) this.serverErrors.set((e.error as ApiError | null)?.errors ?? {});
        else if (e instanceof HttpErrorResponse && e.status === 409) {
          this.dirty = false;
          this.toasts.error(e);
          this.load(c.id);
        } else this.toasts.error(e);
        return throwError(() => e);
      }),
      finalize(() => (this.inFlight = null)),
      shareReplay(1),
    );
    return this.inFlight;
  }

  protected retrySave(): void {
    this.dirty = true;
    this.flush().subscribe({ error: () => {} });
  }

  // ── notes helpers ──
  protected followUpIn(days: number): void {
    const c = this.c();
    if (!c) return;
    this.form.controls.follow_up_date.setValue(dmyToInput(addDaysDmy(c.visit_date, days)));
  }

  protected setDiagnosis(d: string): void {
    this.form.controls.diagnosis.setValue(d);
  }

  protected err(key: string): string[] | undefined {
    return this.serverErrors()[key];
  }

  protected rowErr(i: number, key: string): string[] | undefined {
    return this.serverErrors()[`prescription_items.${i}.${key}`];
  }

  // ── prescription builder ──
  protected addMedicine(m: Medicine): void {
    this.items.push(
      rxRow({
        medicine_id: m.id, medicine_name: m.name, generic: `${m.generic_name ?? '—'} · ${m.form}`, dosage: m.default_dosage,
        frequency: m.default_frequency, duration_days: m.default_duration_days,
        timing: m.form === 'tablet' || m.form === 'capsule' ? 'after food' : '',
      }),
    );
  }

  protected addFreeText(name: string): void {
    this.items.push(rxRow({ medicine_id: null, medicine_name: name }));
  }

  protected move(i: number, delta: -1 | 1): void {
    const j = i + delta;
    if (j < 0 || j >= this.items.length) return;
    const row = this.items.at(i);
    this.items.removeAt(i, { emitEvent: false });
    this.items.insert(j, row);
  }

  protected remove(i: number): void {
    this.items.removeAt(i);
  }

  protected setFrequency(row: RxRow, f: string): void {
    row.controls.frequency.setValue(f);
    if (f === 'SOS' && !row.controls.instructions.value) row.controls.instructions.setValue('Only if needed');
  }

  protected repeatLastRx(): void {
    const c = this.c();
    if (!c) return;
    if (this.items.length && !confirm('Replace the current prescription with the last visit’s?')) return;
    this.busy.set('copy');
    // The previous completed visit of this patient (newest first).
    this.flush()
      .pipe(
        switchMap(() => this.api.list({ patient_id: c.patient.id, status: 'completed', per_page: 5 })),
        map((r) => r.data.find((h) => h.id !== c.id) ?? null),
        switchMap((prev) => {
          if (!prev) throw new Error('No previous completed visit for this patient.');
          return this.api.copyPrescription(c.id, prev.id).pipe(map((u) => ({ u, prev })));
        }),
        finalize(() => this.busy.set(null)),
      )
      .subscribe({
        next: ({ u, prev }) => {
          this.c.set(u);
          this.setRows(u.prescription_items ?? []);
          this.savedAt.set(new Date().toTimeString().slice(0, 5));
          this.saveState.set('saved');
          this.toasts.ok(`Copied ${u.prescription_items?.length ?? 0} medicines from ${prev.visit_date}`);
        },
        error: (e) => this.toasts.error(e instanceof Error && !(e instanceof HttpErrorResponse) ? e.message : e),
      });
  }

  // ── vitals ──
  protected onVitalsSaved(v: Vitals): void {
    this.c.update((c) => (c ? { ...c, vitals: v } : c));
  }

  // ── actions ──
  protected print(): void {
    const c = this.c();
    if (!c) return;
    // Open synchronously (popup blockers), after kicking off any pending save.
    this.flush().subscribe({ error: () => {} });
    if (environment.useMockApi) {
      // Dev only: the in-memory mock DB does not survive into a new tab, so hand the print view a snapshot.
      const { prescription_items, vitals: _v, ...b } = this.body();
      const snap: Consultation = {
        ...c, ...b, fee: b.fee ?? c.fee,
        prescription_items: (prescription_items ?? []).map((it, i) => ({ ...it, id: i + 1 })),
      };
      localStorage.setItem(`print.consultation.${c.id}`, JSON.stringify(snap));
    }
    window.open(`/print/prescription/${c.id}`, '_blank', 'noopener');
  }

  protected complete(): void {
    const c = this.c();
    if (!c) return;
    if (!this.form.controls.diagnosis.value.trim()) {
      this.serverErrors.set({ ...this.serverErrors(), diagnosis: ['Diagnosis is required to complete the consultation.'] });
      this.focusDiagnosis();
      return;
    }
    this.busy.set('complete');
    this.flush()
      .pipe(
        switchMap(() => this.api.complete(c.id)),
        finalize(() => this.busy.set(null)),
      )
      .subscribe({
        next: (u) => {
          this.apply({ ...u, prescription_items: u.prescription_items ?? c.prescription_items }, false);
          this.saveState.set('idle');
          this.toasts.ok(`Consultation completed · ${u.patient.full_name}`);
        },
        error: (e) => {
          if (e instanceof HttpErrorResponse && e.status === 422) {
            const errs = (e.error as ApiError | null)?.errors ?? {};
            this.serverErrors.set(errs);
            if (errs['diagnosis']) this.focusDiagnosis();
            else this.toasts.error(e);
          } else this.toasts.error(e);
        },
      });
  }

  protected openCancel(): void {
    this.cancelReason.reset('');
    this.cancelError.set(null);
    this.cancelOpen.set(true);
  }

  protected confirmCancel(): void {
    const c = this.c();
    const reason = this.cancelReason.value.trim();
    if (!c) return;
    if (!reason) {
      this.cancelError.set('Enter a reason.');
      return;
    }
    this.busy.set('cancel');
    this.dirty = false;
    this.api
      .cancel(c.id, reason)
      .pipe(finalize(() => this.busy.set(null)))
      .subscribe({
        next: (u) => {
          this.apply({ ...u, prescription_items: u.prescription_items ?? c.prescription_items }, false);
          this.cancelOpen.set(false);
          this.saveState.set('idle');
          this.toasts.ok('Consultation cancelled');
        },
        error: (e) => {
          const msg = e instanceof HttpErrorResponse ? (e.error as ApiError | null)?.errors?.['reason']?.[0] : null;
          if (msg) this.cancelError.set(msg);
          else this.toasts.error(e);
        },
      });
  }

  private focusDiagnosis(): void {
    this.tab.set('notes');
    setTimeout(() => {
      const el = this.diagnosisBox()?.nativeElement;
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el?.focus();
    });
  }

  protected zone(t: Tab): string {
    return this.tab() === t ? '' : 'max-lg:hidden';
  }

  protected itemsSummary(h: Consultation): string {
    return [h.chief_complaint, h.follow_up_date ? `Follow-up ${h.follow_up_date}` : null].filter(Boolean).join(' · ');
  }
}
