import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { routes } from '../../../app.routes';
import { AuthSessionService } from '../../../core/auth/auth-session.service';
import { NavigationConfigService } from '../../../core/services/navigation-config.service';
import { DdoDashboard } from './ddo-dashboard';
import { DdoAttendanceService } from '../attendance/ddo-attendance.service';

describe('DDO dashboard routing', () => {
  let session: AuthSessionService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
      provideRouter(routes), provideHttpClient(),
      { provide: NavigationConfigService, useValue: { getMenu: () => of([]) } },
      { provide: DdoAttendanceService, useValue: { getSheet: () => of(null), history: () => of([]) } },
    ] });
    session = TestBed.inject(AuthSessionService);
    session.save({
      accessToken: 'test-token', expiresAt: new Date(Date.now() + 60000).toISOString(),
      landingRoute: '/dashboard?role=ddo',
      user: { userId: 'DDO01', userName: 'Test DDO', userRole: 'Official', roleCode: 'DDO',
        roleId: 7, officialId: 1, employeeId: null, departmentId: 1, officeId: 1,
        langCode: 1, loginSessionId: 'test-session', reportingOfficialId: null, reportingOfficialName: null },
    });
  });

  afterEach(() => session.clear());

  it('routes an official DDO from the existing admin landing URL into its own shared layout', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/dashboard?role=admin', DdoDashboard);
    expect(TestBed.inject(Router).url).toBe('/dashboard?role=ddo');
    expect(harness.routeNativeElement?.querySelector('app-officials-layout')).not.toBeNull();
    expect(harness.routeNativeElement?.textContent).toContain('Test DDO');
    expect(harness.routeNativeElement?.textContent).toContain('DDO WORKSPACE');
    expect(harness.routeNativeElement?.textContent).toContain('Prepare and lock monthly loss-of-pay');
  });

  it('redirects direct admin module links to the DDO dashboard', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/dashboard/employees', DdoDashboard);
    expect(TestBed.inject(Router).url).toBe('/dashboard?role=ddo');
  });

  it('returns to official login on logout', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/dashboard?role=ddo', DdoDashboard);
    (harness.routeNativeElement?.querySelector('.logout-link') as HTMLElement).click();
    await harness.fixture.whenStable();
    expect(session.user).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/login?role=admin');
  });
});
