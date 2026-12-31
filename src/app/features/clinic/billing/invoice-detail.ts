import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { BillingService } from '../../../core/api/billing.service';
import { apiErrorMessage } from '../../../core/api/api-error';
import { Clinic } from '../../../core/models';
import { Icon } from '../../../shared/ui/icon';
import { StatusBadge } from '../../../shared/ui/status-badge';
import { ToastService } from '../../../shared/ui/toast';
import { addressLine, humanize, inr } from '../../../shared/util/format';
import { Invoice, InvoiceLine } from './billing.models';
import { isoDate, saveBlob } from './billing-util';
import { amountToPay } from './payment-status';

/** /billing/invoices/:id — GET /clinic/invoices/{id}. `?print=1` opens the print dialog once loaded. */
@Component({
  selector: 'app-invoice-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, StatusBadge],
  templateUrl: './invoice-detail.html',
})
export class InvoiceDetailPage {
  private readonly api = inject(BillingService);
  private readonly auth = inject(AuthService);
  private readonly toasts = inject(ToastService);

  /** Route params via withComponentInputBinding, read from the URL otherwise. */
  readonly id = input<string>();
  readonly print = input<string>();

  protected readonly invoice = signal<Invoice | null>(null);
  protected readonly clinic = signal<Clinic | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly downloading = signal(false);

  protected readonly lines = computed<InvoiceLine[]>(() => {
    const i = this.invoice();
    if (!i) return [];
    return i.line_items?.length ? i.line_items : [{ description: 'Subscription', detail: null, amount: i.subtotal }];
  });
  protected readonly toPay = computed(() => (this.invoice() ? amountToPay(this.invoice()!) : 0));
  protected readonly gstRate = computed(() => {
    const i = this.invoice();
    return i && i.subtotal ? Math.round((i.tax_amount / i.subtotal) * 100) : 18;
  });

  protected readonly addressLine = addressLine;
  protected readonly inr = inr;
  protected readonly humanize = humanize;
  protected readonly isoDate = isoDate;

  constructor() {
    afterNextRender(() => {
      const fromUrl = location.pathname.split('/').pop();
      const id = Number(this.id() ?? fromUrl);
      const wantsPrint = (this.print() ?? new URLSearchParams(location.search).get('print')) === '1';
      this.load(id, wantsPrint);
      if (this.auth.hasPermission('settings.view')) this.api.profile().subscribe({ next: (c) => this.clinic.set(c), error: () => {} });
    });
  }

  load(id: number, wantsPrint = false): void {
    this.error.set(null);
    this.api.invoice(id).subscribe({
      next: (i) => {
        this.invoice.set(i);
        if (wantsPrint) setTimeout(() => window.print(), 300);
      },
      error: (e) => this.error.set(apiErrorMessage(e)),
    });
  }

  protected retry(): void {
    this.load(Number(this.id() ?? location.pathname.split('/').pop()));
  }

  protected download(): void {
    const i = this.invoice();
    if (!i) return;
    this.downloading.set(true);
    this.api.invoicePdf(i.id).subscribe({
      next: (blob) => {
        this.downloading.set(false);
        saveBlob(blob, `${i.invoice_number}.pdf`);
      },
      error: () => {
        this.downloading.set(false);
        this.toasts.ok('PDF not available yet · use "Save as PDF" in the print dialog');
        window.print();
      },
    });
  }

  protected printNow(): void {
    window.print();
  }

}
