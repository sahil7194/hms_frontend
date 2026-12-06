import { ChangeDetectionStrategy, ChangeDetectorRef, Component, effect, inject, input } from '@angular/core';
import { AbstractControl } from '@angular/forms';

/**
 * Shows a control's error once touched, plus server-side 422 messages.
 * <app-field-error [control]="form.controls.first_name" [server]="serverErrors()['first_name']" />
 */
@Component({
  selector: 'app-field-error',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (message(); as m) { <p class="mt-1.5 text-[13px] text-danger">{{ m }}</p> }
  `,
})
export class FieldError {
  readonly control = input<AbstractControl | null>(null);
  readonly server = input<string[] | undefined>();
  /** Text for the "required" error. */
  readonly requiredText = input('This field is required.');

  constructor() {
    // OnPush: re-render when the control is touched / revalidated (e.g. markAllAsTouched on submit).
    const cdr = inject(ChangeDetectorRef);
    effect((onCleanup) => {
      const sub = this.control()?.events.subscribe(() => cdr.markForCheck());
      onCleanup(() => sub?.unsubscribe());
    });
  }

  protected message(): string | null {
    const s = this.server();
    if (s?.length) return s[0].charAt(0).toUpperCase() + s[0].slice(1);
    const c = this.control();
    if (!c || !c.touched || !c.errors) return null;
    if (c.errors['required']) return this.requiredText();
    if (c.errors['email']) return 'Enter a valid email.';
    if (c.errors['pattern']) return 'Check the format.';
    if (c.errors['min']) return `Must be at least ${c.errors['min'].min}.`;
    if (c.errors['max']) return `Must be at most ${c.errors['max'].max}.`;
    if (c.errors['mismatch']) return 'Passwords don’t match.';
    if (c.errors['minlength']) return `At least ${c.errors['minlength'].requiredLength} characters.`;
    return 'Invalid value.';
  }
}
