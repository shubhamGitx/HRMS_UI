// Three small pipes used by the Pay Matrix templates.
// The language code is passed in, e.g.  {{ r.effectiveFrom | pmDate: language.langCode() }}
// so the text updates automatically when the user switches English / Hindi.

import { Pipe, PipeTransform } from '@angular/core';
import { formatIsoDate, formatIsoDateTime, formatMoney } from '../../../../../core/models/pay-matrix.utils';

/** '2026-04-01' -> '01 Apr 2026' */
@Pipe({ name: 'pmDate', standalone: true })
export class PayMatrixDatePipe implements PipeTransform {
  transform(value: string | null | undefined, langCode: number): string {
    return formatIsoDate(value, langCode);
  }
}

/** ISO date-time -> '21 Nov 2026, 3:30 pm' (Indian time) */
@Pipe({ name: 'pmDateTime', standalone: true })
export class PayMatrixDateTimePipe implements PipeTransform {
  transform(value: string | null | undefined, langCode: number): string {
    return formatIsoDateTime(value, langCode);
  }
}

/** 18500 -> '₹18,500.00' */
@Pipe({ name: 'pmMoney', standalone: true })
export class PayMatrixMoneyPipe implements PipeTransform {
  transform(value: number | null | undefined, langCode: number): string {
    return formatMoney(value, langCode);
  }
}
