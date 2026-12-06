import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, input, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { apiErrorMessage } from '../../../core/api/api-error';
import { PatientsService } from '../../../core/api/patients.service';
import { ApiError, BloodGroup, Gender, Patient, PatientInput, PatientRef } from '../../../core/models';
import { FieldError } from '../../../shared/ui/field-error';
import { Icon } from '../../../shared/ui/icon';
import { ToastService } from '../../../shared/ui/toast';
import { dmyToInput, inputToDmy, prettyPhone, todayDmy } from '../../../shared/util/format';

const BLOOD_GROUPS: BloodGroup[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const GENDERS: { value: Gender; label: string }[] = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'other', label: 'Other' },
];

/** "98123 45678" / "+91 98123 45678" → "+919812345678"; anything else passes through for the server to judge. */
export function toE164(raw: string | null | undefined): string | null {
  const s = (raw ?? '').replace(/[\s()-]/g, '');
  if (!s) return null;
  if (/^\d{10}$/.test(s)) return '+91' + s;
  if (/^0\d{10}$/.test(s)) return '+91' + s.slice(1);
  if (/^91\d{10}$/.test(s)) return '+' + s;
  return s;
}

const phoneValidator = (c: AbstractControl): ValidationErrors | null => {
  const v = toE164(c.value);
  return !v || /^\+\d{10,15}$/.test(v) ? null : { pattern: true };
};

const pastDate = (c: AbstractControl): ValidationErrors | null =>
  c.value && c.value > dmyToInput(todayDmy()) ? { future: true } : null;

@Component({
  selector: 'app-patient-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, Icon, FieldError],
  templateUrl: './patient-form.html',
})
export class PatientForm {
  private readonly api = inject(PatientsService);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);

  /** Route param (`:id/edit`); absent on `new`. */
  readonly id = input<string>();
  protected readonly isEdit = computed(() => !!this.id());

  protected readonly bloodGroups = BLOOD_GROUPS;
  protected readonly genders = GENDERS;
  protected readonly maxDob = dmyToInput(todayDmy());
  protected readonly phone = prettyPhone;

  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly serverErrors = signal<Record<string, string[]>>({});
  protected readonly patientCode = signal<string | null>(null);
  /** After create: the new patient + same-phone matches to review. */
  protected readonly created = signal<{ patient: Patient; duplicates: PatientRef[] } | null>(null);

  protected readonly form = new FormGroup({
    first_name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    last_name: new FormControl('', { nonNullable: true }),
    gender: new FormControl<Gender | ''>('', { nonNullable: true, validators: Validators.required }),
    dob_known: new FormControl(true, { nonNullable: true }),
    /** YYYY-MM-DD (native date input). */
    date_of_birth: new FormControl('', { nonNullable: true, validators: [Validators.required, pastDate] }),
    age_years: new FormControl<number | null>(null, { validators: [Validators.min(0), Validators.max(130)] }),
    phone_number: new FormControl('', { nonNullable: true, validators: [Validators.required, phoneValidator] }),
    email: new FormControl('', { nonNullable: true, validators: Validators.email }),
    address: new FormControl('', { nonNullable: true }),
    city: new FormControl('', { nonNullable: true }),
    pin_code: new FormControl('', { nonNullable: true, validators: Validators.pattern(/^\d{6}$/) }),
    blood_group: new FormControl<BloodGroup | null>(null),
    allergies: new FormControl('', { nonNullable: true }),
    abha_number: new FormControl('', { nonNullable: true }),
    emergency_contact_name: new FormControl('', { nonNullable: true }),
    emergency_contact_phone: new FormControl('', { nonNullable: true, validators: phoneValidator }),
    notes: new FormControl('', { nonNullable: true }),
  });
  protected readonly c = this.form.controls;
  protected readonly dobKnown = signal(true);
  protected readonly gender = signal<Gender | ''>('');
  protected readonly blood = signal<BloodGroup | null>(null);

  /** Live age preview under the DOB field. */
  protected readonly agePreview = signal<number | null>(null);

  constructor() {
    this.c.date_of_birth.valueChanges.subscribe((v) => this.agePreview.set(v ? ageFrom(v) : null));
    afterNextRender(() => {
      const id = this.id();
      if (id) this.load(id);
    });
  }

  load(id: string): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.api
      .get(id)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (p) => {
          this.patientCode.set(p.patient_code);
          this.form.patchValue({
            first_name: p.first_name, last_name: p.last_name ?? '', gender: p.gender, date_of_birth: dmyToInput(p.date_of_birth),
            age_years: p.date_of_birth ? null : p.age_years, phone_number: p.phone_number, email: p.email ?? '',
            address: p.address ?? '', city: p.city ?? '', pin_code: p.pin_code ?? '', blood_group: p.blood_group,
            allergies: p.allergies ?? '', abha_number: p.abha_number ?? '', emergency_contact_name: p.emergency_contact_name ?? '',
            emergency_contact_phone: p.emergency_contact_phone ?? '', notes: p.notes ?? '',
          });
          this.gender.set(p.gender);
          this.blood.set(p.blood_group);
          this.setDobKnown(!!p.date_of_birth);
        },
        error: (e) => this.loadError.set(apiErrorMessage(e)),
      });
  }

  setGender(g: Gender): void {
    this.c.gender.setValue(g);
    this.c.gender.markAsTouched();
    this.gender.set(g);
    this.clearServer('gender');
  }

  setBlood(b: BloodGroup): void {
    const next = this.blood() === b ? null : b;
    this.c.blood_group.setValue(next);
    this.blood.set(next);
  }

  setDobKnown(known: boolean): void {
    this.dobKnown.set(known);
    this.c.dob_known.setValue(known);
    const { date_of_birth: dob, age_years: age } = this.c;
    if (known) {
      dob.setValidators([Validators.required, pastDate]);
      age.setValidators([Validators.min(0), Validators.max(130)]);
    } else {
      dob.setValidators(pastDate);
      age.setValidators([Validators.required, Validators.min(0), Validators.max(130)]);
    }
    dob.updateValueAndValidity();
    age.updateValueAndValidity();
    this.clearServer('date_of_birth');
    this.clearServer('age_years');
  }

  clearServer(field: string): void {
    if (!this.serverErrors()[field]) return;
    this.serverErrors.update(({ [field]: _gone, ...rest }) => rest);
  }

  submit(): void {
    this.formError.set(null);
    this.serverErrors.set({});
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.formError.set('Fix the highlighted fields and try again.');
      return;
    }
    const v = this.form.getRawValue();
    const blank = (s: string) => s.trim() || null;
    const body: PatientInput = {
      first_name: v.first_name.trim(),
      last_name: blank(v.last_name),
      gender: v.gender as Gender,
      date_of_birth: v.dob_known ? inputToDmy(v.date_of_birth) : null,
      age_years: v.dob_known ? null : v.age_years,
      phone_number: toE164(v.phone_number) ?? '',
      email: blank(v.email),
      blood_group: v.blood_group,
      address: blank(v.address),
      city: blank(v.city),
      pin_code: blank(v.pin_code),
      abha_number: blank(v.abha_number),
      emergency_contact_name: blank(v.emergency_contact_name),
      emergency_contact_phone: toE164(v.emergency_contact_phone),
      allergies: blank(v.allergies),
      notes: blank(v.notes),
    };
    this.saving.set(true);
    const id = this.id();
    if (id) {
      this.api
        .update(id, body)
        .pipe(finalize(() => this.saving.set(false)))
        .subscribe({
          next: (p) => {
            this.toasts.ok(`${p.full_name} updated`);
            this.router.navigate(['/patients', p.id]);
          },
          error: (e) => this.onError(e),
        });
    } else {
      this.api
        .create(body)
        .pipe(finalize(() => this.saving.set(false)))
        .subscribe({
          next: ({ patient, possibleDuplicates }) => {
            this.toasts.ok(`${patient.full_name} registered as ${patient.patient_code}`);
            if (possibleDuplicates.length) {
              this.created.set({ patient, duplicates: possibleDuplicates });
              window.scrollTo({ top: 0, behavior: 'smooth' });
            } else this.router.navigate(['/patients', patient.id]);
          },
          error: (e) => this.onError(e),
        });
    }
  }

  private onError(e: unknown): void {
    const body = e instanceof HttpErrorResponse ? (e.error as Partial<ApiError> | null) : null;
    if (e instanceof HttpErrorResponse && e.status === 422 && body?.errors) {
      this.serverErrors.set(body.errors);
      this.form.markAllAsTouched();
      this.formError.set('Some fields need attention.');
    } else {
      this.formError.set(apiErrorMessage(e));
    }
  }
}

/** YYYY-MM-DD → completed years. */
function ageFrom(iso: string): number | null {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return null;
  const now = new Date();
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age--;
  return age >= 0 ? age : null;
}
