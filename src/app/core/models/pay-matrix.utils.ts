// Small pure helper functions for Pay Matrix dates and status.
// All dates are 'YYYY-MM-DD' strings. Business timezone: India (Asia/Kolkata).

import { AbstractControl } from '@angular/forms';
import {
  PayMatrixAuditAction,
  PayMatrixStatus,
  PayMatrixWarningCode,
} from './pay-matrix.model';

/** Today's date in India as 'YYYY-MM-DD'. */
export function todayIso(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

/** True when the text is a real calendar date written as 'YYYY-MM-DD'. */
export function isValidIsoDate(value: string | null | undefined): boolean {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Adds (or subtracts) days from an ISO date. addDaysIso('2027-04-01', -1) = '2027-03-31'. */
export function addDaysIso(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * Fallback status calculation, used only when the backend does not send a status.
 * Rule (agreed date rule, to be confirmed): effectiveFrom and effectiveTo are both INCLUSIVE.
 *  - starts after today            -> UPCOMING
 *  - ended before today            -> EXPIRED
 *  - otherwise                     -> CURRENT
 */
export function derivePayMatrixStatus(
  effectiveFrom: string,
  effectiveTo: string | null,
  today: string = todayIso()
): PayMatrixStatus {
  if (effectiveFrom > today) {
    return 'UPCOMING';
  }
  if (effectiveTo !== null && effectiveTo < today) {
    return 'EXPIRED';
  }
  return 'CURRENT';
}

/** True when two date ranges share at least one day. A null end means "no end". */
export function dateRangesOverlap(
  fromA: string,
  toA: string | null,
  fromB: string,
  toB: string | null
): boolean {
  const aStartsBeforeBEnds = toB === null || fromA <= toB;
  const bStartsBeforeAEnds = toA === null || fromB <= toA;
  return aStartsBeforeBEnds && bStartsBeforeAEnds;
}

// ---------------------------------------------------------------------------------------------
// Text keys. These return ENGLISH TEXT that is also the key in the Hindi dictionary
// (core/i18n/common-resources.ts), so templates can show them with the `translate` pipe.
// ---------------------------------------------------------------------------------------------

export function statusLabelKey(status: PayMatrixStatus): string {
  switch (status) {
    case 'CURRENT':
      return 'Current';
    case 'UPCOMING':
      return 'Upcoming';
    default:
      return 'Expired';
  }
}

export function auditActionKey(action: PayMatrixAuditAction): string {
  switch (action) {
    case 'CREATE':
      return 'Created';
    case 'EDIT':
      return 'Edited';
    case 'REVISE':
      return 'Revised';
    case 'BULK_REVISE':
      return 'Bulk revised';
    default:
      return 'Corrected';
  }
}

/** Sentence that goes AFTER the count, e.g. "3 " + "employee(s) are mapped ...". */
export function warningTextKey(code: PayMatrixWarningCode): string {
  return code === 'EMPLOYEES_NOT_UPDATED'
    ? 'employee(s) are mapped to this record. Their salary configuration was not changed automatically. Update it through the approved salary revision process.'
    : 'existing payroll slip(s) keep their original amounts. Payroll that is already generated or approved is not changed.';
}

// ---------------------------------------------------------------------------------------------
// Formatting (language-aware). langCode: 1 = English, 2 = Hindi (same as LanguageService).
// ---------------------------------------------------------------------------------------------

function locale(langCode: number): string {
  return langCode === 2 ? 'hi-IN' : 'en-IN';
}

/** '2026-04-01' -> '01 Apr 2026' (or the Hindi equivalent). */
export function formatIsoDate(value: string | null | undefined, langCode: number): string {
  if (!value || !isValidIsoDate(value)) {
    return value ?? '';
  }
  return new Intl.DateTimeFormat(locale(langCode), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00Z`));
}

/** ISO date-time from the server -> date and time in Indian time. */
export function formatIsoDateTime(value: string | null | undefined, langCode: number): string {
  if (!value) {
    return '';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat(locale(langCode), {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(date);
}

/** 18500 -> '₹18,500.00'. */
export function formatMoney(value: number | null | undefined, langCode: number): string {
  if (value === null || value === undefined) {
    return '';
  }
  return new Intl.NumberFormat(locale(langCode), {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

// ---------------------------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------------------------

export interface DescribedError {
  status: number | null;
  message: string | null;
  reasons: string[];
  fieldErrors: Record<string, string>;
  /** payMatrixId (as text) -> reasons; used by the bulk revision. */
  itemErrors: Record<string, string[]>;
}

/** Reads { status, error: { message, fieldErrors } } - the shape of an HttpErrorResponse. */
export function describeError(err: unknown): DescribedError {
  const e = err as {
    status?: unknown;
    error?: { message?: unknown; reasons?: unknown; fieldErrors?: unknown; itemErrors?: unknown };
  } | null;
  const body = e?.error;
  const fieldErrors: Record<string, string> = {};
  if (body && typeof body.fieldErrors === 'object' && body.fieldErrors !== null) {
    for (const [field, text] of Object.entries(body.fieldErrors as Record<string, unknown>)) {
      if (typeof text === 'string') {
        fieldErrors[field] = text;
      }
    }
  }
  const itemErrors: Record<string, string[]> = {};
  if (body && typeof body.itemErrors === 'object' && body.itemErrors !== null) {
    for (const [id, list] of Object.entries(body.itemErrors as Record<string, unknown>)) {
      if (Array.isArray(list)) {
        itemErrors[id] = list.filter((x): x is string => typeof x === 'string');
      }
    }
  }
  const reasons =
    body && Array.isArray(body.reasons) ? body.reasons.filter((x): x is string => typeof x === 'string') : [];
  return {
    status: typeof e?.status === 'number' ? e.status : null,
    message: typeof body?.message === 'string' && body.message ? body.message : null,
    reasons,
    fieldErrors,
    itemErrors,
  };
}

/** The English text (translation key) to show for a failed call. */
export function errorTextKey(error: DescribedError): string {
  if (error.status === 401) {
    return 'Your session has expired. Please log in again.';
  }
  if (error.status === 403) {
    return 'You are not authorized to perform this action.';
  }
  if (error.status === 0) {
    return 'Cannot reach the server. Please check your connection.';
  }
  return error.message ?? 'Something went wrong. Please try again.';
}

/** First failing validator of a form control -> its English message key. */
export function firstErrorKey(control: AbstractControl | null, messages: Record<string, string>): string | null {
  if (!control || !control.errors) {
    return null;
  }
  for (const errorName of Object.keys(control.errors)) {
    const text = messages[errorName];
    if (text) {
      return text;
    }
  }
  return null;
}
