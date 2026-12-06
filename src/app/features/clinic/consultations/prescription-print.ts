import { ChangeDetectionStrategy, Component, afterNextRender, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { catchError, of } from 'rxjs';
import { ConsultationsService } from '../../../core/api/consultations.service';
import { AuthService } from '../../../core/auth/auth.service';
import { environment } from '../../../core/environment';
import { Consultation } from '../../../core/models';
import { humanize } from '../../../shared/util/format';

/** A4 prescription (794×1123 on screen). Header/footer from clinic settings; falls back to the clinic name. */
@Component({
  selector: 'app-prescription-print',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './prescription-print.html',
  styles: ['@page { size: A4; margin: 14mm 16mm; }'],
})
export class PrescriptionPrint {
  private readonly api = inject(ConsultationsService);
  private readonly auth = inject(AuthService);

  readonly id = input.required<string>();

  protected readonly humanize = humanize;
  protected readonly c = signal<Consultation | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly header = signal<string[]>([]);
  protected readonly footer = signal<string>('');
  private readonly ready = signal(false);

  protected readonly title = computed(() => this.header()[0] ?? this.auth.clinic()?.name ?? 'Clinic');
  protected readonly subLines = computed(() => this.header().slice(1));
  protected readonly vitalsLine = computed(() => {
    const v = this.c()?.vitals;
    if (!v) return [];
    const out: [string, string][] = [];
    if (v.temperature_c != null) out.push(['Temp', `${v.temperature_c} °C`]);
    if (v.bp_systolic != null && v.bp_diastolic != null) out.push(['BP', `${v.bp_systolic}/${v.bp_diastolic}`]);
    if (v.pulse_bpm != null) out.push(['Pulse', `${v.pulse_bpm}`]);
    if (v.spo2_percent != null) out.push(['SpO₂', `${v.spo2_percent} %`]);
    if (v.respiratory_rate != null) out.push(['RR', `${v.respiratory_rate}/min`]);
    if (v.weight_kg != null) out.push(['Wt', `${v.weight_kg} kg`]);
    if (v.height_cm != null) out.push(['Ht', `${v.height_cm} cm`]);
    if (v.bmi != null) out.push(['BMI', `${v.bmi}`]);
    return out;
  });
  protected readonly items = computed(() => [...(this.c()?.prescription_items ?? [])].sort((a, b) => a.sort_order - b.sort_order));
  protected readonly complaint = computed(() => [this.c()?.chief_complaint, this.c()?.history].filter(Boolean).join(' · '));

  constructor() {
    afterNextRender(() => {
      this.ready.set(true);
      this.api
        .settings()
        .pipe(catchError(() => of(null)))
        .subscribe((s) => {
          const lines = (s?.prescription_header ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
          this.header.set(lines);
          this.footer.set(s?.prescription_footer ?? '');
        });
    });
    effect(() => {
      const id = Number(this.id());
      if (!this.ready() || !id) return;
      untracked(() => this.load(id));
    });
  }

  private load(id: number): void {
    const snap = this.mockSnapshot(id);
    if (snap) {
      this.c.set(snap);
      return;
    }
    this.api.get(id).subscribe({
      next: (c) => this.c.set(c),
      error: () => this.error.set('Could not load this prescription.'),
    });
  }

  /** Dev only: the workspace leaves a snapshot because the in-memory mock DB does not survive into a new tab. */
  private mockSnapshot(id: number): Consultation | null {
    if (!environment.useMockApi) return null;
    try {
      return JSON.parse(localStorage.getItem(`print.consultation.${id}`) ?? 'null');
    } catch {
      return null;
    }
  }

  print(): void {
    window.print();
  }

  close(): void {
    window.close();
  }

  protected sex(g: string): string {
    return g === 'male' ? 'M' : g === 'female' ? 'F' : 'O';
  }
}
