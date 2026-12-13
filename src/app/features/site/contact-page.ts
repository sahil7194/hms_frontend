import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { FieldError } from '../../shared/ui/field-error';
import { Icon, IconName } from '../../shared/ui/icon';
import { HeroRibbon } from './site-ui';

/** 10-digit Indian mobile, optionally prefixed with +91; "98765 43210" and "9876543210" both pass. */
const MOBILE = /^(\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}$/;

@Component({
  selector: 'app-contact-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, Icon, FieldError, HeroRibbon],
  template: `
    <section class="relative overflow-hidden bg-white">
      <app-hero-ribbon />
      <div class="relative mx-auto flex max-w-[1200px] flex-wrap gap-14 border-x border-dashed border-border/80 px-6 pt-20 pb-24 md:pt-24 md:pb-[120px]">
        <div class="min-w-0 flex-[1_1_400px]">
          <p class="eyebrow">Contact us</p>
          <h1 class="mb-8 font-display text-[38px] leading-[1.1] font-semibold tracking-[-0.025em] text-navy md:text-[52px]">
            Let’s talk about your clinic. <span class="text-navy-muted">Questions, a demo or help with your account — we’re here.</span>
          </h1>
          <ul>
            @for (c of channels; track c.title) {
              <li class="flex gap-4 border-t border-border/70 py-[22px]">
                <span class="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary"><app-icon [name]="c.icon" [size]="22" /></span>
                <div><p class="font-semibold text-navy">{{ c.title }}</p><p class="text-[15px] text-slate-600">{{ c.value }}</p></div>
              </li>
            }
          </ul>
          <div class="mt-4 rounded-2xl border border-border/70 bg-bg p-6">
            <p class="mb-3.5 font-semibold text-navy">What happens next</p>
            <ol class="flex flex-col gap-3 text-[15px]">
              @for (s of nextSteps; track s.title; let i = $index) {
                <li class="flex gap-3.5">
                  <span class="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-navy text-[13px] font-bold text-white">{{ i + 1 }}</span>
                  <span><strong class="text-navy">{{ s.title }}.</strong> <span class="text-slate-600">{{ s.text }}</span></span>
                </li>
              }
            </ol>
          </div>
        </div>

        <div class="min-w-0 flex-[1_1_520px] self-start rounded-3xl border border-border bg-white p-7 shadow-[0_40px_80px_-24px_rgba(23,59,87,0.22)] md:p-10">
          @if (sent()) {
            <div role="status" class="flex flex-col items-start gap-4 py-6">
              <span class="inline-flex size-14 items-center justify-center rounded-full bg-primary-soft text-primary"><app-icon name="check" [size]="28" [stroke]="2.4" /></span>
              <h2 class="font-display text-2xl font-semibold text-navy">Thanks, {{ sent() }}!</h2>
              <p class="text-slate-600">We’ve got your message and will get back to you soon.</p>
              <div class="mt-2 flex flex-wrap gap-3">
                <a routerLink="/" class="btn-pill bg-navy text-white hover:bg-navy-deep">Back to home</a>
                <button type="button" class="btn-pill border border-slate-300 text-navy hover:border-navy" (click)="reset()">Send another message</button>
              </div>
            </div>
          } @else {
            <form [formGroup]="form" (ngSubmit)="submit()" novalidate class="grid gap-5 sm:grid-cols-2">
              <div class="sm:col-span-2">
                <h2 class="mb-1 font-display text-2xl font-semibold text-navy">Send us a message</h2>
                <p class="text-[15px] text-slate-600">All fields are required.</p>
              </div>
              <div>
                <label for="c-name" class="label">Full name</label>
                <input id="c-name" formControlName="name" autocomplete="name" class="input h-11 text-[15px]" />
                <app-field-error [control]="form.controls.name" requiredText="Enter your name." />
              </div>
              <div>
                <label for="c-org" class="label">Hospital / clinic name</label>
                <input id="c-org" formControlName="organisation" autocomplete="organization" class="input h-11 text-[15px]" />
                <app-field-error [control]="form.controls.organisation" requiredText="Enter your hospital or clinic name." />
              </div>
              <div>
                <label for="c-email" class="label">Email</label>
                <input id="c-email" type="email" formControlName="email" autocomplete="email" class="input h-11 text-[15px]" />
                <app-field-error [control]="form.controls.email" requiredText="Enter your email." />
              </div>
              <div>
                <label for="c-phone" class="label">Mobile number</label>
                <input id="c-phone" type="tel" formControlName="phone" autocomplete="tel" placeholder="98765 43210" class="input h-11 text-[15px]" />
                <app-field-error [control]="form.controls.phone" requiredText="Enter your mobile number." />
              </div>
              <fieldset class="sm:col-span-2">
                <legend class="label">I am a</legend>
                <div class="flex flex-wrap gap-2">
                  @for (r of roles; track r) {
                    <label class="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-medium text-navy transition-colors"
                      [class]="form.controls.role.value === r ? 'border-primary bg-primary-soft' : 'border-slate-300 hover:border-navy'">
                      <input type="radio" formControlName="role" [value]="r" class="accent-primary" />{{ r }}
                    </label>
                  }
                </div>
              </fieldset>
              <div class="sm:col-span-2">
                <label for="c-topic" class="label">I’m interested in</label>
                <select id="c-topic" formControlName="topic" class="input h-11 text-[15px]">
                  @for (t of topics; track t) { <option [value]="t">{{ t }}</option> }
                </select>
              </div>
              <div class="sm:col-span-2">
                <label for="c-message" class="label">Message</label>
                <textarea id="c-message" formControlName="message" rows="5" class="input h-auto resize-y py-2.5 text-[15px]"></textarea>
                <app-field-error [control]="form.controls.message" requiredText="Tell us a little about what you need." />
              </div>
              <p class="text-[13px] text-muted sm:col-span-2">
                By sending this form you agree to our <a routerLink="/privacy" class="font-semibold text-primary hover:text-primary-hover">Privacy policy</a>.
              </p>
              <button type="submit" class="btn-pill h-[52px] bg-primary text-base text-white hover:bg-primary-hover sm:col-span-2">
                Send message <app-icon name="arrowRight" />
              </button>
            </form>
          }
        </div>
      </div>
    </section>
  `,
})
export class ContactPage {
  private readonly fb = inject(NonNullableFormBuilder);

  // Contact details and reply time are placeholders until the business confirms them.
  protected readonly channels: { icon: IconName; title: string; value: string }[] = [
    { icon: 'mail', title: 'Email', value: '[support@aarogyabuddy.com]' },
    { icon: 'phoneCall', title: 'Phone', value: '[+91 00000 00000] · [Mon–Sat, 9 AM–7 PM]' },
    { icon: 'mapPin', title: 'Registered office', value: '[Legal Company Name], [Registered Office Address]' },
  ];
  protected readonly nextSteps = [
    { title: 'Reply', text: 'We get back to you within [1 business day].' },
    { title: 'Walkthrough', text: 'A short demo built around your clinic’s workflow.' },
    { title: 'Set up', text: 'We help you add doctors, staff and your first patients.' },
  ];
  protected readonly roles = ['Doctor', 'Clinic', 'Hospital', 'Other'];
  protected readonly topics = ['Booking a demo', 'Pricing', 'Support with my account', 'Something else'];

  protected readonly form = this.fb.group({
    name: ['', Validators.required],
    organisation: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', [Validators.required, Validators.pattern(MOBILE)]],
    role: ['Doctor'],
    topic: [this.topics[0]],
    message: ['', Validators.required],
  });
  /** First name of the sender once the message is accepted. */
  protected readonly sent = signal<string | null>(null);

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    // TODO: no contact / lead endpoint exists yet — wire it here when the backend adds one.
    this.sent.set(this.form.controls.name.value.trim().split(/\s+/)[0]);
  }

  reset(): void {
    this.form.reset();
    this.sent.set(null);
  }
}
