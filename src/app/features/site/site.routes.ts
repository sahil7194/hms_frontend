import { Routes } from '@angular/router';

/** Public website: open to everyone, signed in or not. */
export const SITE_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./site-layout').then((m) => m.SiteLayout),
    children: [
      { path: '', pathMatch: 'full', title: 'AarogyaBuddy – Healthcare Management, Made Simpler', loadComponent: () => import('./landing-page').then((m) => m.LandingPage) },
      { path: 'about', title: 'About us – AarogyaBuddy', loadComponent: () => import('./about-page').then((m) => m.AboutPage) },
      { path: 'pricing', title: 'Pricing – AarogyaBuddy', loadComponent: () => import('./pricing-page').then((m) => m.PricingPage) },
      { path: 'contact', title: 'Contact us – AarogyaBuddy', loadComponent: () => import('./contact-page').then((m) => m.ContactPage) },
      { path: 'privacy', title: 'Privacy policy – AarogyaBuddy', loadComponent: () => import('./privacy-page').then((m) => m.PrivacyPage) },
    ],
  },
];
