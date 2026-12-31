export type LeadStatus = 'new' | 'contacted' | 'closed';
export type CampaignStatus = 'active' | 'scheduled' | 'paused' | 'ended';

export interface CampaignRef {
  id: number;
  slug: string;
  name: string;
}

/** What the visitor's campaign link carried; only the parts it had. */
export interface LeadMetadata {
  campaign_slug?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  landing_page?: string;
}

/** §B6.1 A message from the website's Contact us page. */
export interface Lead {
  id: number;
  name: string;
  organisation: string;
  email: string;
  phone: string;
  role: string;
  topic: string;
  message: string;
  status: LeadStatus;
  /** Null when the visitor came without a campaign link. */
  campaign: CampaignRef | null;
  utm_source: string | null;
  /** Picked on the website's pricing page: 'clinic'. Not a subscription plan code. */
  plan: string | null;
  plan_users: number | null;
  metadata: LeadMetadata | null;
  contacted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeadSummary {
  new: number;
  contacted: number;
  closed: number;
  last_7_days: number;
  /** Every campaign, for the pickers. */
  campaigns: CampaignRef[];
}

/** §B7.1 */
export interface Campaign {
  id: number;
  name: string;
  slug: string;
  landing_path: string;
  utm_source: string;
  utm_medium: string;
  /** Null = the link uses the slug. */
  utm_campaign: string | null;
  utm_term: string | null;
  utm_content: string | null;
  starts_on: string;
  ends_on: string | null;
  status: CampaignStatus;
  visits: number;
  leads: number;
  created_at: string;
  updated_at: string;
}

export type CampaignInput = Pick<
  Campaign,
  'name' | 'slug' | 'landing_path' | 'utm_source' | 'utm_medium' | 'utm_campaign' | 'utm_term' | 'utm_content' | 'starts_on' | 'ends_on'
>;

export interface CampaignSummary {
  active: number;
  visits: number;
  leads: number;
  sources: string[];
}
