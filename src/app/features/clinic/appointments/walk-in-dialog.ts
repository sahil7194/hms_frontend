import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AppointmentsService } from '../../../core/api/appointments.service';
import { apiErrorMessage } from '../../../core/api/api-error';
import { Doctor, Patient, QueueToken } from '../../../core/models';
import { Modal } from '../../../shared/ui/modal';
import { ToastService } from '../../../shared/ui/toast';
import { PatientPicker } from './patient-picker';

/**
 * Walk-in token (POST /queue/tokens, contract §C5.1).
 * <app-walk-in-dialog [open]="show()" [doctorId]="doctorId()" (closed)="show.set(false)" (created)="onToken($event)" />
 */
@Component({
  selector: 'app-walk-in-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Modal, PatientPicker],
  template: `
    <app-modal [open]="open()" title="Walk-in token" subtitle="Adds the patient to today’s queue" (closed)="close()">
      <div class="flex flex-col gap-4">
        <div>
          <label class="label" for="walkin-patient">Patient</label>
          <app-patient-picker [patient]="patient()" (patientChange)="patient.set($event); error.set(null)" inputId="walkin-patient" />
          @if (tried() && !patient()) { <p class="mt-1.5 text-[13px] text-danger">Select a patient.</p> }
          <p class="mt-1.5 text-[13px] text-muted">New patient? <a routerLink="/patients/new" class="font-semibold text-primary hover:text-primary-hover" (click)="close()">Register first</a></p>
        </div>

        <div>
          <label class="label" for="walkin-doctor">Doctor</label>
          <select id="walkin-doctor" class="input h-10" [ngModel]="doctor()" (ngModelChange)="doctor.set($event); error.set(null)">
            <option [ngValue]="null" disabled>Select doctor</option>
            @for (d of doctors(); track d.id) { <option [ngValue]="d.id">{{ d.name }} · {{ d.specialization }}</option> }
          </select>
          @if (doctorsError()) { <p class="mt-1.5 text-[13px] text-danger">Could not load doctors.</p> }
          @if (tried() && !doctor()) { <p class="mt-1.5 text-[13px] text-danger">Select a doctor.</p> }
        </div>

        <fieldset>
          <legend class="label">Priority</legend>
          <div class="flex gap-1 rounded-[10px] bg-[#EEF0F3] p-1" role="radiogroup" aria-label="Priority">
            @for (opt of priorities; track opt.value) {
              <button type="button" role="radio" [attr.aria-checked]="priority() === opt.value" (click)="priority.set(opt.value)"
                class="h-8 flex-1 rounded-[7px] text-[13px]"
                [class]="priority() === opt.value ? 'bg-white font-semibold text-ink shadow-[0_1px_2px_rgba(16,24,40,0.08)]' : 'font-medium text-slate-600 hover:text-ink'">
                {{ opt.label }}
              </button>
            }
          </div>
          <p class="mt-1.5 text-xs text-muted">Priority tokens jump ahead of normal ones (elderly, emergency).</p>
        </fieldset>

        @if (error(); as msg) {
          <div role="alert" class="rounded-md border border-[#FECDCA] bg-[#FEF3F2] px-3.5 py-2.5 text-[13px] text-[#912018]">{{ msg }}</div>
        }
      </div>
      <ng-container footer>
        <button type="button" class="btn-outline h-10" (click)="close()">Cancel</button>
        <button type="button" class="btn-primary h-10" [disabled]="saving()" (click)="submit()">{{ saving() ? 'Issuing…' : 'Issue token' }}</button>
      </ng-container>
    </app-modal>
  `,
})
export class WalkInDialog {
  private readonly api = inject(AppointmentsService);
  private readonly toasts = inject(ToastService);

  readonly open = input(false);
  readonly doctorId = input<number | null | undefined>();
  readonly closed = output<void>();
  readonly created = output<QueueToken>();

  protected readonly doctors = signal<Doctor[]>([]);
  protected readonly doctorsError = signal(false);
  protected readonly patient = signal<Patient | null>(null);
  protected readonly doctor = signal<number | null>(null);
  protected readonly priority = signal(0);
  protected readonly saving = signal(false);
  protected readonly tried = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly priorities = [
    { value: 0, label: 'Normal' },
    { value: 10, label: 'Priority' },
  ];

  private loaded = false;

  constructor() {
    // Reset each time the dialog opens; fetch doctors once.
    effect(() => {
      if (!this.open()) return;
      const preset = this.doctorId() ?? null;
      untracked(() => {
        this.patient.set(null);
        this.priority.set(0);
        this.tried.set(false);
        this.error.set(null);
        this.doctor.set(preset);
        if (!this.loaded) this.loadDoctors();
      });
    });
  }

  private loadDoctors(): void {
    this.loaded = true;
    this.api.activeDoctors().subscribe({
      next: (list) => {
        this.doctors.set(list);
        if (!this.doctor() && list.length === 1) this.doctor.set(list[0].id);
      },
      error: () => {
        this.loaded = false;
        this.doctorsError.set(true);
      },
    });
  }

  protected close(): void {
    if (this.open()) this.closed.emit();
  }

  protected submit(): void {
    this.tried.set(true);
    const p = this.patient();
    const d = this.doctor();
    if (!p || !d) return;
    this.saving.set(true);
    this.error.set(null);
    this.api
      .createWalkIn(p.id, d, this.priority())
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (t) => {
          this.toasts.ok(`Token #${t.token_number} · ${t.patient.full_name}`);
          this.created.emit(t);
          this.closed.emit();
        },
        error: (e) => this.error.set(apiErrorMessage(e)),
      });
  }
}
