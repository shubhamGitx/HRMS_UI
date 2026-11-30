import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthSessionService } from '../../../core/auth/auth-session.service';
import { AttendanceHistory, AttendanceSheet, DdoAttendanceService } from '../attendance/ddo-attendance.service';
import { OfficialsLayoutComponent } from '../../../layout/officials-layout/officials-layout';
import { OfficialSidebarItem } from '../../../layout/officials-layout/sidebar/officials-sidebar';

@Component({
  selector: 'app-ddo-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, OfficialsLayoutComponent],
  templateUrl: './ddo-dashboard.html',
  styleUrl: './ddo-dashboard.css',
})
export class DdoDashboard implements OnInit {
  private readonly attendance = inject(DdoAttendanceService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  readonly user = inject(AuthSessionService).user;
  readonly sidebarItems: readonly OfficialSidebarItem[] = [
    { key: 'dashboard', label: 'Dashboard', icon: 'bi-grid' },
    { key: 'attendance', label: 'Monthly Attendance', icon: 'bi-calendar-check' },
    { key: 'history', label: 'Attendance History', icon: 'bi-clock-history' },
  ];

  activeKey = 'dashboard';
  period = this.currentPeriod();
  selectedPeriod = this.period;
  sheet: AttendanceSheet | null = null;
  history: AttendanceHistory[] = [];
  loading = false;
  dirty = false;
  error = '';
  message = '';
  search = '';
  showLockConfirmation = false;
  private requestNumber = 0;

  ngOnInit(): void { this.loadSheet(); }

  private currentPeriod(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }
  get periodParts(): { year: number; month: number } | null {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(this.period)) return null;
    const [year, month] = this.period.split('-').map(Number);
    return year >= 1900 && year <= 9999 ? { year, month } : null;
  }
  get filteredEmployees() {
    const term = this.search.trim().toLowerCase();
    return (this.sheet?.employees ?? []).filter(e => `${e.employeeName} ${e.employeeCode}`.toLowerCase().includes(term));
  }
  get invalidCount(): number {
    return this.sheet?.employees.filter(row => !this.validLop(row.lopDays)).length ?? 0;
  }
  get lopCount(): number { return this.sheet?.employees.filter(e => (e.lopDays ?? 0) > 0).length ?? 0; }
  get totalLop(): number { return this.sheet?.employees.reduce((sum, e) => sum + (this.validLop(e.lopDays) ? e.lopDays! : 0), 0) ?? 0; }
  validLop(value: number | null): boolean {
    return value !== null && Number.isFinite(value) && value >= 0 && value <= (this.sheet?.totalDays ?? 0) && Number.isInteger(value * 2);
  }
  selectMenu(key: string): void {
    if (this.loading || this.showLockConfirmation || !this.sidebarItems.some(item => item.key === key) || key === this.activeKey) return;
    if (this.dirty && !window.confirm('Discard unsaved attendance changes?')) return;
    this.dirty = false;
    this.activeKey = key;
    this.error = '';
    this.message = '';
    if (key === 'history') this.loadHistory();
    else this.loadSheet();
  }
  changePeriod(): void {
    if (this.dirty && !window.confirm('Discard unsaved attendance changes?')) return;
    this.period = this.selectedPeriod;
    this.dirty = false;
    this.loadSheet();
  }
  openHistory(item: AttendanceHistory): void {
    this.period = `${item.year}-${String(item.month).padStart(2, '0')}`;
    this.selectedPeriod = this.period;
    this.activeKey = 'attendance';
    this.loadSheet();
  }
  loadSheet(): void {
    const period = this.periodParts;
    if (!period) { this.error = 'Select a valid month and year.'; return; }
    const request = ++this.requestNumber;
    this.loading = true; this.error = ''; this.message = ''; this.sheet = null; this.search = '';
    this.attendance.getSheet(period.year, period.month).subscribe({
      next: sheet => { if (request !== this.requestNumber) return; this.sheet = sheet; this.loading = false; this.changeDetector.markForCheck(); },
      error: (error: HttpErrorResponse) => { if (request !== this.requestNumber) return; this.fail(error); },
    });
  }
  loadHistory(): void {
    const request = ++this.requestNumber;
    this.loading = true; this.error = ''; this.history = [];
    this.attendance.history().subscribe({
      next: history => { if (request !== this.requestNumber) return; this.history = history; this.loading = false; this.changeDetector.markForCheck(); },
      error: (error: HttpErrorResponse) => { if (request !== this.requestNumber) return; this.fail(error); },
    });
  }
  prepare(): void {
    const period = this.periodParts;
    if (!period || this.loading || this.sheet) return;
    this.loading = true; this.error = ''; this.message = '';
    this.attendance.prepare(period.year, period.month).subscribe({
      next: sheet => { this.sheet = sheet; this.loading = false; this.message = 'Draft attendance sheet prepared.'; this.changeDetector.markForCheck(); },
      error: (error: HttpErrorResponse) => this.fail(error),
    });
  }
  save(): void {
    if (!this.sheet || this.sheet.status !== 'DRAFT' || !this.dirty || this.invalidCount || this.loading) return;
    this.loading = true; this.error = ''; this.message = '';
    this.attendance.save(this.sheet).subscribe({
      next: sheet => { this.sheet = sheet; this.dirty = false; this.loading = false; this.message = 'Attendance draft saved.'; this.changeDetector.markForCheck(); },
      error: (error: HttpErrorResponse) => this.fail(error),
    });
  }
  lock(): void {
    if (!this.sheet || this.sheet.status !== 'DRAFT' || this.dirty || this.invalidCount || !this.sheet.employees.length || this.loading) return;
    this.showLockConfirmation = false; this.loading = true; this.error = ''; this.message = '';
    this.attendance.lock(this.sheet).subscribe({
      next: sheet => { this.sheet = sheet; this.loading = false; this.message = 'Attendance locked.'; this.changeDetector.markForCheck(); },
      error: (error: HttpErrorResponse) => this.fail(error),
    });
  }
  private fail(error: HttpErrorResponse): void {
    this.loading = false;
    this.error = error.status === 409 ? 'This sheet has changed. Reload it before continuing.'
      : error.error?.message || 'Unable to load or update attendance. The attendance service may not be available yet.';
    this.changeDetector.markForCheck();
  }
}
