import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon, IconName } from '../../shared/ui/icon';
import { PageHero, SectionHeading } from './site-ui';

@Component({
  selector: 'app-about-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, PageHero, SectionHeading],
  template: `
    <app-page-hero eyebrow="About us" title="Making Healthcare More Connected."
      lead="Healthcare is an important part of everyone’s life, but managing the everyday processes around it can often be complicated.">
      <p class="mt-7 max-w-[640px] text-lg text-slate-600">
        At AarogyaBuddy, we believe technology can make these processes simpler and more organised. Our aim is to bring hospitals,
        doctors and patients closer through a connected healthcare platform.
      </p>
    </app-page-hero>

    <section class="bg-bg">
      <div class="mx-auto flex max-w-[1200px] flex-wrap gap-6 border-x border-dashed border-border px-6 py-24 md:py-[120px]">
        <article class="flex min-w-0 flex-[1_1_420px] flex-col gap-[18px] rounded-3xl border border-border bg-white p-8 md:p-11">
          <span class="inline-flex size-14 items-center justify-center rounded-2xl bg-primary-soft text-primary"><app-icon name="vitals" [size]="28" /></span>
          <h2 class="text-[13px] font-semibold tracking-[0.09em] text-primary uppercase">Our Vision</h2>
          <p class="font-display text-[22px] leading-snug font-medium text-navy md:text-[26px]">
            To make healthcare management simpler and more connected by creating technology that brings healthcare providers and patients closer.
          </p>
        </article>
        <article class="flex min-w-0 flex-[1_1_420px] flex-col gap-[18px] rounded-3xl bg-navy p-8 md:p-11">
          <span class="inline-flex size-14 items-center justify-center rounded-2xl bg-white/10 text-mint-on-dark"><app-icon name="sparkle" [size]="28" /></span>
          <h2 class="text-[13px] font-semibold tracking-[0.09em] text-mint-on-dark uppercase">Our Mission</h2>
          <p class="font-display text-[22px] leading-snug font-medium text-white md:text-[26px]">
            To develop practical and easy-to-use healthcare solutions that help hospitals, clinics and doctors manage their operations more
            efficiently while making the overall healthcare experience more convenient for patients.
          </p>
        </article>
      </div>
    </section>

    <section class="bg-white">
      <div class="mx-auto max-w-[1200px] border-x border-dashed border-border/80 px-6 py-24 md:py-[120px]">
        <app-section-heading class="mb-14 max-w-[820px]" eyebrow="What we do" title="A digital platform for everyday healthcare work."
          lead="We are building AarogyaBuddy to support providers from patient registration and appointment scheduling to doctor management and digital patient records." />
        <ul class="grid border-y border-border/70 sm:grid-cols-2 lg:grid-cols-4">
          @for (w of whatWeDo; track w.title) {
            <li class="flex flex-col gap-3.5 border-border/70 px-7 py-8 sm:border-l">
              <span class="inline-flex size-[52px] items-center justify-center rounded-[14px] bg-primary-soft text-primary"><app-icon [name]="w.icon" [size]="26" /></span>
              <h3 class="font-display text-[19px] font-semibold text-navy">{{ w.title }}</h3>
              <p class="text-[15px] text-slate-600">{{ w.text }}</p>
            </li>
          }
        </ul>
      </div>
    </section>

    <section class="bg-grid-dark">
      <div class="mx-auto flex max-w-[1200px] flex-wrap gap-14 px-6 py-24 md:py-[120px]">
        <app-section-heading class="min-w-0 flex-[1_1_400px]" eyebrow="What we believe" title="Technology that earns its place in the clinic."
          lead="Simple, reliable and built around the people who provide care." [dark]="true" />
        <ul class="min-w-0 flex-[1_1_520px]">
          @for (b of beliefs; track b.title) {
            <li class="flex gap-[18px] border-t border-white/15 py-7">
              <span class="inline-flex shrink-0 text-mint-on-dark"><app-icon [name]="b.icon" [size]="26" /></span>
              <div><p class="mb-1.5 text-[17px] font-semibold text-white">{{ b.title }}</p><p class="text-navy-soft">{{ b.text }}</p></div>
            </li>
          }
        </ul>
      </div>
    </section>

    <section class="bg-white px-6 py-24 md:py-[120px]">
      <div class="mx-auto max-w-[880px] text-center">
        <p class="eyebrow">Our commitment</p>
        <blockquote class="mb-9 font-display text-[26px] leading-snug font-medium text-navy md:text-[34px]">
          “Building technology with a clear purpose: making healthcare management easier for the people who provide care
          <span class="text-primary">and the people who depend on it.</span>”
        </blockquote>
        <div class="flex flex-wrap justify-center gap-3">
          <a routerLink="/contact" class="btn-pill bg-navy text-white hover:bg-navy-deep">Talk to us <app-icon name="arrowRight" /></a>
          <a routerLink="/pricing" class="btn-pill border border-slate-300 text-navy hover:border-navy">See pricing</a>
        </div>
      </div>
    </section>
  `,
})
export class AboutPage {
  protected readonly whatWeDo: { icon: IconName; title: string; text: string }[] = [
    { icon: 'patients', title: 'Patient Management', text: 'Organising patient profiles and visit information.' },
    { icon: 'appointments', title: 'Appointment Management', text: 'Making appointment scheduling and coordination easier.' },
    { icon: 'roles', title: 'Doctor & Staff Management', text: 'Helping healthcare facilities manage their doctors, staff and access.' },
    { icon: 'consultations', title: 'Digital Medical Records', text: 'Keeping patient-related information and documents organised.' },
  ];
  protected readonly beliefs: { icon: IconName; title: string; text: string }[] = [
    { icon: 'sparkle', title: 'Easy to use', text: 'We believe healthcare technology should be easy to use, reliable and accessible.' },
    {
      icon: 'users',
      title: 'Better coordination',
      text: 'Better organisation and coordination can make a meaningful difference to the everyday experience of hospitals, doctors and patients.',
    },
    {
      icon: 'clinics',
      title: 'A connected ecosystem',
      text: 'As we grow, we aim to build a connected healthcare ecosystem that addresses more of the everyday needs of patients and healthcare providers.',
    },
  ];
}
