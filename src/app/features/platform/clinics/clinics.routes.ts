import { Routes } from '@angular/router';
import { permissionGuard } from '../../../core/auth/guards';

/** Mounted at /platform/clinics (permission platform.clinic.view). */
export const PLATFORM_CLINIC_ROUTES: Routes = [
  { path: '', title: 'Clinics', loadComponent: () => import('./clinics-page').then((m) => m.ClinicsPage) },
  {
    path: 'new', title: 'Onboard clinic', canActivate: [permissionGuard], data: { permission: 'platform.clinic.create' },
    loadComponent: () => import('./clinic-onboarding').then((m) => m.ClinicOnboardingPage),
  },
  { path: ':id', title: 'Clinic', loadComponent: () => import('./clinic-detail').then((m) => m.ClinicDetailPage) },
];
