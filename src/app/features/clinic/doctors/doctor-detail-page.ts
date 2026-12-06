import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormArray, FormControl, FormGroup, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { apiErrorMessage } from '../../../core/api/api-error';
import { DoctorsService } from '../../../core/api/doctors.service';
import { SettingsService } from '../../../core/api/settings.service';
import { AuthService } from '../../../core/auth/auth.service';
import { CanDirective } from '../../../core/auth/has-permission.directive';
import { ApiError, DayOfWeek, Doctor, DoctorLeave, DoctorLeaveInput, DoctorSchedule, DoctorScheduleInput } from '../../../core/models';
import { FieldError } from '../../../shared/ui/field-error';
import { Icon } from '../../../shared/ui/icon';
import { Modal } from '../../../shared/ui/modal';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { ToastService } from '../../../shared/ui/toast';
import { dmyToInput, initials, inputToDmy, inr, prettyDate, prettyPhone, todayDmy } from '../../../shared/util/format';
import { DoctorForm } from './doctor-form';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SLOT_CHOICES = [5, 10, 15, 20, 30, 45, 60];

type SessionGroup = FormGroup<{
  start_time: FormControl<string>;
  end_time: FormControl<string>;
  slot_minutes: FormControl<number | null>;
  max_patients: FormControl<number | null>;
  is_active: FormControl<boolean>;
}>;
type SessionValue = { start_time: string; end_time: string; slot_minutes: number | null; max_patients: number | null; is_active: boolean };

/** Problems for one day row: a message plus which sessions to outline. */
interface DayIssue {
  messages: string[];
  bad: Set<number>;
}

const mins = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

@Component({
  selector: 'app-doctor-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, Icon, StatusBadge, Modal, FieldError, CanDirective, DoctorForm],
  templateUrl: './doctor-detail-page.html',
})
export class DoctorDetailPage {
  private readonly api = inject(DoctorsService);
  private readonly settingsApi = inject(SettingsService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  /** Route param :id */
  readonly id = input.required<string>();

  protected readonly doctor = signal<Doctor | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly statusBusy = signal(false);
  protected readonly formOpen = signal(false);
  protected readonly defaultSlot = signal<number | null>(null);

  protected readonly canSchedule = computed(() => this.auth.hasPermission('doctor.schedule'));
  protected readonly canLeave = computed(() => this.auth.hasPermission('doctor.leave'));

  // ── weekly schedule ──
  protected readonly days = DAYS;
  protected readonly slotChoices = SLOT_CHOICES;
  protected readonly week = new FormArray<FormArray<SessionGroup>>(DAYS.map(() => new FormArray<SessionGroup>([])));
  private readonly weekValue = signal<SessionValue[][]>(DAYS.map(() => []));
  protected readonly savingWeek = signal(false);
  protected readonly weekDirty = signal(false);
  /** 422 messages from the server, keyed by day. */
  private readonly serverIssues = signal<Record<number, DayIssue>>({});
  protected readonly clientIssues = computed(() => {
    const out: Record<number, DayIssue> = {};
    this.weekValue().forEach((sessions, day) => {
      const issue: DayIssue = { messages: [], bad: new Set() };
      sessions.forEach((s, i) => {
        if (!s.start_time || !s.end_time) {
          issue.messages.push('Enter a start and end time for every session');
          issue.bad.add(i);
        } else if (mins(s.end_time) <= mins(s.start_time)) {
          issue.messages.push(`${s.start_time}–${s.end_time}: end time must be after start time`);
          issue.bad.add(i);
        }
      });
      const timed = sessions.map((s, i) => ({ s, i })).filter((x) => x.s.start_time && x.s.end_time && mins(x.s.end_time) > mins(x.s.start_time));
      timed.sort((a, b) => mins(a.s.start_time) - mins(b.s.start_time));
      for (let k = 1; k < timed.length; k++) {
        const prev = timed[k - 1];
        const cur = timed[k];
        if (mins(cur.s.start_time) < mins(prev.s.end_time)) {
          const end = mins(cur.s.end_time) < mins(prev.s.end_time) ? cur.s.end_time : prev.s.end_time;
          issue.messages.push(`Sessions on the same day overlap (${cur.s.start_time}–${end})`);
          issue.bad.add(cur.i).add(prev.i);
        }
      }
      if (issue.messages.length) out[day] = { messages: [...new Set(issue.messages)], bad: issue.bad };
    });
    return out;
  });
  protected readonly issues = computed(() => {
    const merged: Record<number, DayIssue> = { ...this.serverIssues() };
    for (const [d, v] of Object.entries(this.clientIssues())) {
      const cur = merged[+d];
      merged[+d] = cur ? { messages: [...new Set([...v.messages, ...cur.messages])], bad: new Set([...v.bad, ...cur.bad]) } : v;
    }
    return merged;
  });
  protected readonly hasIssues = computed(() => Object.keys(this.clientIssues()).length > 0);
  protected readonly weeklyHours = computed(() => {
    let total = 0;
    for (const day of this.weekValue()) for (const s of day) if (s.is_active && s.start_time && s.end_time) total += Math.max(0, mins(s.end_time) - mins(s.start_time));
    return Math.round((total / 60) * 10) / 10;
  });

  // ── leaves ──
  protected readonly leaves = signal<DoctorLeave[]>([]);
  protected readonly leavesLoading = signal(false);
  protected readonly editingLeave = signal<DoctorLeave | null>(null);
  protected readonly savingLeave = signal(false);
  protected readonly leaveErrors = signal<Record<string, string[]>>({});
  protected readonly affectedNotice = signal<{ count: number; date: string } | null>(null);
  protected readonly deleting = signal<DoctorLeave | null>(null);
  protected readonly deleteBusy = signal(false);
  protected readonly todayInput = dmyToInput(todayDmy());
  protected readonly leaveForm = this.fb.group({
    date: ['', Validators.required],
    full_day: [true],
    start_time: [''],
    end_time: [''],
    reason: ['', Validators.maxLength(200)],
  });
  protected readonly fullDay = signal(true);

  protected readonly initials = initials;
  protected readonly inr = inr;
  protected readonly prettyPhone = prettyPhone;
  protected readonly prettyDate = prettyDate;

  private readonly ready = signal(false);

  constructor() {
    afterNextRender(() => this.ready.set(true));
    effect(() => {
      const id = Number(this.id());
      if (!this.ready() || !id) return;
      untracked(() => this.load(id));
    });
    this.week.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.syncWeekValue();
      this.weekDirty.set(true);
      this.serverIssues.set({});
    });
    this.leaveForm.controls.full_day.valueChanges.pipe(takeUntilDestroyed()).subscribe((v) => this.fullDay.set(v));
    effect(() => {
      if (!this.canSchedule()) this.week.disable({ emitEvent: false });
      else this.week.enable({ emitEvent: false });
    });
  }

  load(id: number): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .get(id)
      .pipe(finalize(() => this.loading.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (d) => {
          this.doctor.set(d);
          this.fillWeek(d.schedules ?? []);
          const fallback = d.schedules?.find((s) => s.slot_minutes == null)?.effective_slot_minutes;
          if (fallback) this.defaultSlot.set(fallback);
        },
        error: (e) => this.error.set(e instanceof HttpErrorResponse && e.status === 404 ? 'This doctor does not exist or was removed.' : apiErrorMessage(e)),
      });
    this.loadLeaves(id);
    if (this.auth.hasPermission('settings.view') && this.defaultSlot() == null) {
      this.settingsApi.get().subscribe({ next: (s) => this.defaultSlot.set(s.default_slot_minutes), error: () => {} });
    }
  }

  private loadLeaves(id: number): void {
    this.leavesLoading.set(true);
    this.api
      .leaves(id, todayDmy())
      .pipe(finalize(() => this.leavesLoading.set(false)))
      .subscribe({ next: (l) => this.leaves.set(l), error: (e) => this.toast.error(e) });
  }

  // ── profile ──
  onSaved(d: Doctor): void {
    this.formOpen.set(false);
    this.doctor.update((cur) => (cur ? { ...cur, ...d, schedules: cur.schedules } : d));
  }

  toggleActive(): void {
    const d = this.doctor();
    if (!d) return;
    this.statusBusy.set(true);
    this.api
      .setStatus(d.id, !d.is_active)
      .pipe(finalize(() => this.statusBusy.set(false)))
      .subscribe({
        next: (u) => {
          this.doctor.update((cur) => (cur ? { ...cur, ...u, schedules: cur.schedules } : u));
          this.toast.ok(`${u.name} ${u.is_active ? 'activated' : 'deactivated'}`);
        },
        error: (e) => this.toast.error(e),
      });
  }

  // ── schedule editor ──
  private newSession(v?: Partial<SessionValue>): SessionGroup {
    return this.fb.group({
      start_time: [v?.start_time ?? '09:00', Validators.required],
      end_time: [v?.end_time ?? '13:00', Validators.required],
      slot_minutes: this.fb.control<number | null>(v?.slot_minutes ?? null),
      max_patients: this.fb.control<number | null>(v?.max_patients ?? null, Validators.min(1)),
      is_active: [v?.is_active ?? true],
    });
  }

  private fillWeek(rows: DoctorSchedule[]): void {
    DAYS.forEach((_, day) => {
      const arr = this.week.at(day);
      arr.clear({ emitEvent: false });
      rows
        .filter((r) => r.day_of_week === day)
        .sort((a, b) => a.start_time.localeCompare(b.start_time))
        .forEach((r) => arr.push(this.newSession(r), { emitEvent: false }));
    });
    if (!this.canSchedule()) this.week.disable({ emitEvent: false });
    this.syncWeekValue();
    this.weekDirty.set(false);
    this.serverIssues.set({});
  }

  private syncWeekValue(): void {
    this.weekValue.set(this.week.controls.map((arr) => arr.controls.map((g) => g.getRawValue())));
  }

  protected sessions(day: number): SessionGroup[] {
    return this.week.at(day).controls;
  }

  addSession(day: number): void {
    const arr = this.week.at(day);
    const last = arr.controls.map((g) => g.getRawValue()).sort((a, b) => a.end_time.localeCompare(b.end_time)).at(-1);
    if (!last) arr.push(this.newSession());
    else {
      const start = Math.min(mins(last.end_time) + 60, 22 * 60);
      const fmt = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      arr.push(this.newSession({ start_time: fmt(start), end_time: fmt(Math.min(start + 180, 23 * 60 + 59)) }));
    }
  }

  removeSession(day: number, i: number): void {
    this.week.at(day).removeAt(i);
  }

  copyToWeekdays(day: number): void {
    const src = this.week.at(day).controls.map((g) => g.getRawValue());
    for (let d = 1; d <= 6; d++) {
      if (d === day) continue;
      const arr = this.week.at(d);
      arr.clear({ emitEvent: false });
      src.forEach((s) => arr.push(this.newSession(s), { emitEvent: false }));
    }
    this.week.updateValueAndValidity();
    this.toast.ok(`${DAYS[day]} copied to Monday–Saturday. Save the week to apply.`);
  }

  resetWeek(): void {
    this.fillWeek(this.doctor()?.schedules ?? []);
  }

  saveWeek(): void {
    const d = this.doctor();
    if (!d || this.hasIssues() || this.week.invalid) {
      this.week.markAllAsTouched();
      return;
    }
    const order: { day: number; i: number }[] = [];
    const rows: DoctorScheduleInput[] = [];
    this.week.controls.forEach((arr, day) =>
      arr.controls.forEach((g, i) => {
        const v = g.getRawValue();
        order.push({ day, i });
        rows.push({
          day_of_week: day as DayOfWeek,
          start_time: v.start_time,
          end_time: v.end_time,
          slot_minutes: v.slot_minutes != null ? Number(v.slot_minutes) : null,
          max_patients: v.max_patients != null && String(v.max_patients) !== '' ? Number(v.max_patients) : null,
          is_active: v.is_active,
        });
      }),
    );
    this.savingWeek.set(true);
    this.api
      .saveWeek(d.id, rows)
      .pipe(finalize(() => this.savingWeek.set(false)))
      .subscribe({
        next: (saved) => {
          this.doctor.update((cur) => (cur ? { ...cur, schedules: saved } : cur));
          this.fillWeek(saved);
          this.toast.ok('Weekly schedule saved');
        },
        error: (e: unknown) => {
          const body = e instanceof HttpErrorResponse ? (e.error as Partial<ApiError> | null) : null;
          if (body?.error_code !== 'VALIDATION_ERROR' || !body.errors) return this.toast.error(e);
          const out: Record<number, DayIssue> = {};
          for (const [key, msgs] of Object.entries(body.errors)) {
            const m = /^schedules\.(\d+)\./.exec(key);
            const at = m ? order[+m[1]] : null;
            const day = at?.day ?? 0;
            const issue = (out[day] ??= { messages: [], bad: new Set() });
            issue.messages.push(...msgs.map(cap));
            if (at) issue.bad.add(at.i);
          }
          this.serverIssues.set(out);
          this.toast.error('Fix the highlighted sessions and save again.');
        },
      });
  }

  protected slotLabel(v: number | null): string {
    return v == null ? `Default${this.defaultSlot() ? ` (${this.defaultSlot()} min)` : ''}` : `${v} min`;
  }

  // ── leaves ──
  editLeave(l: DoctorLeave): void {
    this.editingLeave.set(l);
    this.leaveErrors.set({});
    this.affectedNotice.set(null);
    this.leaveForm.reset({
      date: dmyToInput(l.leave_date),
      full_day: !l.start_time,
      start_time: l.start_time ?? '',
      end_time: l.end_time ?? '',
      reason: l.reason ?? '',
    });
    this.fullDay.set(!l.start_time);
  }

  cancelLeaveEdit(): void {
    this.editingLeave.set(null);
    this.leaveErrors.set({});
    this.leaveForm.reset({ date: '', full_day: true, start_time: '', end_time: '', reason: '' });
    this.fullDay.set(true);
  }

  setFullDay(v: boolean): void {
    this.leaveForm.controls.full_day.setValue(v);
    if (!v && !this.leaveForm.controls.start_time.value) this.leaveForm.patchValue({ start_time: '09:00', end_time: '13:00' });
  }

  saveLeave(): void {
    const d = this.doctor();
    this.leaveForm.markAllAsTouched();
    if (!d || this.leaveForm.invalid) return;
    const v = this.leaveForm.getRawValue();
    const errs: Record<string, string[]> = {};
    if (!v.full_day) {
      if (!v.start_time) errs['start_time'] = ['Enter a start time'];
      if (!v.end_time) errs['end_time'] = ['Enter an end time'];
      else if (v.start_time && mins(v.end_time) <= mins(v.start_time)) errs['end_time'] = ['End time must be after start time'];
    }
    if (Object.keys(errs).length) return this.leaveErrors.set(errs);
    const input: DoctorLeaveInput = {
      leave_date: inputToDmy(v.date)!,
      start_time: v.full_day ? null : v.start_time,
      end_time: v.full_day ? null : v.end_time,
      reason: v.reason.trim() || null,
    };
    const editing = this.editingLeave();
    this.savingLeave.set(true);
    this.leaveErrors.set({});
    (editing ? this.api.updateLeave(d.id, editing.id, input) : this.api.addLeave(d.id, input))
      .pipe(finalize(() => this.savingLeave.set(false)))
      .subscribe({
        next: ({ affected }) => {
          this.toast.ok(editing ? 'Leave updated' : `Leave added for ${prettyDate(input.leave_date)}`);
          this.affectedNotice.set(affected > 0 ? { count: affected, date: input.leave_date } : null);
          this.cancelLeaveEdit();
          this.loadLeaves(d.id);
        },
        error: (e: unknown) => {
          const body = e instanceof HttpErrorResponse ? (e.error as Partial<ApiError> | null) : null;
          if (body?.error_code === 'VALIDATION_ERROR' && body.errors) this.leaveErrors.set(body.errors);
          else this.toast.error(e);
        },
      });
  }

  confirmDelete(): void {
    const d = this.doctor();
    const l = this.deleting();
    if (!d || !l) return;
    this.deleteBusy.set(true);
    this.api
      .deleteLeave(d.id, l.id)
      .pipe(finalize(() => this.deleteBusy.set(false)))
      .subscribe({
        next: () => {
          this.leaves.update((list) => list.filter((x) => x.id !== l.id));
          if (this.editingLeave()?.id === l.id) this.cancelLeaveEdit();
          this.deleting.set(null);
          this.toast.ok('Leave removed');
        },
        error: (e) => this.toast.error(e),
      });
  }

  protected leaveWindow(l: DoctorLeave): string {
    return l.start_time && l.end_time ? `${l.start_time}–${l.end_time}` : 'Full day';
  }
}
