// Details dialog: every field, the four dependency counts, and whether Edit / Revise / Correction is allowed (and why).
import { Component, DestroyRef, OnInit, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { LanguageService } from '../../../../../../../core/i18n/language.service';
import { TranslatePipe } from '../../../../../../../core/i18n/translate.pipe';
import { PayMatrixRecord } from '../../../../../../../core/models/pay-matrix.model';
import { describeError, errorTextKey, statusLabelKey } from '../../../../../../../core/models/pay-matrix.utils';
import { PayMatrixDatePipe, PayMatrixMoneyPipe } from '../../../pipes/pay-matrix-format.pipes';
import { PayMatrixService } from '../../../../../../../core/services/pay-matrix.service';
import { PayMatrixDialogComponent } from '../pay-matrix-dialog/pay-matrix-dialog';

@Component({
  selector: 'app-pay-matrix-details',
  standalone: true,
  imports: [TranslatePipe, PayMatrixDialogComponent, PayMatrixDatePipe, PayMatrixMoneyPipe],
  templateUrl: './pay-matrix-details.html',
  styleUrls: ['../../pay-matrix-shared.css', './pay-matrix-details.css'],
})
export class PayMatrixDetailsComponent implements OnInit {
  private readonly service = inject(PayMatrixService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly language = inject(LanguageService);

  /** The row the user clicked (shown at once while the fresh copy loads). */
  readonly record = input.required<PayMatrixRecord>();
  readonly closed = output<void>();
  /** Lets the user jump to the version history of this Level + Cell. */
  readonly historyRequested = output<PayMatrixRecord>();

  protected readonly fresh = signal<PayMatrixRecord | null>(null);
  protected readonly loading = signal(true);
  protected readonly errorKey = signal<string | null>(null);

  protected readonly statusLabelKey = statusLabelKey;

  ngOnInit(): void {
    this.service
      .getById(this.record().payMatrixId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.fresh.set(r);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.loading.set(false);
          this.errorKey.set(errorTextKey(describeError(err)));
        },
      });
  }

  protected current(): PayMatrixRecord {
    return this.fresh() ?? this.record();
  }
}
