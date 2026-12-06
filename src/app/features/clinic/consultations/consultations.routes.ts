import { Routes } from '@angular/router';

/** Mounted at /consultations by app.routes.ts (permission: consultation.view). */
export const CONSULTATION_ROUTES: Routes = [
  { path: '', title: 'Consultations', data: { title: 'Consultations' }, loadComponent: () => import('./consultations-list').then((m) => m.ConsultationsList) },
  { path: ':id', title: 'Consultation', data: { title: 'Consultation' }, loadComponent: () => import('./consultation-workspace').then((m) => m.ConsultationWorkspace) },
];

/** Full-page print views mounted at /print (outside the app shell). */
export const CONSULTATION_PRINT_ROUTES: Routes = [
  { path: 'prescription/:id', title: 'Prescription', loadComponent: () => import('./prescription-print').then((m) => m.PrescriptionPrint) },
];
