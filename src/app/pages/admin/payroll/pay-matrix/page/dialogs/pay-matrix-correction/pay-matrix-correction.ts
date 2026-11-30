// Correction dialog: fixes a DATA-ENTRY MISTAKE in an existing record (not an official revision).
// A reason is mandatory. The change is applied at once and written to the audit trail.
import { Component, DestroyRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { LanguageService } from '../../../../../../../core/i18n/language.service';
import { TranslatePipe } from '../../../../../../../core/i18n/translate.pipe';
import { PAY_MATRIX_LIMITS, PayMatrixCorrectionResult, PayMatrixRecord } from '../../../../../../../core/models/pay-matrix.model';
import { describeError, errorTextKey, firstErrorKey } from '../../../../../../../core/models/pay-matrix.utils';
import { PayMatrixDatePipe, PayMatrixMoneyPipe } from '../../../pipes/pay-matrix-format.pipes';
import { PayMatrixService } from '../../../../../../../core/services/pay-matrix.service';
import { PayMatrixDialogComponent } from '../pay-matrix-dialog/pay-matrix-dialog';

type CorrectionField = 'correctedAmount' | 'correctedEffectiveFrom' | 'correctedEffectiveTo' | 'reason' | 'orderReference';

@Component({
  selector: 'app-pay-matrix-correction',
  standalone: true,
  imports: [ReactiveFormsModule, TranslatePipe, PayMatrixDialogComponent, PayMatrixDatePipe, PayMatrixMoneyPipe],
  templateUrl: './pay-matrix-correction.html',
  styleUrls: ['../../pay-matrix-shared.css', './pay-matrix-correction.css'],
})
export class PayMatrixCorrectionComponent implements OnInit {
  private readonly service = inject(PayMatrixService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly language = inject(LanguageService);

  readonly record = input.required<PayMatrixRecord>();
  readonly saved = output<PayMatrixCorrectionResult>();
  readonly closed = output<void>();

  protected readonly step = signal<'form' | 'review'>('form');
  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  protected readonly errorKey = signal<string | null>(null);
  protected readonly serverFieldErrors = signal<Record<string, string>>({});

  protected readonly form = new FormGroup({
    correctedAmount: new FormControl<number | null>(null, [
      Validators.required,
      Validators.min(0.01),
      Validators.max(PAY_MATRIX_LIMITS.amountMax),
      Validators.pattern(/^\d+(\.\d{1,2})?$/),
    ]),
    correctedEffectiveFrom: new FormControl<string>('', { nonNullable: true, validators: [Validators.required] }),
    correctedEffectiveTo: new FormControl<string>('', { nonNullable: true }),
    orderReference: new FormControl<string>('', { nonNullable: true, validators: [Validators.maxLength(100)] }),
    reason: new FormControl<string>('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(PAY_MATRIX_LIMITS.reasonMinLength)],
    }),
  });

  protected readonly datesLocked = computed(() => !this.record().allowedActions.correctDates.allowed);

  private readonly messages: Record<string, Record<string, string>> = {
    correctedAmount: {
      required: 'Amount is required.',
      min: 'Amount must be greater than zero.',
      max: 'Amount is too large.',
      pattern: 'Use at most 2 decimal places.',
    },
    correctedEffectiveFrom: { required: 'Effective From is required.' },
    orderReference: { maxlength: 'Order reference can have at most 100 characters.' },
    reason: {
      required: 'A reason of at least 10 characters is required.',
      minlength: 'A reason of at least 10 characters is required.',
    },
  };

  ngOnInit(): void {
    const r = this.record();
    this.form.patchValue({
      correctedAmount: r.sanctionedAmount,
      correctedEffectiveFrom: r.effectiveFrom,
      correctedEffectiveTo: r.effectiveTo ?? '',
      orderReference: r.orderReference ?? '',
    });
    if (!r.allowedActions.correct.allowed) {
      this.form.disable();
    } else if (this.datesLocked()) {
      this.form.controls.correctedEffectiveFrom.disable();
      this.form.controls.correctedEffectiveTo.disable();
    }
  }

  protected canCorrect(): boolean {
    return this.record().allowedActions.correct.allowed;
  }

  protected fieldError(name: CorrectionField): string | null {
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
    if (name === 'correctedEffectiveTo') {
      const v = this.form.getRawValue();
      if (v.correctedEffectiveTo && v.correctedEffectiveFrom && v.correctedEffectiveTo < v.correctedEffectiveFrom) {
        return 'Effective To cannot be before Effective From.';
      }
    }
    return null;
  }

  protected clearServerError(name: string): void {
    if (this.serverFieldErrors()[name]) {
      this.serverFieldErrors.update((e) => ({ ...e, [name]: '' }));
    }
  }

  /** The values the user typed (disabled controls are included by getRawValue). */
  protected proposed() {
    const v = this.form.getRawValue();
    return {
      amount: Number(v.correctedAmount),
      from: v.correctedEffectiveFrom,
      to: v.correctedEffectiveTo || null,
      order: v.orderReference.trim() || null,
    };
  }

  protected amountChanged(): boolean {
    return this.proposed().amount !== this.record().sanctionedAmount;
  }
  protected fromChanged(): boolean {
    return this.proposed().from !== this.record().effectiveFrom;
  }
  protected toChanged(): boolean {
    return this.proposed().to !== this.record().effectiveTo;
  }
  protected anyChange(): boolean {
    return this.amountChanged() || this.fromChanged() || this.toChanged();
  }

  protected review(): void {
    this.submitted.set(true);
    this.errorKey.set(null);
    this.form.markAllAsTouched();
    const bad =
      this.form.invalid ||
      !!this.fieldError('correctedEffectiveTo') ||
      !!this.fieldError('reason');
    if (bad) {
      return;
    }
    if (!this.anyChange()) {
      this.serverFieldErrors.set({ correctedAmount: 'Nothing was changed. Enter at least one corrected value.' });
      return;
    }
    this.serverFieldErrors.set({});
    this.step.set('review');
  }

  protected back(): void {
    this.step.set('form');
  }

  protected confirm(): void {
    if (this.saving()) {
      return;
    }
    const p = this.proposed();
    this.saving.set(true);
    this.errorKey.set(null);
    // Send only what is being corrected.
    this.service
      .correct(this.record().payMatrixId, {
        correctedAmount: this.amountChanged() ? p.amount : null,
        correctedEffectiveFrom: this.fromChanged() ? p.from : null,
        correctedEffectiveTo: this.toChanged() ? p.to : null,
        reason: this.form.controls.reason.value.trim(),
        orderReference: p.order,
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
