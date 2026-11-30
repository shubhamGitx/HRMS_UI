// Bulk Revise dialog: revise several selected records with ONE common effective date.
// Step 1 enter values -> step 2 check (dry run, nothing saved) and review -> confirm -> ONE all-or-nothing save.
import { Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { LanguageService } from '../../../../../../../core/i18n/language.service';
import { TranslatePipe } from '../../../../../../../core/i18n/translate.pipe';
import {
  BulkRevisePayMatrixRequest,
  BulkRevisionCheck,
  BulkRevisionResult,
  PayMatrixRecord,
} from '../../../../../../../core/models/pay-matrix.model';
import { describeError, errorTextKey, firstErrorKey, isValidIsoDate } from '../../../../../../../core/models/pay-matrix.utils';
import { PayMatrixDatePipe, PayMatrixMoneyPipe } from '../../../pipes/pay-matrix-format.pipes';
import { PayMatrixService } from '../../../../../../../core/services/pay-matrix.service';
import { PayMatrixDialogComponent } from '../pay-matrix-dialog/pay-matrix-dialog';

@Component({
  selector: 'app-pay-matrix-bulk-revision',
  standalone: true,
  imports: [ReactiveFormsModule, TranslatePipe, PayMatrixDialogComponent, PayMatrixDatePipe, PayMatrixMoneyPipe],
  templateUrl: './pay-matrix-bulk-revision.html',
  styleUrls: ['../../pay-matrix-shared.css', './pay-matrix-bulk-revision.css'],
})
export class PayMatrixBulkRevisionComponent {
  private readonly service = inject(PayMatrixService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly language = inject(LanguageService);

  /** The selected records, as shown in the list. */
  readonly records = input.required<PayMatrixRecord[]>();
  readonly saved = output<BulkRevisionResult>();
  readonly closed = output<void>();

  protected readonly step = signal<'form' | 'review'>('form');
  protected readonly checking = signal(false);
  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  protected readonly errorKey = signal<string | null>(null);
  protected readonly check = signal<BulkRevisionCheck | null>(null);
  /** payMatrixId -> amount text typed by the user. */
  protected readonly amounts = signal<Record<number, string>>({});

  protected readonly form = new FormGroup({
    effectiveFrom: new FormControl<string>('', { nonNullable: true, validators: [Validators.required] }),
    orderReference: new FormControl<string>('', { nonNullable: true, validators: [Validators.maxLength(100)] }),
    remarks: new FormControl<string>('', { nonNullable: true, validators: [Validators.maxLength(500)] }),
  });

  protected readonly busy = computed(() => this.checking() || this.saving());
  protected readonly invalidCount = computed(() => (this.check()?.items ?? []).filter((i) => !i.eligible).length);

  /** Review rows in the order the user selected them. */
  protected readonly reviewRows = computed(() => {
    const check = this.check();
    return check ? check.items : [];
  });

  protected setAmount(id: number, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.amounts.update((a) => ({ ...a, [id]: value }));
  }

  protected amountOf(id: number): string {
    return this.amounts()[id] ?? '';
  }

  protected dateError(): string | null {
    const control = this.form.controls.effectiveFrom;
    if (!(control.touched || this.submitted())) {
      return null;
    }
    return firstErrorKey(control, { required: 'Effective From is required.' });
  }

  protected missingAmount(id: number): boolean {
    if (!this.submitted()) {
      return false;
    }
    const text = (this.amounts()[id] ?? '').trim();
    return text === '' || !(Number(text) > 0);
  }

  private buildRequest(): BulkRevisePayMatrixRequest {
    const v = this.form.getRawValue();
    return {
      effectiveFrom: v.effectiveFrom,
      orderReference: v.orderReference.trim() || null,
      remarks: v.remarks.trim() || null,
      items: this.records().map((r) => ({
        payMatrixId: r.payMatrixId,
        revisedAmount: Number((this.amounts()[r.payMatrixId] ?? '').trim()),
      })),
    };
  }

  /** Step 1 -> 2: ask the service to check every row. Nothing is saved. */
  protected runCheck(): void {
    this.submitted.set(true);
    this.errorKey.set(null);
    this.form.markAllAsTouched();
    const anyMissing = this.records().some((r) => this.missingAmount(r.payMatrixId));
    if (this.form.invalid || !isValidIsoDate(this.form.controls.effectiveFrom.value) || anyMissing || this.busy()) {
      return;
    }
    this.checking.set(true);
    this.service
      .validateBulkRevision(this.buildRequest())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (check) => {
          this.checking.set(false);
          this.check.set(check);
          this.step.set('review');
        },
        error: (err: unknown) => {
          this.checking.set(false);
          this.errorKey.set(errorTextKey(describeError(err)));
        },
      });
  }

  protected back(): void {
    this.step.set('form');
  }

  protected confirm(): void {
    if (this.busy() || !this.check()?.canSubmit) {
      return;
    }
    this.saving.set(true);
    this.errorKey.set(null);
    this.service
      .bulkRevise(this.buildRequest())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.saving.set(false);
          this.saved.emit(result);
        },
        error: (err: unknown) => {
          // Nothing was saved (the save is all-or-nothing). Show why, and refresh the row report.
          this.saving.set(false);
          this.errorKey.set(errorTextKey(describeError(err)));
          this.rerunCheck();
        },
      });
  }

  private rerunCheck(): void {
    this.service
      .validateBulkRevision(this.buildRequest())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (check) => this.check.set(check), error: () => undefined });
  }

}
