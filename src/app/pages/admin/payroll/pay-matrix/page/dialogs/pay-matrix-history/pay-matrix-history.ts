// History dialog: every version of a Level + Cell in date order, plus the audit trail.
import { Component, DestroyRef, OnInit, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';
import { LanguageService } from '../../../../../../../core/i18n/language.service';
import { TranslatePipe } from '../../../../../../../core/i18n/translate.pipe';
import { PayMatrixAuditEntry, PayMatrixRecord, PayMatrixSnapshot } from '../../../../../../../core/models/pay-matrix.model';
import {
  auditActionKey,
  describeError,
  errorTextKey,
  formatIsoDate,
  formatMoney,
  statusLabelKey,
} from '../../../../../../../core/models/pay-matrix.utils';
import { PayMatrixDateTimePipe, PayMatrixDatePipe, PayMatrixMoneyPipe } from '../../../pipes/pay-matrix-format.pipes';
import { PayMatrixService } from '../../../../../../../core/services/pay-matrix.service';
import { PayMatrixDialogComponent } from '../pay-matrix-dialog/pay-matrix-dialog';

interface ChangeLine {
  /** English label (translation key). */
  labelKey: string;
  oldText: string;
  newText: string;
}

@Component({
  selector: 'app-pay-matrix-history',
  standalone: true,
  imports: [TranslatePipe, PayMatrixDialogComponent, PayMatrixDatePipe, PayMatrixDateTimePipe, PayMatrixMoneyPipe],
  templateUrl: './pay-matrix-history.html',
  styleUrls: ['../../pay-matrix-shared.css', './pay-matrix-history.css'],
})
export class PayMatrixHistoryComponent implements OnInit {
  private readonly service = inject(PayMatrixService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly language = inject(LanguageService);

  readonly levelCode = input.required<string>();
  readonly cellNo = input.required<number>();
  readonly closed = output<void>();

  protected readonly loading = signal(true);
  protected readonly errorKey = signal<string | null>(null);
  protected readonly versions = signal<PayMatrixRecord[]>([]);
  protected readonly audit = signal<PayMatrixAuditEntry[]>([]);
  /** Id of the version whose details are expanded. */
  protected readonly expandedId = signal<number | null>(null);

  protected readonly statusLabelKey = statusLabelKey;
  protected readonly auditActionKey = auditActionKey;

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.errorKey.set(null);
    forkJoin({
      history: this.service.getVersionHistory(this.levelCode(), this.cellNo()),
      audit: this.service.getAuditHistory(this.levelCode(), this.cellNo()),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ history, audit }) => {
          this.versions.set(history.versions);
          this.audit.set(audit);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.loading.set(false);
          this.errorKey.set(errorTextKey(describeError(err)));
        },
      });
  }

  protected toggle(id: number): void {
    this.expandedId.update((current) => (current === id ? null : id));
  }

  /** Only the fields that changed (all fields for a new record). */
  protected changes(entry: PayMatrixAuditEntry): ChangeLine[] {
    const lang = this.language.langCode();
    const open = this.language.t('Open ended');
    const fields: { key: keyof PayMatrixSnapshot; labelKey: string; format: (s: PayMatrixSnapshot) => string }[] = [
      { key: 'levelCode', labelKey: 'Level', format: (s) => s.levelCode },
      { key: 'cellNo', labelKey: 'Cell', format: (s) => String(s.cellNo) },
      { key: 'sanctionedAmount', labelKey: 'Amount', format: (s) => formatMoney(s.sanctionedAmount, lang) },
      { key: 'effectiveFrom', labelKey: 'Effective From', format: (s) => formatIsoDate(s.effectiveFrom, lang) },
      {
        key: 'effectiveTo',
        labelKey: 'Effective To',
        format: (s) => (s.effectiveTo ? formatIsoDate(s.effectiveTo, lang) : open),
      },
    ];
    const lines: ChangeLine[] = [];
    for (const f of fields) {
      const before = entry.oldValue;
      if (before === null || before[f.key] !== entry.newValue[f.key]) {
        lines.push({
          labelKey: f.labelKey,
          oldText: before === null ? '' : f.format(before),
          newText: f.format(entry.newValue),
        });
      }
    }
    return lines;
  }

  protected auditFor(id: number): PayMatrixAuditEntry[] {
    return this.audit().filter((a) => a.payMatrixId === id);
  }
}
