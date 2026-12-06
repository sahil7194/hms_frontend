import { ChangeDetectionStrategy, Component, DestroyRef, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, debounceTime, distinctUntilChanged, of, switchMap, tap } from 'rxjs';
import { MedicinesService } from '../../../core/api/medicines.service';
import { Medicine } from '../../../core/models';
import { Icon } from '../../../shared/ui/icon';
import { humanize } from '../../../shared/util/format';

/** Medicine autocomplete (GET /medicines?search=&is_active=true, 10 rows). Enter on no match adds free text. */
@Component({
  selector: 'app-medicine-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'relative block' },
  templateUrl: './medicine-picker.html',
})
export class MedicinePicker {
  private readonly api = inject(MedicinesService);

  readonly picked = output<Medicine>();
  readonly freeText = output<string>();

  protected readonly humanize = humanize;
  protected readonly term = signal('');
  protected readonly results = signal<Medicine[]>([]);
  protected readonly open = signal(false);
  protected readonly active = signal(0);
  protected readonly loading = signal(false);

  private readonly term$ = new Subject<string>();

  constructor() {
    this.term$
      .pipe(
        debounceTime(200),
        distinctUntilChanged(),
        tap(() => this.loading.set(true)),
        switchMap((t) => (t.trim() ? this.api.search(t).pipe(catchError(() => of([] as Medicine[]))) : of([] as Medicine[]))),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((list) => {
        this.loading.set(false);
        this.results.set(list);
        this.active.set(0);
      });
  }

  /** Options: matches, then "add as free text". */
  protected optionCount(): number {
    return this.results().length + (this.term().trim() ? 1 : 0);
  }

  onInput(v: string): void {
    this.term.set(v);
    this.open.set(true);
    this.term$.next(v);
  }

  onKey(e: KeyboardEvent): void {
    const n = this.optionCount();
    if (e.key === 'ArrowDown' && n) {
      e.preventDefault();
      this.open.set(true);
      this.active.update((i) => (i + 1) % n);
    } else if (e.key === 'ArrowUp' && n) {
      e.preventDefault();
      this.active.update((i) => (i - 1 + n) % n);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      this.choose(this.active());
    } else if (e.key === 'Escape') {
      this.open.set(false);
    }
  }

  choose(i: number): void {
    const m = this.results()[i];
    if (m) this.picked.emit(m);
    else if (this.term().trim()) this.freeText.emit(this.term().trim());
    else return;
    this.reset();
  }

  /** Delay so a click on an option lands before the list closes. */
  onBlur(): void {
    setTimeout(() => this.open.set(false), 150);
  }

  private reset(): void {
    this.term.set('');
    this.results.set([]);
    this.term$.next('');
    this.open.set(false);
    this.active.set(0);
  }
}
