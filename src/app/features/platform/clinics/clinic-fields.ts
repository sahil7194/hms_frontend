import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FormControl, FormGroup, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ClinicUpdateInput, OrgType } from '../../../core/models';
import { FieldError } from '../../../shared/ui/field-error';

export const TIMEZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'America/New_York'];
export const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const E164 = /^\+[1-9]\d{7,14}$/;

export type ClinicProfileForm = FormGroup<{
  name: FormControl<string>;
  org_type: FormControl<OrgType>;
  timezone: FormControl<string>;
  email: FormControl<string>;
  phone_number: FormControl<string>;
  address: FormControl<string>;
  city: FormControl<string>;
  state: FormControl<string>;
  pin_code: FormControl<string>;
  gstin: FormControl<string>;
}>;

/** §B1.2 fields, used by onboarding and Edit profile. */
export function clinicProfileForm(fb: NonNullableFormBuilder): ClinicProfileForm {
  return fb.group({
    name: ['', [Validators.required, Validators.maxLength(150)]],
    org_type: fb.control<OrgType>('clinic'),
    timezone: ['Asia/Kolkata', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    phone_number: ['', [Validators.required, Validators.pattern(E164)]],
    address: ['', Validators.required],
    city: ['', Validators.required],
    state: ['', Validators.required],
    pin_code: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
    gstin: ['', Validators.pattern(GSTIN)],
  });
}

export const profileValue = (g: ClinicProfileForm): ClinicUpdateInput => {
  const v = g.getRawValue();
  return { ...v, name: v.name.trim(), email: v.email.trim(), gstin: v.gstin.trim().toUpperCase() || null };
};

@Component({
  selector: 'app-clinic-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, FieldError],
  template: `
    <div [formGroup]="group()" class="grid gap-4 sm:grid-cols-2">
      <div class="sm:col-span-2">
        <label for="c-name" class="label">Clinic name</label>
        <input id="c-name" formControlName="name" class="input h-10" />
        <app-field-error [control]="group().controls.name" [server]="errors()['name']" requiredText="Enter the clinic name." />
      </div>
      <ng-content />
      <div>
        <label for="c-type" class="label">Type</label>
        <select id="c-type" formControlName="org_type" class="input h-10">
          <option value="clinic">Clinic</option>
          <option value="small_hospital">Small hospital</option>
        </select>
      </div>
      <div>
        <label for="c-tz" class="label">Timezone</label>
        <select id="c-tz" formControlName="timezone" class="input h-10">
          @for (tz of timezones; track tz) { <option [value]="tz">{{ tz }}</option> }
        </select>
      </div>
      <div>
        <label for="c-email" class="label">Email</label>
        <input id="c-email" type="email" formControlName="email" class="input h-10" />
        <app-field-error [control]="group().controls.email" [server]="errors()['email']" requiredText="Enter the clinic email." />
      </div>
      <div>
        <label for="c-phone" class="label">Phone</label>
        <input id="c-phone" formControlName="phone_number" class="input h-10" placeholder="+919812345678" />
        @if (group().controls.phone_number.hasError('pattern') && group().controls.phone_number.touched) {
          <p class="mt-1.5 text-[13px] text-danger">Use E.164 format, e.g. +919812345678.</p>
        } @else {
          <app-field-error [control]="group().controls.phone_number" [server]="errors()['phone_number']" requiredText="Enter the clinic phone." />
        }
      </div>
      <div class="sm:col-span-2">
        <label for="c-address" class="label">Address</label>
        <input id="c-address" formControlName="address" class="input h-10" />
        <app-field-error [control]="group().controls.address" [server]="errors()['address']" requiredText="Enter the address." />
      </div>
      <div>
        <label for="c-city" class="label">City</label>
        <input id="c-city" formControlName="city" class="input h-10" />
        <app-field-error [control]="group().controls.city" [server]="errors()['city']" requiredText="Enter the city." />
      </div>
      <div>
        <label for="c-state" class="label">State</label>
        <input id="c-state" formControlName="state" class="input h-10" />
        <app-field-error [control]="group().controls.state" [server]="errors()['state']" requiredText="Enter the state." />
      </div>
      <div>
        <label for="c-pin" class="label">PIN code</label>
        <input id="c-pin" formControlName="pin_code" inputmode="numeric" maxlength="6" class="input h-10" />
        @if (group().controls.pin_code.hasError('pattern') && group().controls.pin_code.touched) {
          <p class="mt-1.5 text-[13px] text-danger">PIN code is 6 digits.</p>
        } @else {
          <app-field-error [control]="group().controls.pin_code" [server]="errors()['pin_code']" requiredText="Enter the PIN code." />
        }
      </div>
      <div>
        <label for="c-gstin" class="label">GSTIN <span class="font-normal text-muted">(optional)</span></label>
        <input id="c-gstin" formControlName="gstin" class="input h-10 font-mono uppercase" maxlength="15" placeholder="27ABCDE1234F1Z5" />
        @if (group().controls.gstin.hasError('pattern') && group().controls.gstin.touched) {
          <p class="mt-1.5 text-[13px] text-danger">Not a valid GSTIN.</p>
        } @else {
          <app-field-error [control]="group().controls.gstin" [server]="errors()['gstin']" />
        }
      </div>
    </div>
  `,
})
export class ClinicFields {
  readonly group = input.required<ClinicProfileForm>();
  readonly errors = input<Record<string, string[]>>({});
  protected readonly timezones = TIMEZONES;
}
