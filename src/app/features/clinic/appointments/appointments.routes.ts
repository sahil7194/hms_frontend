import { Routes } from '@angular/router';
import { permissionGuard } from '../../../core/auth/guards';

/** Mounted at /appointments by app.routes.ts (permission: appointment.view). */
export const APPOINTMENT_ROUTES: Routes = [
  {
    path: '',
    title: 'Appointments',
    data: { title: 'Appointments' },
    loadComponent: () => import('./appointments-page').then((m) => m.AppointmentsPage),
  },
  {
    path: 'book',
    title: 'Book appointment',
    canActivate: [permissionGuard],
    data: { title: 'Book appointment', permission: ['appointment.create', 'appointment.update'] },
    loadComponent: () => import('./book-appointment-page').then((m) => m.BookAppointmentPage),
  },
];
