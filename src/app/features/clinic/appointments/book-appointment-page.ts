import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, afterNextRender, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Subscription, finalize } from 'rxjs';
import { AppointmentsService } from '../../../core/api/appointments.service';
import { apiErrorMessage } from '../../../core/api/api-error';
import { ApiError, Appointment, AppointmentInput, AppointmentSource, AppointmentType, DaySlots, Doctor, Patient } from '../../../core/models';
import { FieldError } from '../../../shared/ui/field-error';
import { Icon } from '../../../shared/ui/icon';
import { ToastService } from '../../../shared/ui/toast';
import { dmyToInput, humanize, inputToDmy, inr, prettyDate, todayDmy } from '../../../shared/util/format';
import { PatientPicker } from './patient-picker';

const DMY = /^\d{2}-\d{2}-\d{4}$/;

/** Book (or reschedule with ?appointment_id=) — contract §C4.1, slots §C2.6. */
@Component({
  selector: 'app-book-appointment-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Icon, FieldError, PatientPicker],
  templateUrl: './book-appointment-page.html',
})
export class BookAppointmentPage {
  private readonly api = inject(AppointmentsService);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);

  /** Query params (component input binding). */
  readonly appointment_id = input<string | undefined>();
  readonly patient_id = input<string | undefined>();
  readonly date = input<string | undefined>();

  protected readonly editing = signal<Appointment | null>(null);
  protected readonly loadingEdit = signal(false);

  protected readonly patient = signal<Patient | null>(null);
  protected readonly doctors = signal<Doctor[]>([]);
  protected readonly doctorsError = signal(false);
  protected readonly doctorId = signal<number | null>(null);
  protected readonly day = signal<string>(todayDmy());
  /** undefined = not chosen yet, null = token only. */
  protected readonly startTime = signal<string | null | undefined>(undefined);
  protected readonly type = signal<AppointmentType>('new_visit');
  protected readonly source = signal<AppointmentSource>('phone');
  protected readonly reason = signal('');

  protected readonly slots = signal<DaySlots | null>(null);
  protected readonly slotsLoading = signal(false);
  protected readonly slotsError = signal<string | null>(null);

  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  protected readonly serverErrors = signal<Record<string, string[]>>({});
  protected readonly banner = signal<string | null>(null);

  private readonly ready = signal(false);
  private slotSub?: Subscription;

  protected readonly humanize = humanize;
  protected readonly inr = inr;
  protected readonly prettyDate = prettyDate;
  protected readonly minDate = dmyToInput(todayDmy());
  protected readonly dateInput = computed(() => dmyToInput(this.day()));
  protected readonly types: AppointmentType[] = ['new_visit', 'follow_up'];
  protected readonly sources: AppointmentSource[] = ['walk_in', 'phone', 'online'];

  protected readonly doctor = computed(() => this.doctors().find((d) => d.id === this.doctorId()) ?? null);
  protected readonly fee = computed(() => {
    const d = this.doctor();
    return d ? (this.type() === 'follow_up' ? d.follow_up_fee : d.consultation_fee) : null;
  });

  /** Slots, with the appointment being rescheduled shown as free (it is its own booking). */
  protected readonly slotList = computed(() => {
    const s = this.slots();
    const e = this.editing();
    if (!s) return [];
    return s.slots.map((x) =>
      e && e.doctor.id === this.doctorId() && e.appointment_date === this.day() && e.start_time === x.start_time ? { ...x, available: true } : x,
    );
  });
  protected readonly selectedSlot = computed(() => this.slotList().find((s) => s.start_time === this.startTime()) ?? null);
  protected readonly freeCount = computed(() => this.slotList().filter((s) => s.available).length);

  protected readonly timeLabel = computed(() => {
    const t = this.startTime();
    if (t === undefined) return null;
    if (t === null) return 'No fixed slot (token only)';
    const s = this.selectedSlot();
    return s ? `${s.start_time}–${s.end_time}` : t;
  });

  protected readonly missing = computed(() => ({
    patient: !this.patient(),
    doctor: !this.doctorId(),
    date: !DMY.test(this.day()),
    slot: this.startTime() === undefined,
  }));

  constructor() {
    afterNextRender(() => {
      this.api.activeDoctors().subscribe({
        next: (list) => {
          this.doctors.set(list);
          if (!this.doctorId() && list.length === 1) this.doctorId.set(list[0].id);
        },
        error: () => this.doctorsError.set(true),
      });
      this.ready.set(true);
    });

    // Query params → prefill.
    effect(() => {
      if (!this.ready()) return;
      const apptId = Number(this.appointment_id());
      const patientId = Number(this.patient_id());
      const date = this.date();
      untracked(() => {
        if (date && DMY.test(date) && !apptId) this.day.set(date);
        if (apptId) this.loadAppointment(apptId);
        else if (patientId && this.patient()?.id !== patientId) {
          this.api.patient(patientId).subscribe({ next: (p) => this.patient.set(p), error: () => this.toasts.error('Could not load that patient. Search for them below.') });
        }
      });
    });

    // Doctor / date → slots.
    effect(() => {
      if (!this.ready()) return;
      const id = this.doctorId();
      const day = this.day();
      untracked(() => this.loadSlots(id, day));
    });
  }

  private loadAppointment(id: number): void {
    this.loadingEdit.set(true);
    this.api
      .get(id)
      .pipe(finalize(() => this.loadingEdit.set(false)))
      .subscribe({
        next: (a) => {
          if (a.status !== 'booked') {
            this.banner.set(`This appointment is ${humanize(a.status).toLowerCase()} and can no longer be rescheduled.`);
          }
          this.editing.set(a);
          this.patient.set({
            id: a.patient.id, patient_code: a.patient.patient_code, full_name: a.patient.full_name, phone_number: a.patient.phone_number,
          } as Patient);
          this.doctorId.set(a.doctor.id);
          this.day.set(a.appointment_date);
          this.startTime.set(a.start_time);
          this.type.set(a.type);
          this.source.set(a.source);
          this.reason.set(a.reason ?? '');
        },
        error: (e) => this.toasts.error(e),
      });
  }

  protected loadSlots(doctorId: number | null, day: string): void {
    this.slotSub?.unsubscribe();
    this.slots.set(null);
    this.slotsError.set(null);
    if (!doctorId || !DMY.test(day)) return;
    this.slotsLoading.set(true);
    this.slotSub = this.api
      .slots(doctorId, day)
      .pipe(finalize(() => this.slotsLoading.set(false)))
      .subscribe({
        next: (s) => {
          this.slots.set(s);
          // Drop a picked slot that is no longer valid for this doctor/day.
          const t = this.startTime();
          if (t && !this.slotList().some((x) => x.start_time === t && x.available)) this.startTime.set(undefined);
        },
        error: (e) => this.slotsError.set(apiErrorMessage(e, 'Could not load slots.')),
      });
  }

  protected onDoctor(id: number | null): void {
    this.doctorId.set(id);
    this.clearError('doctor_id');
  }

  protected onDate(v: string): void {
    const dmy = inputToDmy(v);
    if (dmy) this.day.set(dmy);
    this.clearError('appointment_date');
  }

  protected pickSlot(t: string | null | undefined): void {
    this.startTime.set(t);
    this.banner.set(null);
    this.clearError('start_time');
  }

  protected onPatient(p: Patient | null): void {
    this.patient.set(p);
    this.clearError('patient_id');
  }

  protected clearError(key: string): void {
    if (this.serverErrors()[key]) this.serverErrors.update(({ [key]: _, ...rest }) => rest);
  }

  protected submit(): void {
    this.submitted.set(true);
    const m = this.missing();
    if (m.patient || m.doctor || m.date || m.slot) return;
    const start = this.startTime() ?? null;
    const body: AppointmentInput = {
      patient_id: this.patient()!.id,
      doctor_id: this.doctorId()!,
      appointment_date: this.day(),
      start_time: start,
      end_time: start ? (this.selectedSlot()?.end_time ?? null) : null,
      type: this.type(),
      source: this.source(),
      reason: this.reason().trim() || null,
    };
    const edit = this.editing();
    this.saving.set(true);
    this.serverErrors.set({});
    this.banner.set(null);
    (edit ? this.api.update(edit.id, body) : this.api.create(body)).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (a) => {
        this.toasts.ok(edit ? 'Appointment rescheduled' : `Booked · ${a.patient.full_name} · ${a.start_time ?? 'token only'}`);
        this.router.navigate(['/appointments'], { queryParams: { date: a.appointment_date } });
      },
      error: (e: unknown) => {
        const err = e instanceof HttpErrorResponse ? (e.error as Partial<ApiError> | null) : null;
        if (err?.error_code === 'SLOT_TAKEN') {
          const t = this.startTime();
          this.banner.set(`${t} was just booked by someone else. Pick another slot.`);
          this.toasts.error(`${t} is no longer available`);
          this.startTime.set(undefined);
          this.loadSlots(this.doctorId(), this.day());
        } else if (err?.error_code === 'VALIDATION_ERROR' && err.errors && Object.keys(err.errors).length) {
          this.serverErrors.set(err.errors);
          const first = Object.values(err.errors)[0]?.[0];
          this.banner.set(first ? first.charAt(0).toUpperCase() + first.slice(1) + '.' : 'Please fix the highlighted fields.');
        } else {
          this.toasts.error(e);
        }
      },
    });
  }
}
