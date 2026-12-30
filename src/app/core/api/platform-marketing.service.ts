import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../environment';
import { ApiResponse, Campaign, CampaignInput, CampaignStatus, CampaignSummary, Lead, LeadStatus, LeadSummary } from '../models';
import { toParams } from './params';

export interface LeadFilters {
  status?: LeadStatus | '';
  topic?: string;
  /** Campaign slug. */
  campaign?: string;
  no_campaign?: true | '';
  search?: string;
  page?: number;
  per_page?: number;
}

export interface CampaignFilters {
  status?: CampaignStatus | '';
  utm_source?: string;
  search?: string;
  page?: number;
  per_page?: number;
}

/** §B6 website leads · §B7 campaigns (SSS). */
@Injectable({ providedIn: 'root' })
export class PlatformMarketingService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/platform`;

  // ── leads ──
  leads(f: LeadFilters): Observable<ApiResponse<Lead[]>> {
    return this.http.get<ApiResponse<Lead[]>>(`${this.base}/leads`, { params: toParams(f) });
  }
  leadSummary(): Observable<LeadSummary> {
    return this.http.get<ApiResponse<LeadSummary>>(`${this.base}/leads/summary`).pipe(map((r) => r.data));
  }
  lead(id: number): Observable<Lead> {
    return this.http.get<ApiResponse<Lead>>(`${this.base}/leads/${id}`).pipe(map((r) => r.data));
  }
  setLeadStatus(id: number, status: LeadStatus): Observable<Lead> {
    return this.http.patch<ApiResponse<Lead>>(`${this.base}/leads/${id}/status`, { status }).pipe(map((r) => r.data));
  }
  setLeadCampaign(id: number, body: { campaign_slug: string | null; utm_source: string | null }): Observable<Lead> {
    return this.http.put<ApiResponse<Lead>>(`${this.base}/leads/${id}/campaign`, body).pipe(map((r) => r.data));
  }

  // ── campaigns ──
  campaigns(f: CampaignFilters): Observable<ApiResponse<Campaign[]>> {
    return this.http.get<ApiResponse<Campaign[]>>(`${this.base}/campaigns`, { params: toParams(f) });
  }
  campaignSummary(): Observable<CampaignSummary> {
    return this.http.get<ApiResponse<CampaignSummary>>(`${this.base}/campaigns/summary`).pipe(map((r) => r.data));
  }
  campaign(id: number): Observable<Campaign> {
    return this.http.get<ApiResponse<Campaign>>(`${this.base}/campaigns/${id}`).pipe(map((r) => r.data));
  }
  createCampaign(body: CampaignInput): Observable<Campaign> {
    return this.http.post<ApiResponse<Campaign>>(`${this.base}/campaigns`, body).pipe(map((r) => r.data));
  }
  updateCampaign(id: number, body: CampaignInput): Observable<Campaign> {
    return this.http.put<ApiResponse<Campaign>>(`${this.base}/campaigns/${id}`, body).pipe(map((r) => r.data));
  }
  setCampaignStatus(id: number, status: 'active' | 'paused'): Observable<Campaign> {
    return this.http.patch<ApiResponse<Campaign>>(`${this.base}/campaigns/${id}/status`, { status }).pipe(map((r) => r.data));
  }
}
