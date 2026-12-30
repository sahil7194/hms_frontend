import { IconName } from '../shared/ui/icon';

export interface NavItem {
  label: string;
  icon: IconName;
  path: string;
  /** Hidden unless the user holds any of these. */
  permission?: string | string[];
  /** Count shown next to the label. */
  badge?: 'new-leads';
  /** Shown in the mobile bottom bar. */
  mobile?: boolean;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const CLINIC_NAV: NavGroup[] = [
  {
    label: 'Front desk',
    items: [
      { label: 'Dashboard', icon: 'dashboard', path: '/dashboard', mobile: true },
      { label: 'Live queue', icon: 'queue', path: '/queue', permission: 'queue.view', mobile: true },
      { label: 'Appointments', icon: 'appointments', path: '/appointments', permission: 'appointment.view', mobile: true },
      { label: 'Patients', icon: 'patients', path: '/patients', permission: 'patient.view', mobile: true },
    ],
  },
  {
    label: 'Clinical',
    items: [
      { label: 'Consultations', icon: 'consultations', path: '/consultations', permission: 'consultation.view' },
      { label: 'Vitals', icon: 'vitals', path: '/vitals', permission: 'vitals.record' },
      { label: 'Medicines', icon: 'medicines', path: '/medicines', permission: 'medicine.view' },
    ],
  },
  {
    label: 'Admin',
    items: [
      { label: 'Doctors', icon: 'doctors', path: '/doctors', permission: 'doctor.view' },
      { label: 'Users', icon: 'users', path: '/users', permission: 'user.view' },
      { label: 'Roles & permissions', icon: 'roles', path: '/roles', permission: 'role.view' },
      { label: 'Settings', icon: 'settings', path: '/settings', permission: 'settings.view' },
      { label: 'Subscription & billing', icon: 'billing', path: '/billing', permission: 'billing.view' },
    ],
  },
];

export const PLATFORM_NAV: NavGroup[] = [
  {
    label: 'Tenants',
    items: [
      { label: 'Clinics', icon: 'clinics', path: '/platform/clinics', permission: 'platform.clinic.view', mobile: true },
    ],
  },
  {
    label: 'Website',
    items: [
      { label: 'Leads', icon: 'mail', path: '/platform/leads', permission: 'platform.lead.view', mobile: true, badge: 'new-leads' },
      { label: 'Campaigns', icon: 'campaign', path: '/platform/campaigns', permission: 'platform.campaign.view' },
    ],
  },
  {
    label: 'Billing',
    items: [
      { label: 'Plans', icon: 'plans', path: '/platform/plans', permission: 'platform.plan.view', mobile: true },
      { label: 'Coupons', icon: 'coupon', path: '/platform/coupons', permission: 'platform.coupon.view' },
      { label: 'Subscriptions', icon: 'subscriptions', path: '/platform/subscriptions', permission: 'platform.subscription.manage', mobile: true },
      { label: 'Invoices', icon: 'invoices', path: '/platform/invoices', permission: 'platform.invoice.view', mobile: true },
      { label: 'Payments', icon: 'payments', path: '/platform/payments', permission: 'platform.invoice.view' },
    ],
  },
  {
    label: 'Access',
    items: [
      { label: 'Platform users', icon: 'users', path: '/platform/users', permission: 'platform.user.view' },
      { label: 'Platform roles', icon: 'roles', path: '/platform/roles', permission: 'platform.role.view' },
    ],
  },
];
