// Pay Matrix Master screen. Talks ONLY to PayMatrixService (never to the API directly).
import { Component, DestroyRef, OnDestroy, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AuthSessionService } from '../../../../../core/auth/auth-session.service';
import { LanguageService } from '../../../../../core/i18n/language.service';
import { TranslatePipe } from '../../../../../core/i18n/translate.pipe';
import {
  BulkRevisionResult,
  PayMatrixCorrectionResult,
  PayMatrixRecord,
  PayMatrixRevisionResult,
  PayMatrixStatus,
  PayMatrixSummary,
  PayMatrixWarning,
} from '../../../../../core/models/pay-matrix.model';
import { describeError, errorTextKey, statusLabelKey, warningTextKey } from '../../../../../core/models/pay-matrix.utils';
import { getPayMatrixPermissions } from '../pay-matrix.permissions';
import { PayMatrixDatePipe, PayMatrixMoneyPipe } from '../pipes/pay-matrix-format.pipes';
import { PayMatrixService } from '../../../../../core/services/pay-matrix.service';
import { SnackbarService } from '../../../../../shared/snackbar/snackbar.service';
import { PayMatrixBulkRevisionComponent } from './dialogs/pay-matrix-bulk-revision/pay-matrix-bulk-revision';
import { PayMatrixCorrectionComponent } from './dialogs/pay-matrix-correction/pay-matrix-correction';
import { PayMatrixDetailsComponent } from './dialogs/pay-matrix-details/pay-matrix-details';
import { PayMatrixFormComponent } from './dialogs/pay-matrix-form/pay-matrix-form';
import { PayMatrixHistoryComponent } from './dialogs/pay-matrix-history/pay-matrix-history';
import { PayMatrixRevisionComponent } from './dialogs/pay-matrix-revision/pay-matrix-revision';

type DialogState =
  | { kind: 'none' }
  | { kind: 'create' }
  | { kind: 'revise'; record: PayMatrixRecord }
  | { kind: 'correct'; record: PayMatrixRecord }
  | { kind: 'details'; record: PayMatrixRecord }
  | { kind: 'history'; levelCode: string; cellNo: number }
  | { kind: 'bulk' };

interface Toast {
  type: 'ok' | 'error' | 'warn';
  text: string;
}

@Component({
  selector: 'app-pay-matrix-page',
  standalone: true,
  imports: [
    RouterLink,
    TranslatePipe,
    PayMatrixDatePipe,
    PayMatrixMoneyPipe,
    PayMatrixFormComponent,
    PayMatrixRevisionComponent,
    PayMatrixCorrectionComponent,
    PayMatrixBulkRevisionComponent,
    PayMatrixDetailsComponent,
    PayMatrixHistoryComponent,
  ],
  templateUrl: './pay-matrix-page.html',
  styleUrls: ['./pay-matrix-shared.css', './pay-matrix-page.css'],
})
export class PayMatrixPageComponent implements OnDestroy {
  private readonly service = inject(PayMatrixService);
  private readonly snackbar = inject(SnackbarService);
  private readonly session = inject(AuthSessionService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly language = inject(LanguageService);

  // ---- permissions (UI only; the backend must check again)
  protected readonly permissions = getPayMatrixPermissions(this.session.user);
  protected readonly caps = this.service.capabilities;
  protected readonly pageSizes = [10, 25, 50];

  // ---- list state
  protected readonly items = signal<PayMatrixRecord[]>([]);
  protected readonly summary = signal<PayMatrixSummary | null>(null);
  protected readonly totalCount = signal(0);
  protected readonly pageNumber = signal(1);
  protected readonly pageSize = signal(10);
  protected readonly loading = signal(false);
  protected readonly loadErrorKey = signal<string | null>(null);

  // ---- filters
  protected readonly search = signal('');
  protected readonly cellFilter = signal('');
  protected readonly statusFilter = signal<PayMatrixStatus | ''>('');
  protected readonly hasFilters = computed(() => !!(this.search().trim() || this.cellFilter() || this.statusFilter()));

  // ---- selection (kept across pages)
  protected readonly selected = signal<Map<number, PayMatrixRecord>>(new Map());
  protected readonly selectedCount = computed(() => this.selected().size);
  protected readonly selectedList = computed(() => Array.from(this.selected().values()));

  // ---- dialog and toast
  protected readonly dialog = signal<DialogState>({ kind: 'none' });
  protected readonly toast = signal<Toast | null>(null);

  protected readonly totalPages = computed(() => Math.max(1, Math.ceil(this.totalCount() / this.pageSize())));
  protected readonly firstShown = computed(() => (this.totalCount() === 0 ? 0 : (this.pageNumber() - 1) * this.pageSize() + 1));
  protected readonly lastShown = computed(() => Math.min(this.totalCount(), this.pageNumber() * this.pageSize()));

  /** Rows on this page that can be selected for Bulk Revise. */
  protected readonly selectableOnPage = computed(() => this.items().filter((r) => r.allowedActions.revise.allowed));
  protected readonly allPageSelected = computed(() => {
    const rows = this.selectableOnPage();
    return rows.length > 0 && rows.every((r) => this.selected().has(r.payMatrixId));
  });

  protected readonly statusLabelKey = statusLabelKey;

  private loadSequence = 0;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    if (this.permissions.canView) {
      this.load();
    }
  }

  ngOnDestroy(): void {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }
  }

  // ================================================================ loading

  protected load(): void {
    const sequence = ++this.loadSequence;
    this.loading.set(true);
    this.loadErrorKey.set(null);
    this.service
      .getList({
        search: this.search().trim() || null,
        cellNo: this.cellFilter() ? Number(this.cellFilter()) : null,
        status: this.statusFilter() || null,
        pageNumber: this.pageNumber(),
        pageSize: this.pageSize(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          if (sequence !== this.loadSequence) {
            return; // an older request finished late; ignore it
          }
          // If the page no longer exists (e.g. after filtering), go to the last page.
          const lastPage = Math.max(1, Math.ceil(response.totalCount / response.pageSize));
          if (response.items.length === 0 && response.totalCount > 0 && this.pageNumber() > lastPage) {
            this.pageNumber.set(lastPage);
            this.load();
            return;
          }
          this.items.set(response.items);
          this.totalCount.set(response.totalCount);
          this.summary.set(response.summary);
          this.refreshSelection(response.items);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          if (sequence !== this.loadSequence) {
            return;
          }
          this.loading.set(false);
          this.loadErrorKey.set(errorTextKey(describeError(err)));
        },
      });
  }

  /** Keeps selected rows up to date, and drops rows that can no longer be revised. */
  private refreshSelection(fresh: PayMatrixRecord[]): void {
    const current = this.selected();
    if (current.size === 0) {
      return;
    }
    const next = new Map(current);
    for (const row of fresh) {
      if (next.has(row.payMatrixId)) {
        if (row.allowedActions.revise.allowed) {
          next.set(row.payMatrixId, row);
        } else {
          next.delete(row.payMatrixId);
        }
      }
    }
    this.selected.set(next);
  }

  protected refresh(): void {
    this.load();
  }

  // ================================================================ filters and paging

  protected onSearchInput(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }
    this.searchTimer = setTimeout(() => this.applyFilters(), 350);
  }

  protected onCellInput(event: Event): void {
    this.cellFilter.set((event.target as HTMLInputElement).value);
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }
    this.searchTimer = setTimeout(() => this.applyFilters(), 350);
  }

  protected onStatusChange(event: Event): void {
    this.statusFilter.set((event.target as HTMLSelectElement).value as PayMatrixStatus | '');
    this.applyFilters();
  }

  protected applyFilters(): void {
    this.pageNumber.set(1);
    this.load();
  }

  protected clearFilters(): void {
    this.search.set('');
    this.cellFilter.set('');
    this.statusFilter.set('');
    this.applyFilters();
  }

  protected goToPage(page: number): void {
    const target = Math.min(Math.max(1, page), this.totalPages());
    if (target !== this.pageNumber()) {
      this.pageNumber.set(target);
      this.load();
    }
  }

  protected onPageSize(event: Event): void {
    this.pageSize.set(Number((event.target as HTMLSelectElement).value));
    this.pageNumber.set(1);
    this.load();
  }

  // ================================================================ selection

  protected isSelected(id: number): boolean {
    return this.selected().has(id);
  }

  protected toggleRow(record: PayMatrixRecord): void {
    if (!record.allowedActions.revise.allowed) {
      return;
    }
    const next = new Map(this.selected());
    if (next.has(record.payMatrixId)) {
      next.delete(record.payMatrixId);
    } else {
      next.set(record.payMatrixId, record);
    }
    this.selected.set(next);
  }

  protected selectAllOnPage(): void {
    const next = new Map(this.selected());
    if (this.allPageSelected()) {
      for (const r of this.selectableOnPage()) {
        next.delete(r.payMatrixId);
      }
    } else {
      for (const r of this.selectableOnPage()) {
        next.set(r.payMatrixId, r);
      }
    }
    this.selected.set(next);
  }

  protected clearSelection(): void {
    this.selected.set(new Map());
  }

  // ================================================================ dialogs

  protected openCreate(): void {
    this.dialog.set({ kind: 'create' });
  }
  protected openRevise(record: PayMatrixRecord): void {
    this.dialog.set({ kind: 'revise', record });
  }
  protected openCorrect(record: PayMatrixRecord): void {
    this.dialog.set({ kind: 'correct', record });
  }
  protected openDetails(record: PayMatrixRecord): void {
    this.dialog.set({ kind: 'details', record });
  }
  protected openHistory(levelCode: string, cellNo: number): void {
    this.dialog.set({ kind: 'history', levelCode, cellNo });
  }
  protected openBulk(): void {
    if (this.selectedCount() > 0) {
      this.dialog.set({ kind: 'bulk' });
    }
  }
  protected closeDialog(): void {
    this.dialog.set({ kind: 'none' });
  }

  // Narrowing helpers for the template.
  protected reviseRecord(): PayMatrixRecord | null {
    const d = this.dialog();
    return d.kind === 'revise' ? d.record : null;
  }
  protected correctRecord(): PayMatrixRecord | null {
    const d = this.dialog();
    return d.kind === 'correct' ? d.record : null;
  }
  protected detailsRecord(): PayMatrixRecord | null {
    const d = this.dialog();
    return d.kind === 'details' ? d.record : null;
  }
  protected historyTarget(): { levelCode: string; cellNo: number } | null {
    const d = this.dialog();
    return d.kind === 'history' ? { levelCode: d.levelCode, cellNo: d.cellNo } : null;
  }

  // ================================================================ results of dialogs

  protected onCreated(record: PayMatrixRecord): void {
    this.closeDialog();
    this.load();
    this.snackbar.show('success', `Pay matrix ${record.levelCode} / Cell ${record.cellNo} created successfully.`);
  }


  protected onRevised(result: PayMatrixRevisionResult): void {
    this.closeDialog();
    this.load();
    this.showToast('ok', this.language.t('Pay matrix revised. A new version was created and the old version was closed.'), result.warnings);
  }

  protected onCorrected(result: PayMatrixCorrectionResult): void {
    this.closeDialog();
    this.load();
    this.showToast('ok', this.language.t('Correction saved and recorded in the audit history.'), result.warnings);
  }

  protected onBulkRevised(result: BulkRevisionResult): void {
    this.closeDialog();
    this.clearSelection();
    this.load();
    this.showToast(
      'ok',
      `${result.revisions.length} ${this.language.t('record(s) revised. New versions were created.')}`,
      result.warnings
    );
  }

  protected showHistoryFromDetails(record: PayMatrixRecord): void {
    this.openHistory(record.levelCode, record.cellNo);
  }

  // ================================================================ toast

  private showToast(type: Toast['type'], text: string, warnings: PayMatrixWarning[] = []): void {
    const extra = warnings.map((w) => `${w.count} ${this.language.t(warningTextKey(w.code))}`);
    this.toast.set({ type: extra.length > 0 ? 'warn' : type, text: [text, ...extra].join(' ') });
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }
    this.toastTimer = setTimeout(() => this.toast.set(null), 9000);
  }

  protected dismissToast(): void {
    this.toast.set(null);
  }
}
