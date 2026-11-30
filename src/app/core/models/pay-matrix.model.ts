// Models for the Pay Matrix Master module.
//
// CONFIRMED by the Architecture PDF (table m_pay_matrix, section 3.4):
//   pay_matrix_id, level_code, cell_no, sanctioned_amount, effective_from, effective_to
//
// PROPOSED (NOT in the PDF - must be confirmed with the backend developer):
//   status, dependencies, allowedActions, audit entries, orderReference, remarks,
//   summary cards, warnings, bulk revision, API error shape.
//
// Dates are plain 'YYYY-MM-DD' strings (no time, no timezone), exactly like a DATE column.

/** Status shown in the list. Prefer the value sent by the backend; see pay-matrix.utils.ts for the fallback. */
export type PayMatrixStatus = 'CURRENT' | 'UPCOMING' | 'EXPIRED';

/** What else in the system points to this record. PROPOSED - not in the PDF schema. */
export interface PayMatrixDependencies {
  /** Employees whose m_employees.pay_matrix_id points to this record. */
  employeeCount: number;
  /** Employee salary configurations created from this record. */
  salaryConfigCount: number;
  /** Payroll slips / batches (any status) that used this record. */
  payrollReferenceCount: number;
  /** Payroll that is already approved and must never change. */
  approvedPayrollCount: number;
}

/** The backend's answer to "may I do this?" and, if not, why. Reasons are fixed, translatable sentences. */
export interface PayMatrixEligibility {
  allowed: boolean;
  reasons: string[];
}

/**
 * What the backend allows for this record. PROPOSED.
 * The screen must use these flags - it must NOT guess "safe to edit" from the employee count.
 */
export interface PayMatrixAllowedActions {
  edit: PayMatrixEligibility;
  revise: PayMatrixEligibility;
  correct: PayMatrixEligibility;
  /** Correction of the effective dates only (can be blocked while the amount stays correctable). */
  correctDates: PayMatrixEligibility;
}

/** One row of m_pay_matrix plus derived / proposed information. */
export interface PayMatrixRecord {
  payMatrixId: number;
  levelCode: string;
  cellNo: number;
  sanctionedAmount: number;
  effectiveFrom: string;
  /** null = open ended (currently active rate, PDF section 3.4). */
  effectiveTo: string | null;
  status: PayMatrixStatus;
  /** True when no later version exists for this Level + Cell. */
  isLatestVersion: boolean;
  dependencies: PayMatrixDependencies;
  allowedActions: PayMatrixAllowedActions;
  /** PROPOSED: government order reference. */
  orderReference?: string | null;
  remarks?: string | null;
}

// ---------------------------------------------------------------- audit

/** Kinds of audited changes. PROPOSED. */
export type PayMatrixAuditAction = 'CREATE' | 'EDIT' | 'REVISE' | 'BULK_REVISE' | 'CORRECTION';

/** The values that can change on a record; used for old / new snapshots in the audit trail. */
export interface PayMatrixSnapshot {
  levelCode: string;
  cellNo: number;
  sanctionedAmount: number;
  effectiveFrom: string;
  effectiveTo: string | null;
}

/** One audit line. PROPOSED. */
export interface PayMatrixAuditEntry {
  auditId: number;
  payMatrixId: number;
  action: PayMatrixAuditAction;
  oldValue: PayMatrixSnapshot | null;
  newValue: PayMatrixSnapshot;
  /** Mandatory for CORRECTION. */
  reason?: string | null;
  orderReference?: string | null;
  /** For REVISE: the other record of the pair (old <-> new version). */
  relatedPayMatrixId?: number | null;
  performedBy: string;
  /** ISO date-time. */
  performedAt: string;
}

// ---------------------------------------------------------------- list

export interface PayMatrixListQuery {
  /** Search by level code (contains, case-insensitive). */
  search?: string | null;
  cellNo?: number | null;
  status?: PayMatrixStatus | null;
  pageNumber: number;
  pageSize: number;
}

/** Numbers for the summary cards. Always taken from data, never hard-coded. PROPOSED. */
export interface PayMatrixSummary {
  totalLevels: number;
  totalRecords: number;
  currentRecords: number;
  upcomingRecords: number;
  expiredRecords: number;
  /** From GET /pay-matrix/summary (activeMatrixCells). Optional: only the real backend sends it. */
  activeCells?: number;
}

export interface PayMatrixListResponse {
  totalCount: number;
  pageNumber: number;
  pageSize: number;
  items: PayMatrixRecord[];
  /** Summary of ALL records (ignores the filters). */
  summary: PayMatrixSummary;
}

// ---------------------------------------------------------------- requests

/** POST - create a version for a Level + Cell. Its period must not overlap an existing version. */
export interface CreatePayMatrixRequest {
  levelCode: string;
  cellNo: number;
  sanctionedAmount: number;
  effectiveFrom: string;
  effectiveTo?: string | null;
  orderReference?: string | null;
  remarks?: string | null;
}

/** PUT - edit a record that the backend says is safe to edit. The id can never change. */
export type EditPayMatrixRequest = CreatePayMatrixRequest;

/** POST - official revision: ONE call; the backend closes the old version and inserts the new one. */
export interface RevisePayMatrixRequest {
  revisedAmount: number;
  newEffectiveFrom: string;
  orderReference?: string | null;
  remarks?: string | null;
}

export interface BulkReviseItem {
  payMatrixId: number;
  revisedAmount: number;
}

/** POST - revise several records at once (one common date, one amount per record). All or nothing. */
export interface BulkRevisePayMatrixRequest {
  effectiveFrom: string;
  orderReference?: string | null;
  remarks?: string | null;
  items: BulkReviseItem[];
}

/** POST - data correction (not an official revision). Reason is mandatory. */
export interface CorrectPayMatrixRequest {
  /** Send only the fields that are being corrected. */
  correctedAmount?: number | null;
  correctedEffectiveFrom?: string | null;
  correctedEffectiveTo?: string | null;
  reason: string;
  orderReference?: string | null;
}

// ---------------------------------------------------------------- results

/**
 * Warnings are sent as a CODE plus a number (not as an English sentence), so the screen can show
 * them in English or Hindi. PROPOSED - to be agreed with the backend developer.
 *  - EMPLOYEES_NOT_UPDATED: `count` employees are mapped to the record; their salary configuration was NOT changed.
 *  - PAYROLL_NOT_CHANGED:   `count` existing payroll slips keep their original amounts.
 */
export type PayMatrixWarningCode = 'EMPLOYEES_NOT_UPDATED' | 'PAYROLL_NOT_CHANGED';

export interface PayMatrixWarning {
  code: PayMatrixWarningCode;
  count: number;
}

export interface PayMatrixRevisionResult {
  /** The previous version after the operation (closed with an effectiveTo when it was open ended). */
  closedRecord: PayMatrixRecord;
  /** The newly inserted version (new id). */
  newRecord: PayMatrixRecord;
  warnings: PayMatrixWarning[];
}

/** Check of ONE selected row before a bulk revision is saved. */
export interface BulkRevisionItemCheck {
  payMatrixId: number;
  levelCode: string | null;
  cellNo: number | null;
  currentAmount: number | null;
  currentEffectiveFrom: string | null;
  revisedAmount: number | null;
  eligible: boolean;
  /** Fixed, translatable sentences explaining why the row cannot be revised. */
  errors: string[];
}

/** Result of the dry run (nothing is saved by it). */
export interface BulkRevisionCheck {
  canSubmit: boolean;
  /** Errors about the common fields, e.g. { effectiveFrom: '...' }. */
  fieldErrors: Record<string, string>;
  items: BulkRevisionItemCheck[];
}

export interface BulkRevisionResult {
  revisions: PayMatrixRevisionResult[];
  warnings: PayMatrixWarning[];
}

/**
 * Only 'APPLIED' exists for now. The PDF does not describe an approval workflow for corrections,
 * so no PENDING / APPROVED / REJECTED states are invented here.
 */
export type PayMatrixCorrectionStatus = 'APPLIED';

export interface PayMatrixCorrectionResult {
  status: PayMatrixCorrectionStatus;
  record: PayMatrixRecord;
  audit: PayMatrixAuditEntry;
  warnings: PayMatrixWarning[];
}

// ---------------------------------------------------------------- history and dependencies

export interface PayMatrixVersionHistory {
  levelCode: string;
  cellNo: number;
  /** Oldest first. */
  versions: PayMatrixRecord[];
}

export interface PayMatrixDependencyInfo {
  payMatrixId: number;
  levelCode: string;
  cellNo: number;
  dependencies: PayMatrixDependencies;
  allowedActions: PayMatrixAllowedActions;
}

// ---------------------------------------------------------------- errors

export type PayMatrixErrorCode =
  | 'VALIDATION'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RECORD_IN_USE'
  | 'BULK_INVALID'
  | 'FORBIDDEN';

/**
 * Body of an error response. PROPOSED.
 * `message`, `reasons` and `fieldErrors` texts should be fixed sentences (no numbers or ids inside),
 * so the screen can translate them. Unknown texts are simply shown as received.
 */
export interface PayMatrixApiError {
  success: false;
  message: string;
  code: PayMatrixErrorCode;
  /** Why an operation is blocked (for example the dependencies that stop an edit). */
  reasons?: string[];
  /** Field name -> message, for showing errors beside form fields. */
  fieldErrors?: Record<string, string>;
  /** Bulk revision: payMatrixId (as text) -> reasons. */
  itemErrors?: Record<string, string[]>;
}

/**
 * Same shape as Angular's HttpErrorResponse (status + error body), so screens can use the project's
 * usual `err.error?.message`.
 */
export interface PayMatrixHttpError {
  status: number;
  error: PayMatrixApiError;
}

/** Limits taken from the schema. */
export const PAY_MATRIX_LIMITS = {
  /** level_code is VARCHAR(20). */
  levelCodeMaxLength: 20,
  /** sanctioned_amount is NUMERIC(12,2). */
  amountMax: 9999999999.99,
  /** ASSUMPTION: minimum length of a correction reason. */
  reasonMinLength: 10,
} as const;
