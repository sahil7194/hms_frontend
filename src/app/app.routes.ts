import { inject } from '@angular/core';
import { Routes } from '@angular/router';
import { AuthService } from './core/auth/auth.service';
import { authGuard, guestGuard, permissionGuard, scopeGuard } from './core/auth/guards';
import { paymentReminderGuard } from './features/clinic/billing/payment-reminder.guard';
import { CLINIC_NAV, PLATFORM_NAV } from './layout/nav';

/** A lazy feature module + permission gate. */
const featureModule = (path: string, permission: string | null, load: Routes[number]['loadChildren']): Routes[number] => ({
  path,
  canActivate: [permissionGuard],
  data: permission ? { permission } : {},
  loadChildren: load,
});

export const routes: Routes = [
  // Home page: signed-out visitors see sign-in; guestGuard sends signed-in users to their home.
  { path: '', pathMatch: 'full', canActivate: [guestGuard], title: 'Sign in', loadComponent: () => import('./features/auth/login').then((m) => m.LoginPage) },
  { path: 'login', canActivate: [guestGuard], title: 'Sign in', loadComponent: () => import('./features/auth/login').then((m) => m.LoginPage) },
  { path: 'forgot-password', canActivate: [guestGuard], title: 'Reset your password', loadComponent: () => import('./features/auth/forgot-password').then((m) => m.ForgotPasswordPage) },
  { path: 'reset-password/:token', title: 'Choose a new password', loadComponent: () => import('./features/auth/reset-password').then((m) => m.ResetPasswordPage) },
  { path: 'forbidden', title: 'No access', loadComponent: () => import('./features/common/forbidden').then((m) => m.ForbiddenPage) },
  { path: 'not-found', title: 'Page not found', loadComponent: () => import('./features/common/not-found').then((m) => m.NotFoundPage) },
  // Old address for the 404 page.
  { path: 'status/not-found', redirectTo: 'not-found' },
  { path: 'status/:state', title: 'Clinic', loadComponent: () => import('./features/common/system-state').then((m) => m.SystemStatePage) },

  // ── Part B · Platform (SSS, public schema) ──
  {
    path: 'platform',
    canActivate: [authGuard, scopeGuard('platform')],
    loadComponent: () => import('./layout/app-shell').then((m) => m.AppShell),
    data: { variant: 'platform', nav: PLATFORM_NAV },
    children: [
      { path: '', pathMatch: 'full', redirectTo: () => inject(AuthService).homeUrl() },
      { path: 'account', title: 'My account', loadComponent: () => import('./features/account/account-page').then((m) => m.AccountPage) },
      featureModule('clinics', 'platform.clinic.view', () => import('./features/platform/clinics/clinics.routes').then((m) => m.PLATFORM_CLINIC_ROUTES)),
      { path: '', loadChildren: () => import('./features/platform/billing/billing.routes').then((m) => m.PLATFORM_BILLING_ROUTES) },
      { path: '', loadChildren: () => import('./features/platform/marketing/marketing.routes').then((m) => m.PLATFORM_MARKETING_ROUTES) },
      { path: '', loadChildren: () => import('./features/platform/access/access.routes').then((m) => m.PLATFORM_ACCESS_ROUTES) },
    ],
  },

  // ── Part C · Clinic tenant: print views (no shell) ──
  {
    path: 'print',
    canActivate: [authGuard, scopeGuard('clinic'), permissionGuard],
    data: { permission: 'consultation.view' },
    loadChildren: () => import('./features/clinic/consultations/consultations.routes').then((m) => m.CONSULTATION_PRINT_ROUTES),
  },

  // ── Part C · Waiting-room TV (no shell) ──
  {
    path: 'display/queue',
    title: 'Queue display',
    canActivate: [authGuard, scopeGuard('clinic'), permissionGuard],
    data: { permission: 'queue.view' },
    loadComponent: () => import('./features/clinic/queue/queue-display').then((m) => m.QueueDisplayPage),
  },

  // ── Part C · Unpaid invoice reminder (no shell) ──
  {
    path: 'payment-reminder',
    title: 'Payment reminder',
    canActivate: [authGuard, scopeGuard('clinic'), permissionGuard],
    data: { permission: 'billing.view' },
    loadComponent: () => import('./features/clinic/billing/payment-reminder').then((m) => m.PaymentReminderPage),
  },

  // ── Part C · Clinic tenant ──
  {
    path: '',
    canActivate: [authGuard, scopeGuard('clinic'), paymentReminderGuard],
    loadComponent: () => import('./layout/app-shell').then((m) => m.AppShell),
    data: { variant: 'clinic', nav: CLINIC_NAV },
    children: [
      { path: '', pathMatch: 'full', redirectTo: () => inject(AuthService).homeUrl() },
      { path: 'account', title: 'My account', loadComponent: () => import('./features/account/account-page').then((m) => m.AccountPage) },
      featureModule('dashboard', null, () => import('./features/clinic/dashboard/dashboard.routes').then((m) => m.DASHBOARD_ROUTES)),
      {
        path: 'queue',
        canActivate: [permissionGuard],
        data: { permission: 'queue.view' },
        children: [
          { path: '', title: 'Live queue', loadComponent: () => import('./features/clinic/queue/queue-page').then((m) => m.QueuePage) },
          { path: 'history', title: 'Token history', loadComponent: () => import('./features/clinic/queue/token-history').then((m) => m.TokenHistoryPage) },
        ],
      },
      {
        path: 'vitals',
        title: 'Vitals',
        canActivate: [permissionGuard],
        data: { permission: 'vitals.record' },
        loadComponent: () => import('./features/clinic/vitals/vitals-station').then((m) => m.VitalsStationPage),
      },
      featureModule('appointments', 'appointment.view', () => import('./features/clinic/appointments/appointments.routes').then((m) => m.APPOINTMENT_ROUTES)),
      featureModule('patients', 'patient.view', () => import('./features/clinic/patients/patients.routes').then((m) => m.PATIENT_ROUTES)),
      featureModule('consultations', 'consultation.view', () => import('./features/clinic/consultations/consultations.routes').then((m) => m.CONSULTATION_ROUTES)),
      featureModule('medicines', 'medicine.view', () => import('./features/clinic/medicines/medicines.routes').then((m) => m.MEDICINE_ROUTES)),
      featureModule('doctors', 'doctor.view', () => import('./features/clinic/doctors/doctors.routes').then((m) => m.DOCTOR_ROUTES)),
      featureModule('users', 'user.view', () => import('./features/clinic/users/users.routes').then((m) => m.USER_ROUTES)),
      featureModule('roles', 'role.view', () => import('./features/clinic/roles/roles.routes').then((m) => m.ROLE_ROUTES)),
      featureModule('settings', 'settings.view', () => import('./features/clinic/settings/settings.routes').then((m) => m.SETTINGS_ROUTES)),
      featureModule('billing', 'billing.view', () => import('./features/clinic/billing/billing.routes').then((m) => m.BILLING_ROUTES)),
    ],
  },

  { path: '**', redirectTo: 'not-found' },
];

