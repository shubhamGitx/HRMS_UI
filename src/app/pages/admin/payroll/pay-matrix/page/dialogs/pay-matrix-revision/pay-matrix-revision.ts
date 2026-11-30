// Revise dialog: official rate change. Creates a NEW version; the old one is only closed, never overwritten.
// Step 1 = enter the new values, step 2 = review old vs new and confirm.
import { Component, DestroyRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { LanguageService } from '../../../../../../../core/i18n/language.service';
import { TranslatePipe } from '../../../../../../../core/i18n/translate.pipe';
import { PAY_MATRIX_LIMITS, PayMatrixRecord, PayMatrixRevisionResult } from '../../../../../../../core/models/pay-matrix.model';
import { addDaysIso, describeError, errorTextKey, firstErrorKey, isValidIsoDate } from '../../../../../../../core/models/pay-matrix.utils';
import { PayMatrixDatePipe, PayMatrixMoneyPipe } from '../../../pipes/pay-matrix-format.pipes';
import { PayMatrixService } from '../../../../../../../core/services/pay-matrix.service';
import { PayMatrixDialogComponent } from '../pay-matrix-dialog/pay-matrix-dialog';

@Component({
  selector: 'app-pay-matrix-revision',
  standalone: true,
  imports: [ReactiveFormsModule, TranslatePipe, PayMatrixDialogComponent, PayMatrixDatePipe, PayMatrixMoneyPipe],
  templateUrl: './pay-matrix-revision.html',
  styleUrls: ['../../pay-matrix-shared.css', './pay-matrix-revision.css'],
})
export class PayMatrixRevisionComponent implements OnInit {
  private readonly service = inject(PayMatrixService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly language = inject(LanguageService);

  readonly record = input.required<PayMatrixRecord>();
  readonly saved = output<PayMatrixRevisionResult>();
  readonly closed = output<void>();

  protected readonly step = signal<'form' | 'review'>('form');
  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  protected readonly errorKey = signal<string | null>(null);
  protected readonly serverFieldErrors = signal<Record<string, string>>({});

  protected readonly form = new FormGroup({
    revisedAmount: new FormControl<number | null>(null, [
      Validators.required,
      Validators.min(0.01),
      Validators.max(PAY_MATRIX_LIMITS.amountMax),
      Validators.pattern(/^\d+(\.\d{1,2})?$/),
    ]),
    newEffectiveFrom: new FormControl<string>('', { nonNullable: true, validators: [Validators.required] }),
    orderReference: new FormControl<string>('', { nonNullable: true, validators: [Validators.maxLength(100)] }),
    remarks: new FormControl<string>('', { nonNullable: true, validators: [Validators.maxLength(500)] }),
  });

  protected readonly blocked = computed(() => !this.record().allowedActions.revise.allowed);

  private readonly messages: Record<string, Record<string, string>> = {
    revisedAmount: {
      required: 'Amount is required.',
      min: 'Amount must be greater than zero.',
      max: 'Amount is too large.',
      pattern: 'Use at most 2 decimal places.',
    },
    newEffectiveFrom: { required: 'Effective From is required.' },
    orderReference: { maxlength: 'Order reference can have at most 100 characters.' },
    remarks: { maxlength: 'Remarks can have at most 500 characters.' },
  };

  ngOnInit(): void {
    if (this.blocked()) {
      this.form.disable();
    }
  }

  /** Same rules as the backend, so the user sees the problem before sending. */
  protected fieldError(name: 'revisedAmount' | 'newEffectiveFrom' | 'orderReference' | 'remarks'): string | null {
    const server = this.serverFieldErrors()[name];
    if (server) {
      return server;
    }
    const control = this.form.controls[name];
    if (!(control.touched || this.submitted())) {
      return null;
    }
    const base = firstErrorKey(control, this.messages[name] ?? {});
    if (base) {
      return base;
    }
    const r = this.record();
    const amount = this.form.controls.revisedAmount.value;
    const date = this.form.controls.newEffectiveFrom.value;
    if (name === 'revisedAmount' && amount !== null && Number(amount) === r.sanctionedAmount) {
      return 'The revised amount is the same as the current amount.';
    }
    if (name === 'newEffectiveFrom' && isValidIsoDate(date)) {
      if (date <= r.effectiveFrom) {
        return 'The new effective date must be after the current effective from date.';
      }
      if (r.effectiveTo !== null && date <= r.effectiveTo) {
        return 'The new effective date must be after the end date of the current version.';
      }
    }
    return null;
  }

  protected clearServerError(name: string): void {
    if (this.serverFieldErrors()[name]) {
      this.serverFieldErrors.update((e) => ({ ...e, [name]: '' }));
    }
  }

  /** What the old version's end date will be after the revision. */
  protected closingDate(): string | null {
    const r = this.record();
    if (r.effectiveTo !== null) {
      return r.effectiveTo;
    }
    const from = this.form.controls.newEffectiveFrom.value;
    return isValidIsoDate(from) ? addDaysIso(from, -1) : null;
  }

  protected review(): void {
    this.submitted.set(true);
    this.errorKey.set(null);
    this.form.markAllAsTouched();
    const hasProblem =
      this.form.invalid ||
      !!this.fieldError('revisedAmount') ||
      !!this.fieldError('newEffectiveFrom');
    if (hasProblem) {
      return;
    }
    this.step.set('review');
  }

  protected back(): void {
    this.step.set('form');
  }

  protected confirm(): void {
    if (this.saving()) {
      return;
    }
    const v = this.form.getRawValue();
    this.saving.set(true);
    this.errorKey.set(null);
    this.service
      .revise(this.record().payMatrixId, {
        revisedAmount: Number(v.revisedAmount),
        newEffectiveFrom: v.newEffectiveFrom,
        orderReference: v.orderReference.trim() || null,
        remarks: v.remarks.trim() || null,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.saving.set(false);
          this.saved.emit(result);
        },
        error: (err: unknown) => {
          const e = describeError(err);
          this.saving.set(false);
          this.serverFieldErrors.set(e.fieldErrors);
          this.errorKey.set(errorTextKey(e));
          this.step.set('form');
        },
      });
  }
}
