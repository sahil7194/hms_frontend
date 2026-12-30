import { environment } from '../../../core/environment';
import { Campaign } from '../../../core/models';

/** "I'm interested in" choices of the website's contact form (website/lib/contact.ts). */
export const LEAD_TOPICS = ['Booking a demo', 'Pricing', 'Support with my account', 'Something else'];

/** Website pages a campaign can open. */
export const LANDING_PAGES = [
  { path: '/', label: 'Home' },
  { path: '/pricing', label: 'Pricing' },
  { path: '/contact', label: 'Contact us' },
  { path: '/waitlist', label: 'Waitlist' },
  { path: '/blog', label: 'Blog' },
  { path: '/about', label: 'About us' },
];
export const landingLabel = (path: string) => LANDING_PAGES.find((p) => p.path === path)?.label ?? path;

/** utm values as links carry them: "Face Book" → face_book. */
export const tagValue = (s: string) => s.trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_.-]/g, '');

export const shortUrl = (slug: string) => `${environment.websiteUrl}/c/${slug}`;

type LinkParts = Pick<Campaign, 'landing_path' | 'utm_source' | 'utm_medium' | 'utm_campaign' | 'utm_term' | 'utm_content' | 'slug'>;

/** The page with its utm tags, as the short link opens it. */
export function fullUrl(c: LinkParts): string {
  const tags = new URLSearchParams();
  const all = { utm_source: c.utm_source, utm_medium: c.utm_medium, utm_campaign: c.utm_campaign || c.slug, utm_term: c.utm_term, utm_content: c.utm_content };
  for (const [k, v] of Object.entries(all)) if (v) tags.set(k, v);
  return `${environment.websiteUrl}${c.landing_path}${tags.size ? '?' + tags : ''}`;
}

/** A link as people read it, without https://. */
export const bareUrl = (url: string) => url.replace(/^https?:\/\//, '');
