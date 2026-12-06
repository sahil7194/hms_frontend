import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { FieldError } from '../../shared/ui/field-error';
import { Icon } from '../../shared/ui/icon';
import { passwordStrength } from '../../shared/util/account';

/** Password input with show/hide and an optional strength meter. */
@Component({
  selector: 'app-password-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, Icon, FieldError],
  template: `
    <label [for]="fieldId()" class="label">{{ label() }}</label>
    <div class="relative">
      <input [id]="fieldId()" [formControl]="control()" [type]="visible() ? 'text' : 'password'" [attr.autocomplete]="autocomplete()"
        class="input h-11 pr-11 text-[15px]" [attr.aria-invalid]="(control().touched && control().invalid) || !!server()?.length" />
      <button type="button" (click)="visible.set(!visible())" [attr.aria-label]="visible() ? 'Hide password' : 'Show password'"
        class="absolute top-1 right-1 inline-flex size-9 items-center justify-center rounded-md text-muted hover:text-ink">
        <app-icon [name]="visible() ? 'eyeOff' : 'eye'" />
      </button>
    </div>
    @if (meter()) {
      @let s = strength();
      <div class="mt-2 flex gap-1" aria-hidden="true">
        @for (i of [1, 2, 3, 4]; track i) {
          <span class="h-1 flex-1 rounded-full"
            [class]="i <= s.score ? (s.score === 1 ? 'bg-danger' : s.score === 2 ? 'bg-amber-500' : 'bg-primary') : 'bg-border'"></span>
        }
      </div>
      <p class="mt-1.5 text-[13px]" [class]="s.score === 1 ? 'text-danger' : 'text-muted'" aria-live="polite">{{ s.label || hint() }}</p>
    } @else if (hint() && !(control().touched && control().invalid) && !server()?.length) {
      <p class="mt-1.5 text-[13px] text-muted">{{ hint() }}</p>
    }
    <app-field-error [control]="control()" [server]="server()" [requiredText]="requiredText()" />
  `,
})
export class PasswordField implements OnInit {
  readonly control = input.required<FormControl<string>>();
  readonly fieldId = input.required<string>();
  readonly label = input('Password');
  readonly autocomplete = input('current-password');
  readonly meter = input(false);
  readonly hint = input('');
  readonly requiredText = input('Enter a password.');
  readonly server = input<string[] | undefined>();

  protected readonly visible = signal(false);
  private readonly value = signal('');
  protected readonly strength = computed(() => passwordStrength(this.value()));
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  ngOnInit(): void {
    const c = this.control();
    this.value.set(c.value);
    c.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((v) => this.value.set(v));
    c.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.cdr.markForCheck());
  }
}
