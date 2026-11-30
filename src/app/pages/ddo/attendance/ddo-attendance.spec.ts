import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { NavigationConfigService } from '../../../core/services/navigation-config.service';
import { DdoDashboard } from '../dashboard/ddo-dashboard';
import { AttendanceSheet, DdoAttendanceService } from './ddo-attendance.service';

describe('DDO monthly attendance', () => {
  it('validates half-day LOP, saves the full draft, and locks only saved data', async () => {
    const sheet: AttendanceSheet = { sheetId: 1, year: 2026, month: 11, officeId: 1, officeName: 'Office',
      totalDays: 30, status: 'DRAFT', version: 1, lockedAt: null, lockedBy: null,
      employees: [{ employeeId: 1, employeeCode: 'E1', employeeName: 'Employee', lopDays: 0 }] };
    const service = {
      getSheet: vi.fn(() => of(structuredClone(sheet))), history: vi.fn(() => of([])),
      save: vi.fn((s: AttendanceSheet) => of({ ...structuredClone(s), version: 2 })),
      lock: vi.fn((s: AttendanceSheet) => of({ ...structuredClone(s), status: 'LOCKED' as const, version: 3, lockedBy: 'DDO01', lockedAt: '2026-11-30T10:00:00Z' })),
    };
    TestBed.configureTestingModule({ imports: [DdoDashboard], providers: [provideRouter([]), provideHttpClient(),
      { provide: NavigationConfigService, useValue: { getMenu: () => of([]) } },
      { provide: DdoAttendanceService, useValue: service },
    ] });
    const fixture = TestBed.createComponent(DdoDashboard);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const row = component.sheet!.employees[0];
    expect(component.validLop(1.5)).toBe(true);
    expect(component.validLop(1.25)).toBe(false);
    expect(component.validLop(31)).toBe(false);
    row.lopDays = 1.5;
    component.dirty = true;
    component.lock();
    expect(service.lock).not.toHaveBeenCalled();
    component.save();
    expect(service.save).toHaveBeenCalledOnce();
    expect(component.sheet?.version).toBe(2);
    component.lock();
    expect(service.lock).toHaveBeenCalledOnce();
    expect(component.sheet?.status).toBe('LOCKED');
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    await fixture.whenStable();
    expect((fixture.nativeElement.querySelector('.lop-input') as HTMLInputElement).readOnly).toBe(true);
  });
});
