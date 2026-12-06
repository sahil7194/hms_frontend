import { Routes } from '@angular/router';

/** Mounted at /medicines by app.routes.ts (permission: medicine.view). */
export const MEDICINE_ROUTES: Routes = [
  { path: '', title: 'Medicines', data: { title: 'Medicines' }, loadComponent: () => import('./medicines-page').then((m) => m.MedicinesPage) },
];
