import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon, IconName } from '../../shared/ui/icon';
import { HeroRibbon, SectionHeading } from './site-ui';

interface Point {
  icon: IconName;
  title: string;
  text: string;
}

@Component({
  selector: 'app-landing-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, HeroRibbon, SectionHeading],
  templateUrl: './landing-page.html',
})
export class LandingPage {
  protected readonly madeFor = ['Single-doctor clinics', 'Polyclinics', 'Multi-speciality hospitals', 'Nursing homes', 'Diagnostic centres'];

  protected readonly previewNav: { icon: IconName; label: string }[] = [
    { icon: 'dashboard', label: 'Dashboard' },
    { icon: 'queue', label: 'Live queue' },
    { icon: 'appointments', label: 'Appointments' },
    { icon: 'patients', label: 'Patients' },
    { icon: 'consultations', label: 'Consultations' },
    { icon: 'billing', label: 'Billing' },
  ];
  protected readonly previewStats = [
    { label: 'Appointments', value: '24', accent: false },
    { label: 'In queue', value: '6', accent: true },
    { label: 'Consultations done', value: '11', accent: false },
    { label: 'Doctors in', value: '4', accent: false },
  ];
  protected readonly previewRows = [
    { dept: 'General', time: '10:30 AM', state: 'Checked in', tone: 'bg-primary-soft text-primary-ink' },
    { dept: 'Paediatrics', time: '11:00 AM', state: 'Waiting', tone: 'bg-amber-50 text-amber-800' },
    { dept: 'General', time: '11:30 AM', state: 'Booked', tone: 'bg-slate-100 text-navy' },
    { dept: 'Orthopaedics', time: '12:00 PM', state: 'Booked', tone: 'bg-slate-100 text-navy' },
  ];

  protected readonly slots = [
    { time: '09:00', who: 'General', tone: 'bg-primary-soft text-primary-ink' },
    { time: '09:30', who: 'General', tone: 'bg-primary-soft text-primary-ink' },
    { time: '10:00', who: 'Open slot', tone: 'bg-white text-muted' },
    { time: '10:30', who: 'Paediatrics', tone: 'bg-amber-50 text-amber-800' },
  ];
  protected readonly days = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed'];
  protected readonly rx = [
    { name: 'Tablet · 500 mg', dose: '1-0-1 · 5 days' },
    { name: 'Tablet · 10 mg', dose: '0-0-1 · 10 days' },
    { name: 'Syrup', dose: '5 ml · SOS' },
  ];
  protected readonly invoice = ['Consultation', 'Lab test', 'Medicines'];
  protected readonly staff = [
    { name: 'Doctor', role: 'Doctor' },
    { name: 'Front desk', role: 'Receptionist' },
    { name: 'Nursing', role: 'Nurse' },
  ];
  protected readonly records = [
    { name: 'Blood report', tone: 'bg-primary-soft text-primary-ink' },
    { name: 'X-ray', tone: 'bg-slate-100 text-navy' },
    { name: 'Prescription', tone: 'bg-amber-50 text-amber-800' },
    { name: 'Discharge note', tone: 'bg-primary-soft text-primary-ink' },
  ];

  protected readonly forDoctors: Point[] = [
    { icon: 'appointments', title: 'Your day at a glance', text: 'Today’s appointments and walk-ins in one list.' },
    { icon: 'patients', title: 'Patient history on hand', text: 'Past visits, vitals, reports and prescriptions.' },
    { icon: 'consultations', title: 'Faster consultations', text: 'Notes and prescriptions written and printed from the visit.' },
    { icon: 'queue', title: 'Live queue', text: 'Know who is waiting and call the next patient.' },
  ];
  protected readonly forHospitals: Point[] = [
    { icon: 'userPlus', title: 'Front desk ready', text: 'Register patients and book appointments quickly.' },
    { icon: 'roles', title: 'Doctors & staff', text: 'Schedules, roles and who can access what.' },
    { icon: 'vitals', title: 'Connected flow', text: 'Queue, vitals, consultation and billing linked per visit.' },
    { icon: 'dashboard', title: 'Clear overview', text: 'A dashboard of today’s activity across the facility.' },
  ];

  protected readonly steps: Point[] = [
    { icon: 'userPlus', title: 'Register', text: 'Front desk adds the patient once.' },
    { icon: 'appointments', title: 'Book', text: 'Pick a doctor and slot, or add a walk-in.' },
    { icon: 'vitals', title: 'Queue & vitals', text: 'Token issued, vitals recorded.' },
    { icon: 'doctors', title: 'Consult', text: 'History, notes and prescription.' },
    { icon: 'billing', title: 'Bill', text: 'Invoice and payment, recorded.' },
  ];

  /** From the security measures in the privacy policy. */
  protected readonly security: Point[] = [
    { icon: 'lock', title: 'Password-protected accounts', text: 'Every user signs in with their own account.' },
    { icon: 'roles', title: 'Role-based access', text: 'Staff see only what their role needs.' },
    { icon: 'key', title: 'Secure data transmission', text: 'Information is protected in transit.' },
    { icon: 'clock', title: 'Access logs', text: 'Activity is monitored and recorded.' },
    { icon: 'cloudUp', title: 'Regular backups', text: 'Records are backed up on a schedule.' },
    { icon: 'warning', title: 'Incident procedures', text: 'Defined steps to find and respond to issues.' },
  ];

  protected readonly why = [
    'Easy-to-use platform.',
    'Organised patient information.',
    'Convenient appointment management.',
    'Connected hospital and doctor workflows.',
    'Designed to support better healthcare coordination.',
  ];
}
