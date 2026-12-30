import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Badge palette from the design system (bg / fg / dot). Covers queue, appointment and clinic statuses. */
const TONES: Record<string, [bg: string, fg: string, dot: string]> = {
  waiting: ['#F1F5F9', '#334155', '#64748B'],
  called: ['#DBEAFE', '#1D4ED8', '#2563EB'],
  in_consultation: ['#EDE9FE', '#5B21B6', '#7C3AED'],
  completed: ['#DCFCE7', '#166534', '#16A34A'],
  skipped: ['#FEF3C7', '#92400E', '#D97706'],
  cancelled: ['#FEE2E2', '#991B1B', '#DC2626'],
  booked: ['#E0F2FE', '#075985', '#0284C7'],
  no_show: ['#F2F4F7', '#475467', '#98A2B3'],
  active: ['#DCFCE7', '#166534', '#16A34A'],
  suspended: ['#FEF3C7', '#92400E', '#D97706'],
  new: ['#E0F2FE', '#075985', '#0284C7'],
  contacted: ['#FEF3C7', '#92400E', '#D97706'],
  paused: ['#FEF3C7', '#92400E', '#D97706'],
  ended: ['#F2F4F7', '#475467', '#98A2B3'],
  closed: ['#F2F4F7', '#475467', '#98A2B3'],
  expired: ['#FEE2E2', '#991B1B', '#DC2626'],
  scheduled: ['#E0F2FE', '#075985', '#0284C7'],
  used_up: ['#FEF4E2', '#7A4B06', '#D97706'],
  checked_in: ['#DBEAFE', '#1D4ED8', '#2563EB'],
  draft: ['#FEF3C7', '#92400E', '#D97706'],
  provisioning: ['#E0F2FE', '#075985', '#0284C7'],
  trial: ['#E0F2FE', '#075985', '#0284C7'],
  issued: ['#E0F2FE', '#075985', '#0284C7'],
  partially_paid: ['#FEF3C7', '#92400E', '#D97706'],
  paid: ['#DCFCE7', '#166534', '#16A34A'],
  void: ['#F2F4F7', '#475467', '#98A2B3'],
  pending: ['#FEF3C7', '#92400E', '#D97706'],
  success: ['#DCFCE7', '#166534', '#16A34A'],
  failed: ['#FEE2E2', '#991B1B', '#DC2626'],
  refunded: ['#F2F4F7', '#475467', '#98A2B3'],
  inactive: ['#F2F4F7', '#475467', '#98A2B3'],
};

@Component({
  selector: 'app-status-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex' },
  template: `<span class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap"
    [style.background]="tone()[0]" [style.color]="tone()[1]">
    <span class="size-1.5 rounded-full" [style.background]="tone()[2]"></span>{{ label() }}</span>`,
})
export class StatusBadge {
  readonly status = input.required<string>();
  /** Override the text (defaults to the humanised status). */
  readonly text = input<string>();
  protected readonly tone = computed(() => TONES[this.status()] ?? TONES['no_show']);
  protected readonly label = computed(() => {
    if (this.text()) return this.text()!;
    const s = this.status().replace(/_/g, ' ');
    return s.charAt(0).toUpperCase() + s.slice(1);
  });
}
