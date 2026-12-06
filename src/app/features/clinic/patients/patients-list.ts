import { ChangeDetectionStrategy, Component, afterNextRender, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subject, debounceTime, distinctUntilChanged, finalize } from 'rxjs';
import { apiErrorMessage } from '../../../core/api/api-error';
import { PatientsService } from '../../../core/api/patients.service';
import { CanDirective } from '../../../core/auth/has-permission.directive';
import { PageMeta, Patient } from '../../../core/models';
import { Icon } from '../../../shared/ui/icon';
import { PageHeader } from '../../../shared/ui/page-header';
import { Pagination } from '../../../shared/ui/pagination';
import { humanize, initials, prettyPhone } from '../../../shared/util/format';

@Component({
  selector: 'app-patients-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Icon, PageHeader, Pagination, CanDirective],
  templateUrl: './patients-list.html',
})
export class PatientsList {
  private readonly api = inject(PatientsService);

  protected readonly search = signal('');
  protected readonly gender = signal('');
  protected readonly sort = signal('-created_at');
  protected readonly page = signal(1);

  protected readonly rows = signal<Patient[]>([]);
  protected readonly meta = signal<PageMeta | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  protected readonly initials = initials;
  protected readonly phone = prettyPhone;
  protected readonly humanize = humanize;

  private readonly searchInput = new Subject<string>();

  constructor() {
    this.searchInput.pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed()).subscribe((q) => {
      this.search.set(q.trim());
      this.page.set(1);
      this.load();
    });
    afterNextRender(() => this.load());
  }

  onSearch(q: string): void {
    this.searchInput.next(q);
  }

  setGender(g: string): void {
    this.gender.set(g);
    this.page.set(1);
    this.load();
  }

  setSort(s: string): void {
    this.sort.set(s);
    this.page.set(1);
    this.load();
  }

  goTo(page: number): void {
    this.page.set(page);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .list({ search: this.search(), gender: this.gender(), sort: this.sort(), page: this.page() })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (r) => {
          this.rows.set(r.data);
          this.meta.set(r.meta);
        },
        error: (e) => this.error.set(apiErrorMessage(e)),
      });
  }
}
