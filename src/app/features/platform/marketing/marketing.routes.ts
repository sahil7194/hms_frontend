import { Routes } from '@angular/router';
import { permissionGuard } from '../../../core/auth/guards';

/** Mounted at /platform by app.routes.ts. Each path carries its own permission via permissionGuard. */
export const PLATFORM_MARKETING_ROUTES: Routes = [
  {
    path: 'leads', title: 'Website leads', canActivate: [permissionGuard], data: { title: 'Website leads', permission: 'platform.lead.view' },
    loadComponent: () => import('./leads-page').then((m) => m.LeadsPage),
  },
  {
    path: 'leads/:id', title: 'Lead', canActivate: [permissionGuard], data: { title: 'Lead', permission: 'platform.lead.view' },
    loadComponent: () => import('./lead-detail').then((m) => m.LeadDetailPage),
  },
  {
    path: 'campaigns', title: 'Campaigns', canActivate: [permissionGuard], data: { title: 'Campaigns', permission: 'platform.campaign.view' },
    loadComponent: () => import('./campaigns-page').then((m) => m.CampaignsPage),
  },
  {
    path: 'campaigns/new', title: 'New campaign', canActivate: [permissionGuard], data: { title: 'New campaign', permission: 'platform.campaign.create' },
    loadComponent: () => import('./campaign-form').then((m) => m.CampaignFormPage),
  },
  {
    path: 'campaigns/:id', title: 'Campaign', canActivate: [permissionGuard], data: { title: 'Campaign', permission: 'platform.campaign.view' },
    loadComponent: () => import('./campaign-detail').then((m) => m.CampaignDetailPage),
  },
  {
    path: 'campaigns/:id/edit', title: 'Edit campaign', canActivate: [permissionGuard], data: { title: 'Edit campaign', permission: 'platform.campaign.update' },
    loadComponent: () => import('./campaign-form').then((m) => m.CampaignFormPage),
  },
];
