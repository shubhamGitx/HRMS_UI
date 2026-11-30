import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';

export interface AttendanceRow {
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  lopDays: number | null;
}

export interface AttendanceSheet {
  sheetId: number;
  year: number;
  month: number;
  officeId: number;
  officeName: string;
  totalDays: number;
  status: 'DRAFT' | 'LOCKED';
  version: number;
  lockedBy: string | null;
  lockedAt: string | null;
  employees: AttendanceRow[];
}

export interface AttendanceHistory {
  sheetId: number;
  year: number;
  month: number;
  status: 'DRAFT' | 'LOCKED';
  employeeCount: number;
  lockedBy: string | null;
  lockedAt: string | null;
}

interface ApiResponse<T> { success: boolean; message: string; data: T; }

@Injectable({ providedIn: 'root' })
export class DdoAttendanceService {
  private readonly api = inject(ApiService);
  private readonly base = '/ddo/monthly-attendance';

  getSheet(year: number, month: number): Observable<AttendanceSheet | null> {
    return this.api.get<ApiResponse<AttendanceSheet | null>>(this.base, { params: { year, month } }).pipe(map(r => r.data));
  }
  history(): Observable<AttendanceHistory[]> {
    return this.api.get<ApiResponse<AttendanceHistory[]>>(`${this.base}/history`).pipe(map(r => r.data));
  }
  prepare(year: number, month: number): Observable<AttendanceSheet> {
    return this.api.post<ApiResponse<AttendanceSheet>>(`${this.base}/prepare`, { year, month }).pipe(map(r => r.data));
  }
  save(sheet: AttendanceSheet): Observable<AttendanceSheet> {
    return this.api.put<ApiResponse<AttendanceSheet>>(`${this.base}/${sheet.sheetId}`, {
      version: sheet.version,
      employees: sheet.employees.map(e => ({ employeeId: e.employeeId, lopDays: e.lopDays })),
    }).pipe(map(r => r.data));
  }
  lock(sheet: AttendanceSheet): Observable<AttendanceSheet> {
    return this.api.post<ApiResponse<AttendanceSheet>>(`${this.base}/${sheet.sheetId}/lock`, { version: sheet.version }).pipe(map(r => r.data));
  }
}
