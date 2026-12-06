import { Routes } from '@angular/router';
import { permissionGuard } from '../../../core/auth/guards';

/** Mounted at /patients by app.routes.ts (permission: patient.view). */
export const PATIENT_ROUTES: Routes = [
  { path: '', title: 'Patients', data: { title: 'Patients' }, loadComponent: () => import('./patients-list').then((m) => m.PatientsList) },
  {
    path: 'new', title: 'Register patient', canActivate: [permissionGuard], data: { title: 'Register patient', permission: 'patient.create' },
    loadComponent: () => import('./patient-form').then((m) => m.PatientForm),
  },
  {
    path: ':id/edit', title: 'Edit patient', canActivate: [permissionGuard], data: { title: 'Edit patient', permission: 'patient.update' },
    loadComponent: () => import('./patient-form').then((m) => m.PatientForm),
  },
  { path: ':id', title: 'Patient', data: { title: 'Patient' }, loadComponent: () => import('./patient-detail').then((m) => m.PatientDetailPage) },
];
