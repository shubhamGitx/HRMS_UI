// Create / Edit dialog. One form for both (the API checks the rules again, like a real backend).
import { Component, DestroyRef, OnInit, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { LanguageService } from '../../../../../../../core/i18n/language.service';
import { TranslatePipe } from '../../../../../../../core/i18n/translate.pipe';
import { PAY_MATRIX_LIMITS, PayMatrixRecord } from '../../../../../../../core/models/pay-matrix.model';
import { describeError, errorTextKey, firstErrorKey } from '../../../../../../../core/models/pay-matrix.utils';
import { PayMatrixService } from '../../../../../../../core/services/pay-matrix.service';
import { SnackbarService } from '../../../../../../../shared/snackbar/snackbar.service';
import { PayMatrixDialogComponent } from '../pay-matrix-dialog/pay-matrix-dialog';

/** Effective To must not be before Effective From (ISO dates compare correctly as text). */
function toNotBeforeFrom(group: AbstractControl): ValidationErrors | null {
  const from = group.get('effectiveFrom')?.value as string | null;
  const to = group.get('effectiveTo')?.value as string | null;
  return from && to && to < from ? { toBeforeFrom: true } : null;
}

@Component({
  selector: 'app-pay-matrix-form',
  standalone: true,
  imports: [ReactiveFormsModule, TranslatePipe, PayMatrixDialogComponent],
  templateUrl: './pay-matrix-form.html',
  styleUrls: ['../../pay-matrix-shared.css', './pay-matrix-form.css'],
})
export class PayMatrixFormComponent implements OnInit {
  private readonly service = inject(PayMatrixService);
  private readonly snackbar = inject(SnackbarService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly language = inject(LanguageService);

  readonly saved = output<PayMatrixRecord>();
  readonly closed = output<void>();

  protected readonly limits = PAY_MATRIX_LIMITS;
  protected readonly saving = signal(false);
  protected readonly levels = signal<{ levelCode: string; nextCellNo: number }[]>([]);
  protected readonly levelsLoading = signal(false);
  protected readonly levelsError = signal('');
  protected readonly submitted = signal(false);
  protected readonly errorKey = signal<string | null>(null);
  protected readonly blockedReasons = signal<string[]>([]);
  protected readonly serverFieldErrors = signal<Record<string, string>>({});

  protected readonly form = new FormGroup(
    {
      levelCode: new FormControl<string>('', {
        nonNullable: true,
        validators: [
          Validators.required,
          Validators.maxLength(PAY_MATRIX_LIMITS.levelCodeMaxLength),
          Validators.pattern(/^[A-Za-z0-9_-]+$/),
        ],
      }),
      cellNo: new FormControl<number | null>(null, [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)]),
      sanctionedAmount: new FormControl<number | null>(null, [
        Validators.required,
        Validators.min(0.01),
        Validators.max(PAY_MATRIX_LIMITS.amountMax),
        Validators.pattern(/^\d+(\.\d{1,2})?$/),
      ]),
      effectiveFrom: new FormControl<string>('', { nonNullable: true, validators: [Validators.required] }),
      effectiveTo: new FormControl<string>('', { nonNullable: true }),
      orderReference: new FormControl<string>('', { nonNullable: true, validators: [Validators.maxLength(100)] }),
      remarks: new FormControl<string>('', { nonNullable: true, validators: [Validators.maxLength(500)] }),
    },
    { validators: [toNotBeforeFrom] }
  );


  // English messages (translation keys) for each validator.
  private readonly messages: Record<string, Record<string, string>> = {
    levelCode: {
      required: 'Level is required.',
      maxlength: 'Level can have at most 20 characters.',
      pattern: 'Use letters, digits, - or _ in the level code.',
    },
    cellNo: {
      required: 'Cell is required.',
      min: 'Cell must be a whole number of 1 or more.',
      pattern: 'Cell must be a whole number of 1 or more.',
    },
    sanctionedAmount: {
      required: 'Amount is required.',
      min: 'Amount must be greater than zero.',
      max: 'Amount is too large.',
      pattern: 'Use at most 2 decimal places.',
    },
    effectiveFrom: { required: 'Effective From is required.' },
    orderReference: { maxlength: 'Order reference can have at most 100 characters.' },
    remarks: { maxlength: 'Remarks can have at most 500 characters.' },
  };

  ngOnInit(): void {
    this.loadLevels();
  }

  protected loadLevels(): void {
    this.levelsLoading.set(true);
    this.levelsError.set('');
    this.service.getLevels().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: levels => {
        this.levels.set(levels);
        this.levelsLoading.set(false);
      },
      error: () => {
        this.levelsError.set('Unable to load pay matrix levels.');
        this.levelsLoading.set(false);
      },
    });
  }

  protected selectLevel(): void {
    const selected = this.levels().find(level => level.levelCode === this.form.controls.levelCode.value);
    this.form.controls.cellNo.setValue(selected?.nextCellNo ?? null);
    this.clearServerError('levelCode');
  }

  /** Message (English key) to show under a field, or null. Server errors win over local ones. */
  protected fieldError(name: string): string | null {
    const server = this.serverFieldErrors()[name];
    if (server) {
      return server;
    }
    const control = this.form.get(name);
    if (!control || !(control.touched || this.submitted())) {
      return null;
    }
    return firstErrorKey(control, this.messages[name] ?? {});
  }

  protected rangeError(): string | null {
    const show = this.form.controls.effectiveTo.touched || this.submitted();
    if (this.form.hasError('toBeforeFrom') && show) {
      return 'Effective To cannot be before Effective From.';
    }
    return this.serverFieldErrors()['effectiveTo'] ?? null;
  }

  protected clearServerError(name: string): void {
    if (this.serverFieldErrors()[name]) {
      this.serverFieldErrors.update((e) => ({ ...e, [name]: '' }));
    }
  }

  protected save(): void {
    this.submitted.set(true);
    this.errorKey.set(null);
    this.serverFieldErrors.set({});
    this.form.markAllAsTouched();
    if (this.saving()) {
      return;
    }
    if (this.form.invalid) {
      this.snackbar.show('warning', 'Please correct the highlighted fields before submitting.');
      return;
    }
    const v = this.form.getRawValue();
    const body = {
      levelCode: v.levelCode.trim().toUpperCase(),
      cellNo: Number(v.cellNo),
      sanctionedAmount: Number(v.sanctionedAmount),
      effectiveFrom: v.effectiveFrom,
      effectiveTo: v.effectiveTo || null,
      orderReference: v.orderReference.trim() || null,
      remarks: v.remarks.trim() || null,
    };
    this.saving.set(true);
    this.service.create(body).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.saved.emit(saved);
      },
      error: (err: unknown) => {
        const e = describeError(err);
        this.saving.set(false);
        this.serverFieldErrors.set(e.fieldErrors);
        this.blockedReasons.set(e.reasons);
        this.errorKey.set(errorTextKey(e));
        this.snackbar.show('error', errorTextKey(e));
      },
    });
  }
}
