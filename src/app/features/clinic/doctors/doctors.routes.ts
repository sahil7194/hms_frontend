import { Routes } from '@angular/router';

/** Mounted at /doctors by app.routes.ts (permission: doctor.view). */
export const DOCTOR_ROUTES: Routes = [
  { path: '', title: 'Doctors', data: { title: 'Doctors' }, loadComponent: () => import('./doctors-page').then((m) => m.DoctorsPage) },
  { path: ':id', title: 'Doctor', data: { title: 'Doctor' }, loadComponent: () => import('./doctor-detail-page').then((m) => m.DoctorDetailPage) },
];
