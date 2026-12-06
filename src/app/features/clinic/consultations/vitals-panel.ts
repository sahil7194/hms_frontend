import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { ConsultationsService } from '../../../core/api/consultations.service';
import { ApiError, Vitals, VitalsInput } from '../../../core/models';
import { FieldError } from '../../../shared/ui/field-error';
import { ToastService } from '../../../shared/ui/toast';
import { timeOf } from '../../../shared/util/format';

type Key = keyof VitalsInput;

interface FieldDef {
  key: Key;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: string;
}

const FIELDS: FieldDef[] = [
  { key: 'temperature_c', label: 'Temperature', unit: '°C', min: 30, max: 45, step: '0.1' },
  { key: 'pulse_bpm', label: 'Pulse', unit: 'bpm', min: 20, max: 250, step: '1' },
  { key: 'bp_systolic', label: 'BP systolic', unit: 'mmHg', min: 50, max: 280, step: '1' },
  { key: 'bp_diastolic', label: 'BP diastolic', unit: 'mmHg', min: 20, max: 200, step: '1' },
  { key: 'spo2_percent', label: 'SpO₂', unit: '%', min: 0, max: 100, step: '1' },
  { key: 'respiratory_rate', label: 'Resp. rate', unit: '/min', min: 4, max: 80, step: '1' },
  { key: 'weight_kg', label: 'Weight', unit: 'kg', min: 0.5, max: 350, step: '0.1' },
  { key: 'height_cm', label: 'Height', unit: 'cm', min: 30, max: 250, step: '0.1' },
];

const bmiOf = (h: number | null, w: number | null) => (h && w ? Math.round((w / (h / 100) ** 2) * 10) / 10 : null);

/** Abnormal reading → red tile. */
function abnormal(k: string, v: number | null): boolean {
  if (v == null) return false;
  switch (k) {
    case 'temperature_c': return v >= 37.5 || v < 35;
    case 'pulse_bpm': return v > 100 || v < 50;
    case 'spo2_percent': return v < 94;
    case 'bp': return false;
    case 'respiratory_rate': return v > 24 || v < 10;
    case 'bmi': return v >= 30 || v < 18.5;
    default: return false;
  }
}

function bpOrder(g: AbstractControl): ValidationErrors | null {
  const s = g.get('bp_systolic')?.value;
  const d = g.get('bp_diastolic')?.value;
  return s != null && d != null && s !== '' && d !== '' && Number(d) >= Number(s) ? { bpOrder: true } : null;
}

/** Vitals card: tiles when read-only, inputs while recording (perm vitals.record, draft only). */
@Component({
  selector: 'app-vitals-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, FieldError],
  templateUrl: './vitals-panel.html',
})
export class VitalsPanel {
  private readonly api = inject(ConsultationsService);
  private readonly toasts = inject(ToastService);

  readonly consultationId = input.required<number>();
  readonly vitals = input<Vitals | null>(null);
  readonly editable = input(false);
  readonly saved = output<Vitals>();

  protected readonly fields = FIELDS;
  protected readonly editing = signal(false);
  protected readonly saving = signal(false);
  protected readonly serverErrors = signal<Record<string, string[]>>({});

  protected readonly form = new FormGroup(
    Object.fromEntries(FIELDS.map((f) => [f.key, new FormControl<number | null>(null, [Validators.min(f.min), Validators.max(f.max)])])) as Record<Key, FormControl<number | null>>,
    { validators: bpOrder },
  );
  private readonly values = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  protected readonly liveBmi = computed(() => {
    const v = this.values() as Partial<Record<Key, number | null>>;
    return bmiOf(num(v.height_cm), num(v.weight_kg));
  });

  protected readonly tiles = computed(() => {
    const v = this.vitals();
    if (!v) return [];
    const bp = v.bp_systolic != null || v.bp_diastolic != null ? `${v.bp_systolic ?? '–'}/${v.bp_diastolic ?? '–'}` : null;
    const bpHigh = (v.bp_systolic ?? 0) >= 140 || (v.bp_diastolic ?? 0) >= 90;
    return [
      { label: 'Temperature', value: v.temperature_c, unit: '°C', hi: abnormal('temperature_c', v.temperature_c) },
      { label: 'Pulse', value: v.pulse_bpm, unit: 'bpm', hi: abnormal('pulse_bpm', v.pulse_bpm) },
      { label: 'BP', value: bp, unit: 'mmHg', hi: bpHigh },
      { label: 'SpO₂', value: v.spo2_percent, unit: '%', hi: abnormal('spo2_percent', v.spo2_percent) },
      { label: 'Weight', value: v.weight_kg, unit: 'kg', hi: false },
      { label: 'Height', value: v.height_cm, unit: 'cm', hi: false },
      { label: 'BMI', value: v.bmi ?? bmiOf(v.height_cm, v.weight_kg), unit: 'computed', hi: abnormal('bmi', v.bmi) },
      { label: 'Resp. rate', value: v.respiratory_rate, unit: '/min', hi: abnormal('respiratory_rate', v.respiratory_rate) },
    ];
  });
  protected readonly recordedBy = computed(() => {
    const v = this.vitals();
    return v ? `${v.recorded_by.name} · ${timeOf(v.recorded_at)}` : '';
  });

  constructor() {
    // Leave edit mode when the consultation locks.
    effect(() => {
      if (!this.editable()) this.editing.set(false);
    });
  }

  startEdit(): void {
    const v = this.vitals();
    this.form.reset(Object.fromEntries(FIELDS.map((f) => [f.key, v?.[f.key] ?? null])));
    this.serverErrors.set({});
    this.editing.set(true);
  }

  save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const raw = this.form.getRawValue() as Record<Key, unknown>;
    const body = Object.fromEntries(FIELDS.map((f) => [f.key, num(raw[f.key])])) as unknown as VitalsInput;
    this.saving.set(true);
    this.serverErrors.set({});
    this.api
      .saveVitals(this.consultationId(), body)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (v) => {
          this.saved.emit(v);
          this.editing.set(false);
          this.toasts.ok('Vitals saved');
        },
        error: (e) => {
          if (e instanceof HttpErrorResponse && e.status === 422) this.serverErrors.set((e.error as ApiError | null)?.errors ?? {});
          else this.toasts.error(e);
        },
      });
  }

  protected err(k: Key): string[] | undefined {
    if (k === 'bp_diastolic' && this.form.hasError('bpOrder')) return ['Diastolic must be lower than systolic.'];
    return this.serverErrors()[k];
  }
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}
