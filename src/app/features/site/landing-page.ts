import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { animate, inView } from 'motion';
import { Icon, IconName } from '../../shared/ui/icon';
import { HeroRibbon, SectionHeading } from './site-ui';

interface Point {
  icon: IconName;
  title: string;
  text: string;
}

/** Seconds between "live" updates in the hero demo (stats tick, the queue token moves on). */
const DEMO_TICK_MS = 2600;
/** Length of the patient-journey loop; must match the 16s animations in landing-page.css. */
const JOURNEY_LOOP_MS = 16000;
const REVEAL_EASE = [0.22, 1, 0.36, 1] as const;

@Component({
  selector: 'app-landing-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, HeroRibbon, SectionHeading],
  templateUrl: './landing-page.html',
  styleUrl: './landing-page.css',
  host: { '[class.reveal-ready]': 'revealReady()' },
})
export class LandingPage {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly tick = signal(0);
  protected readonly revealReady = signal(false);

  // Hero demo: illustrative numbers that move so the dashboard feels alive.
  private readonly token = computed(() => 12 + (this.tick() % 8));
  protected readonly nowServing = computed(() => `A-${this.token()}`);
  protected readonly nextTokens = computed(() => `A-${this.token() + 1}, A-${this.token() + 2}`);
  protected readonly demoStats = computed(() => [
    { label: 'Appointments', value: 24 + (this.tick() % 6), accent: false, bars: [40, 70, 55, 90] },
    { label: 'In queue', value: 6 - (this.tick() % 4), accent: true, bars: [80, 50, 65, 45] },
    {
      label: 'Consults done',
      value: 11 + (this.tick() % 5),
      accent: false,
      bars: [30, 50, 75, 100],
    },
  ]);

  protected readonly demoNav: IconName[] = [
    'dashboard',
    'queue',
    'appointments',
    'patients',
    'consultations',
    'billing',
  ];
  protected readonly demoRows = [
    {
      initials: 'AR',
      dept: 'General',
      time: '10:30',
      state: 'Checked in',
      tone: 'bg-primary-soft text-primary-ink',
      avatar: 'bg-primary-soft',
    },
    {
      initials: 'MK',
      dept: 'Paediatrics',
      time: '11:00',
      state: 'Waiting',
      tone: 'bg-sun-soft text-sun-ink',
      avatar: 'bg-sun-soft',
    },
    {
      initials: 'SP',
      dept: 'General',
      time: '11:30',
      state: 'Booked',
      tone: 'bg-slate-100 text-navy',
      avatar: 'bg-slate-100',
    },
    {
      initials: 'VN',
      dept: 'Orthopaedics',
      time: '12:00',
      state: 'Booked',
      tone: 'bg-slate-100 text-navy',
      avatar: 'bg-slate-100',
    },
  ];
  protected readonly rotatingWords = [
    'appointments.',
    'patient records.',
    'live queue.',
    'billing.',
    'appointments.',
  ];
  protected readonly heroTicks = ['Set up in a day', 'Role-based access', 'Works on any device'];

  protected readonly madeFor: { label: string; icon: IconName }[] = [
    { label: 'Single-doctor clinics', icon: 'doctors' },
    { label: 'Polyclinics', icon: 'users' },
    { label: 'Multi-speciality hospitals', icon: 'clinics' },
    { label: 'Nursing homes', icon: 'vitals' },
    { label: 'Diagnostic centres', icon: 'consultations' },
  ];
  /** Two copies side by side so the marquee loops without a gap. */
  protected readonly marquee = [...this.madeFor, ...this.madeFor];

  protected readonly journey: Point[] = [
    {
      icon: 'appointments',
      title: 'Appointment',
      text: 'Booked online or at the desk; registered once.',
    },
    { icon: 'tv', title: 'Queue', text: 'A token on the waiting-room screen calls them in.' },
    { icon: 'doctors', title: 'Consult', text: 'History, vitals, notes and ℞ in one view.' },
    {
      icon: 'payments',
      title: 'Payment',
      text: 'Invoice from the visit, paid by card, cash or UPI.',
    },
  ];
  protected readonly journeyTags = [
    'Booked · Mon 10:00',
    'Token A-12 · Room 2',
    'Vitals + ℞ saved',
    'Paid · Receipt sent',
  ];

  protected readonly days = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed'];
  protected readonly rx = [
    'Tablet 500 mg · 1-0-1 · 5 days',
    'Tablet 10 mg · 0-0-1 · 10 days',
    'Syrup · 5 ml · when needed',
  ];
  protected readonly invoice = [
    { label: 'Consultation', width: 'w-12' },
    { label: 'Lab test', width: 'w-10' },
    { label: 'Medicines', width: 'w-13' },
  ];
  protected readonly staff = [
    { initials: 'Dr', role: 'Doctor', access: 'Records', tone: 'bg-primary-soft', delay: '0s' },
    { initials: 'FD', role: 'Front desk', access: 'Bookings', tone: 'bg-sun-soft', delay: '1s' },
    { initials: 'NS', role: 'Nursing', access: 'Vitals', tone: 'bg-slate-100', delay: '2s' },
  ];
  protected readonly records = [
    { name: 'Blood report', tone: 'bg-primary-soft text-primary', delay: '0s' },
    { name: 'X-ray', tone: 'bg-slate-100 text-navy', delay: '-1.5s' },
    { name: 'Prescription', tone: 'bg-sun-soft text-sun-ink', delay: '-3s' },
    { name: 'Discharge note', tone: 'bg-primary-soft text-primary', delay: '-4.5s' },
  ];

  protected readonly forDoctors = [
    { title: 'Your day at a glance.', text: 'Appointments and walk-ins in one list.' },
    { title: 'History on hand.', text: 'Past visits, vitals, reports and prescriptions.' },
    { title: 'Faster consults.', text: 'Notes and prescriptions printed from the visit.' },
  ];
  protected readonly forHospitals = [
    { title: 'Front desk ready.', text: 'Register patients and book in seconds.' },
    { title: 'Doctors & staff.', text: 'Schedules, roles and access in one place.' },
    { title: 'Clear overview.', text: 'Today’s activity across the facility.' },
  ];

  /** From the security measures in the privacy policy. */
  protected readonly security: Point[] = [
    {
      icon: 'lock',
      title: 'Password-protected accounts',
      text: 'Every user signs in with their own account.',
    },
    { icon: 'roles', title: 'Role-based access', text: 'Staff see only what their role needs.' },
    { icon: 'key', title: 'Secure transmission', text: 'Information is protected in transit.' },
    { icon: 'clock', title: 'Access logs', text: 'Activity is monitored and recorded.' },
    { icon: 'cloudUp', title: 'Regular backups', text: 'Records are backed up on a schedule.' },
    {
      icon: 'warning',
      title: 'Incident procedures',
      text: 'Defined steps to find and respond to issues.',
    },
  ];

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const root = this.host.nativeElement;
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const stops: VoidFunction[] = [];

      // Loops pause while their section is off screen.
      root.querySelectorAll<HTMLElement>('[data-loop]').forEach((el) => {
        el.classList.add('paused');
        stops.push(
          inView(el, () => {
            el.classList.remove('paused');
            return () => el.classList.add('paused');
          }),
        );
      });

      if (!reduceMotion) {
        const timer = setInterval(() => this.tick.update((t) => t + 1), DEMO_TICK_MS);
        stops.push(() => clearInterval(timer));

        // On narrow screens the journey scene scrolls sideways: keep the walking patient in view.
        const stage = root.querySelector<HTMLElement>('[data-journey-stage]');
        const walker = root.querySelector<SVGElement>('.walker');
        let lastScene = -1;
        const follow = setInterval(() => {
          if (!stage || !walker || stage.scrollWidth <= stage.clientWidth) return;
          const time = Number(walker.getAnimations()[0]?.currentTime ?? 0);
          // Pan a second early, so the camera moves while the patient walks.
          const scene = Math.floor(((time + 1000) % JOURNEY_LOOP_MS) / (JOURNEY_LOOP_MS / 4));
          if (scene === lastScene) return;
          lastScene = scene;
          const sceneWidth = stage.scrollWidth / 4;
          stage.scrollTo({
            left: scene * sceneWidth - (stage.clientWidth - sceneWidth) / 2,
            behavior: 'smooth',
          });
        }, 400);
        stops.push(() => clearInterval(follow));

        // Reveal on scroll: fade up 24px, once; siblings in one group stagger 80ms.
        // What is already on screen at load plays straight away instead of waiting for the observer.
        const reveal = (el: Element) => {
          const order = Number((el as HTMLElement).dataset['reveal'] || 0);
          animate(
            el,
            { opacity: [0, 1], y: [24, 0] },
            { duration: 0.6, delay: order * 0.08, ease: REVEAL_EASE },
          );
        };
        const all = Array.from(root.querySelectorAll<HTMLElement>('[data-reveal]'));
        const onScreen = all.filter((el) => el.getBoundingClientRect().top < window.innerHeight);
        this.revealReady.set(true);
        onScreen.forEach(reveal);
        stops.push(
          inView(
            all.filter((el) => !onScreen.includes(el)),
            reveal,
            { margin: '0px 0px -10% 0px' },
          ),
        );
      }

      destroyRef.onDestroy(() => stops.forEach((stop) => stop()));
    });
  }
}
