import { Injectable, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, catchError, forkJoin, map, of, switchMap, throwError } from 'rxjs';
import { API_ENDPOINT } from '../apiEndpoints/api-endpoints';
import { ApiResponse } from '../auth/auth.models';
import { ApiService } from './api.service';
import {
  BulkRevisePayMatrixRequest,
  BulkRevisionCheck,
  BulkRevisionResult,
  CorrectPayMatrixRequest,
  CreatePayMatrixRequest,
  PayMatrixAllowedActions,
  PayMatrixAuditEntry,
  PayMatrixCorrectionResult,
  PayMatrixDependencyInfo,
  PayMatrixHttpError,
  PayMatrixListQuery,
  PayMatrixListResponse,
  PayMatrixRecord,
  PayMatrixRevisionResult,
  PayMatrixSummary,
  PayMatrixVersionHistory,
  RevisePayMatrixRequest,
} from '../models/pay-matrix.model';
import { derivePayMatrixStatus } from '../models/pay-matrix.utils';


/** One row exactly as the backend sends it (from the Swagger response). */
interface BackendPayMatrixRow {
  payMatrixId: number;
  levelCode: string;
  cellNo: number;
  sanctionedAmount: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  isActive?: number;
  typicalCadre?: string | null;
}

/** GET /pay-matrix/summary -> data (from Swagger). */
interface BackendSummary {
  totalPayLevels: number;
  activeMatrixCells: number;
}

const NOT_SUPPORTED = 'This operation is not available yet because the backend does not provide it.';

@Injectable({ providedIn: 'root' })
export class PayMatrixService {
  private readonly api = inject(ApiService);

  getLevels(): Observable<{ levelCode: string; nextCellNo: number }[]> {
    return this.api.get<ApiResponse<{ levelCode: string; nextCellNo: number }[]>>(API_ENDPOINT.PAYROLL.PAY_MATRIX_LEVELS)
      .pipe(map(response => this.unwrap(response)));
  }

  readonly capabilities = {
    bulkRevise: false,
    correction: false,
    auditTrail: false,
    dependencies: false,
  };

  // ================================================================ reads

  private _getList(query: PayMatrixListQuery): Observable<ApiResponse<PayMatrixListResponse>> {
    // Filters go to the BACKEND (GET /pay-matrix/search). Without filters the full list is read.
    // The backend does not page, so paging is done here on what the backend returned.
    const search = (query.search ?? '').trim();
    const hasCell = query.cellNo !== null && query.cellNo !== undefined;
    const useSearch = !!search || hasCell || !!query.status;

    const rows$ = useSearch
      ? this.searchBackend(search, hasCell ? (query.cellNo as number) : null, query.status ?? null)
      : this.loadAll();

    return forkJoin({ rows: rows$, summary: this.loadSummary() }).pipe(
      map(({ rows, summary }) => {
        let records = rows;
        // Status Upcoming / Expired cannot be asked from the backend search, so they are applied to its result.
        if (query.status) {
          records = records.filter((r) => r.status === query.status);
        }
        records = [...records].sort(
          (a, b) =>
            a.levelCode.localeCompare(b.levelCode) ||
            a.cellNo - b.cellNo ||
            b.effectiveFrom.localeCompare(a.effectiveFrom)
        );
        const start = (query.pageNumber - 1) * query.pageSize;
        return this.ok<PayMatrixListResponse>('Loaded.', {
          totalCount: records.length,
          pageNumber: query.pageNumber,
          pageSize: query.pageSize,
          items: records.slice(start, start + query.pageSize),
          summary,
        });
      })
    );
  }

  private _getById(payMatrixId: number): Observable<ApiResponse<PayMatrixRecord>> {
    // Real call: GET /api/pay-matrix/{id}. A second read of the list is only used to know whether a later version exists.
    return forkJoin({
      one: this.api.get<ApiResponse<BackendPayMatrixRow>>(`${API_ENDPOINT.PAYROLL.PAY_MATRIX}/${payMatrixId}`),
      all: this.loadRows(),
    }).pipe(
      map(({ one, all }) => {
        if (!one.success || !one.data) {
          throw this.error(404, 'NOT_FOUND', one.message || 'The pay matrix record was not found.');
        }
        return this.ok('Loaded.', this.toRecord(one.data, all));
      }),
      catchError((e) => this.rethrow(e))
    );
  }

  private _getDependencies(payMatrixId: number): Observable<ApiResponse<PayMatrixDependencyInfo>> {
    return this._getById(payMatrixId).pipe(
      map((r) => {
        const d = r.data as PayMatrixRecord;
        return this.ok<PayMatrixDependencyInfo>('Loaded.', {
          payMatrixId: d.payMatrixId,
          levelCode: d.levelCode,
          cellNo: d.cellNo,
          dependencies: d.dependencies,
          allowedActions: d.allowedActions,
        });
      })
    );
  }

  private _getVersionHistory(levelCode: string, cellNo: number): Observable<ApiResponse<PayMatrixVersionHistory>> {
    return this.loadAll().pipe(
      map((all) => {
        const versions = all
          .filter((r) => r.levelCode === levelCode && r.cellNo === cellNo)
          .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
        if (versions.length === 0) {
          throw this.error(404, 'NOT_FOUND', 'No records were found for this Level and Cell.');
        }
        return this.ok('Loaded.', { levelCode, cellNo, versions });
      })
    );
  }

  private _getAuditHistory(_levelCode: string, _cellNo: number): Observable<ApiResponse<PayMatrixAuditEntry[]>> {
    // No audit endpoint yet. The history dialog shows its "no audit entries" text.
    return of(this.ok('Audit trail is not available from the backend yet.', []));
  }

  // ================================================================ writes

  private _create(request: CreatePayMatrixRequest): Observable<ApiResponse<PayMatrixRecord>> {
    // The POST response shape is not relied on (it may hold only an id or a message). A successful HTTP call is
    // a success: the saved row is found again by reading the list, with a fallback built from what was sent.
    return this.api
      .post<ApiResponse<unknown>>(API_ENDPOINT.PAYROLL.PAY_MATRIX, this.toBackendBody(request))
      .pipe(
        switchMap((res) => {
          if (res && res.success === false) {
            return throwError(() => this.error(400, 'VALIDATION', res.message || 'Something went wrong. Please try again.'));
          }
          return this.loadAll().pipe(
            map((all) => {
              const from = request.effectiveFrom;
              const found =
                all.find((r) => r.levelCode === request.levelCode && r.cellNo === request.cellNo && r.effectiveFrom === from) ??
                this.toRecord(
                  {
                    payMatrixId: 0,
                    levelCode: request.levelCode,
                    cellNo: request.cellNo,
                    sanctionedAmount: request.sanctionedAmount,
                    effectiveFrom: from,
                    effectiveTo: request.effectiveTo || null,
                  },
                  []
                );
              return this.ok('Created.', found);
            }),
            // The record is already saved; if only the re-read fails, still report success (the page reloads the list itself).
            catchError(() =>
              of(
                this.ok(
                  'Created.',
                  this.toRecord(
                    {
                      payMatrixId: 0,
                      levelCode: request.levelCode,
                      cellNo: request.cellNo,
                      sanctionedAmount: request.sanctionedAmount,
                      effectiveFrom: request.effectiveFrom,
                      effectiveTo: request.effectiveTo || null,
                    },
                    []
                  )
                )
              )
            )
          );
        }),
        catchError((e) => this.rethrow(e))
      );
  }

  private _revise(payMatrixId: number, request: RevisePayMatrixRequest): Observable<ApiResponse<PayMatrixRevisionResult>> {
    return this._getById(payMatrixId).pipe(
      map((r) => r.data as PayMatrixRecord),
      switchMap((before) =>
        this.api.post<ApiResponse<unknown>>(
          `${API_ENDPOINT.PAYROLL.PAY_MATRIX}/${payMatrixId}/revise`,
          this.toReviseBody(request)
        ).pipe(
          // ASSUMPTION: the revise response shape is unknown, so the result is rebuilt by reading the chain again.
          switchMap(() => this.loadAll()),
          map((all) => {
            const chain = all.filter((r) => r.levelCode === before.levelCode && r.cellNo === before.cellNo);
            const closed = chain.find((r) => r.payMatrixId === payMatrixId) ?? before;
            const created =
              [...chain].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0] ?? closed;
            return this.ok<PayMatrixRevisionResult>('Revised.', {
              closedRecord: closed,
              newRecord: created,
              warnings: [],
            });
          })
        )
      ),
      catchError((e) => this.rethrow(e))
    );
  }

  private _validateBulkRevision(_request: BulkRevisePayMatrixRequest): Observable<ApiResponse<BulkRevisionCheck>> {
    return throwError(() => this.error(501, 'FORBIDDEN', NOT_SUPPORTED));
  }

  private _bulkRevise(_request: BulkRevisePayMatrixRequest): Observable<ApiResponse<BulkRevisionResult>> {
    // Deliberately NOT emulated with many single revise calls: that would not be atomic.
    return throwError(() => this.error(501, 'FORBIDDEN', NOT_SUPPORTED));
  }

  private _correct(_id: number, _request: CorrectPayMatrixRequest): Observable<ApiResponse<PayMatrixCorrectionResult>> {
    return throwError(() => this.error(501, 'FORBIDDEN', NOT_SUPPORTED));
  }

  // ================================================================ mapping (change HERE when the backend contract is confirmed)

  /** ASSUMPTION: create / update accept exactly the fields shown in Swagger. Dates are sent as yyyy-MM-dd. */
  private toBackendBody(r: CreatePayMatrixRequest) {
    return {
      levelCode: r.levelCode,
      cellNo: r.cellNo,
      sanctionedAmount: r.sanctionedAmount,
      effectiveFrom: r.effectiveFrom,
      effectiveTo: r.effectiveTo || null,
    };
  }

  /** CONFIRMED by Swagger: POST /pay-matrix/{id}/revise takes { newAmount, newEffectiveFrom }. */
  private toReviseBody(r: RevisePayMatrixRequest) {
    return {
      newAmount: r.revisedAmount,
      newEffectiveFrom: r.newEffectiveFrom,
    };
  }

  /** Raw rows of GET /pay-matrix. */
  private loadRows(): Observable<BackendPayMatrixRow[]> {
    return this.api.get<ApiResponse<BackendPayMatrixRow[]>>(API_ENDPOINT.PAYROLL.PAY_MATRIX).pipe(
      map((res) => this.rowsOf(res)),
      catchError((e) => this.rethrow(e))
    );
  }

  private loadAll(): Observable<PayMatrixRecord[]> {
    return this.loadRows().pipe(map((rows) => rows.map((row) => this.toRecord(row, rows))));
  }

  /**
   * GET /api/pay-matrix/search?levelCode=&cellNo=&effectiveDate=   (parameters from Swagger).
   * ASSUMPTION: the response has the same shape as the list (array in `data`); an { items: [] } shape is also accepted.
   * ASSUMPTION: levelCode is matched by the backend (exact or partial - check). Status CURRENT is sent as effectiveDate = today.
   */
  private searchBackend(levelCode: string, cellNo: number | null, status: string | null): Observable<PayMatrixRecord[]> {
    const params: string[] = [];
    if (levelCode) {
      params.push(`levelCode=${encodeURIComponent(levelCode.toUpperCase())}`);
    }
    if (cellNo !== null) {
      params.push(`cellNo=${encodeURIComponent(String(cellNo))}`);
    }
    if (status === 'CURRENT') {
      params.push(`effectiveDate=${encodeURIComponent(new Date().toISOString().substring(0, 10))}`);
    }
    const url = `${API_ENDPOINT.PAYROLL.PAY_MATRIX}/search${params.length ? '?' + params.join('&') : ''}`;
    return this.api.get<ApiResponse<unknown>>(url).pipe(
      map((res) => {
        const rows = this.rowsOf(res);
        return rows.map((row) => this.toRecord(row, rows));
      }),
      catchError((e) => this.rethrow(e))
    );
  }

  /** GET /api/pay-matrix/summary -> { totalPayLevels, activeMatrixCells }. Other card numbers come from the list. */
  private loadSummary(): Observable<PayMatrixSummary> {
    return forkJoin({
      summary: this.api.get<ApiResponse<BackendSummary>>(`${API_ENDPOINT.PAYROLL.PAY_MATRIX}/summary`),
      all: this.loadAll(),
    }).pipe(
      map(({ summary, all }) => ({
        ...this.summarise(all),
        totalLevels: summary.data?.totalPayLevels ?? new Set(all.map((r) => r.levelCode)).size,
        activeCells: summary.data?.activeMatrixCells,
      })),
      catchError((e) => this.rethrow(e))
    );
  }

  /** Accepts data as an array, or as { items: [...] } / { data: [...] }. A failed call becomes an error. */
  private rowsOf(res: ApiResponse<unknown>): BackendPayMatrixRow[] {
    if (!res.success) {
      throw this.error(400, 'VALIDATION', res.message || 'Something went wrong. Please try again.');
    }
    const d = res.data as unknown;
    if (Array.isArray(d)) {
      return d as BackendPayMatrixRow[];
    }
    const inner = (d as { items?: unknown; data?: unknown } | null) ?? null;
    if (inner && Array.isArray(inner.items)) {
      return inner.items as BackendPayMatrixRow[];
    }
    if (inner && Array.isArray(inner.data)) {
      return inner.data as BackendPayMatrixRow[];
    }
    return [];
  }

  private toRecord(row: BackendPayMatrixRow, all: BackendPayMatrixRow[]): PayMatrixRecord {
    const from = this.dateOnly(row.effectiveFrom);
    const to = row.effectiveTo ? this.dateOnly(row.effectiveTo) : null;
    const isLatest = !all.some(
      (o) =>
        o.payMatrixId !== row.payMatrixId &&
        o.levelCode === row.levelCode &&
        o.cellNo === row.cellNo &&
        this.dateOnly(o.effectiveFrom) > from
    );
    // ASSUMPTION: without dependency data from the backend, nothing is blocked on the screen. The BACKEND must
    // reject unsafe edits, and the screen shows its message. Counts are 0 only because they are unknown.
    const allowed: PayMatrixAllowedActions = {
      edit: { allowed: true, reasons: [] },
      revise: { allowed: isLatest, reasons: isLatest ? [] : ['A later version already exists for this Level and Cell, so only the latest version can be revised.'] },
      correct: { allowed: false, reasons: [NOT_SUPPORTED] },
      correctDates: { allowed: false, reasons: [NOT_SUPPORTED] },
    };
    return {
      payMatrixId: row.payMatrixId,
      levelCode: row.levelCode,
      cellNo: row.cellNo,
      sanctionedAmount: row.sanctionedAmount,
      effectiveFrom: from,
      effectiveTo: to,
      status: derivePayMatrixStatus(from, to),
      isLatestVersion: isLatest,
      dependencies: { employeeCount: 0, salaryConfigCount: 0, payrollReferenceCount: 0, approvedPayrollCount: 0 },
      allowedActions: allowed,
      orderReference: null,
      remarks: row.typicalCadre ?? null,
    };
  }

  private summarise(all: PayMatrixRecord[]): PayMatrixSummary {
    return {
      totalLevels: new Set(all.map((r) => r.levelCode)).size,
      totalRecords: all.length,
      currentRecords: all.filter((r) => r.status === 'CURRENT').length,
      upcomingRecords: all.filter((r) => r.status === 'UPCOMING').length,
      expiredRecords: all.filter((r) => r.status === 'EXPIRED').length,
    };
  }

  /** '2026-05-01T00:00:00' -> '2026-05-01' */
  private dateOnly(value: string): string {
    const v = value ?? '';
    return v.length > 10 ? v.substring(0, 10) : v;
  }

  private ok<T>(message: string, data: T): ApiResponse<T> {
    return { success: true, message, data };
  }

  private error(status: number, code: PayMatrixHttpError['error']['code'], message: string): PayMatrixHttpError {
    return { status, error: { success: false, message, code } };
  }

  /** Keeps HttpErrorResponse as it is (screens read err.error.message); passes our own errors through. */
  private rethrow(e: unknown): Observable<never> {
    return throwError(() => (e instanceof HttpErrorResponse ? e : e));
  }
  getList(query: PayMatrixListQuery): Observable<PayMatrixListResponse> {
    return this._getList(query).pipe(map((r) => this.unwrap(r)));
  }

  getById(payMatrixId: number): Observable<PayMatrixRecord> {
    return this._getById(payMatrixId).pipe(map((r) => this.unwrap(r)));
  }

  getDependencies(payMatrixId: number): Observable<PayMatrixDependencyInfo> {
    return this._getDependencies(payMatrixId).pipe(map((r) => this.unwrap(r)));
  }

  create(request: CreatePayMatrixRequest): Observable<PayMatrixRecord> {
    return this._create(request).pipe(map((r) => this.unwrap(r)));
  }

  revise(payMatrixId: number, request: RevisePayMatrixRequest): Observable<PayMatrixRevisionResult> {
    return this._revise(payMatrixId, request).pipe(map((r) => this.unwrap(r)));
  }

  validateBulkRevision(request: BulkRevisePayMatrixRequest): Observable<BulkRevisionCheck> {
    return this._validateBulkRevision(request).pipe(map((r) => this.unwrap(r)));
  }

  bulkRevise(request: BulkRevisePayMatrixRequest): Observable<BulkRevisionResult> {
    return this._bulkRevise(request).pipe(map((r) => this.unwrap(r)));
  }

  correct(payMatrixId: number, request: CorrectPayMatrixRequest): Observable<PayMatrixCorrectionResult> {
    return this._correct(payMatrixId, request).pipe(map((r) => this.unwrap(r)));
  }

  getVersionHistory(levelCode: string, cellNo: number): Observable<PayMatrixVersionHistory> {
    return this._getVersionHistory(levelCode, cellNo).pipe(map((r) => this.unwrap(r)));
  }

  getAuditHistory(levelCode: string, cellNo: number): Observable<PayMatrixAuditEntry[]> {
    return this._getAuditHistory(levelCode, cellNo).pipe(map((r) => this.unwrap(r)));
  }

  /** success === false (even with HTTP 200) is treated as an error, like the rest of the project. */
  private unwrap<T>(response: ApiResponse<T>): T {
    if (!response.success) {
      const error: PayMatrixHttpError = {
        status: 400,
        error: { success: false, message: response.message, code: 'VALIDATION' },
      };
      throw error;
    }
    return response.data as T;
  }
}
