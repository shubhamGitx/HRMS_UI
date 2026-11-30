import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Router } from '@angular/router';
import { AuthSessionService } from './auth-session.service';

export const makerMatch: CanMatchFn = () => inject(AuthSessionService).isMaker;
export const ddoMatch: CanMatchFn = () => inject(AuthSessionService).isDdo;

export const authGuard: CanActivateFn = (route) => {
  const session = inject(AuthSessionService);
  const router = inject(Router);
  const user = session.user;
  if (session.isAuthenticated && user) {
    if (session.isMaker && route.paramMap.has('section')) {
      return router.createUrlTree(['/dashboard'], { queryParams: { role: 'maker' } });
    }
    if (session.isMaker && route.queryParamMap.get('role') !== 'maker') {
      return router.createUrlTree(['/dashboard'], {
        queryParams: { ...route.queryParams, role: 'maker' },
      });
    }
    if (session.isDdo && route.paramMap.has('section')) {
      return router.createUrlTree(['/dashboard'], { queryParams: { role: 'ddo' } });
    }
    if (session.isDdo && route.queryParamMap.get('role') !== 'ddo') {
      return router.createUrlTree(['/dashboard'], {
        queryParams: { ...route.queryParams, role: 'ddo' },
      });
    }
    return true;
  }
  return router.createUrlTree(['/login'], { queryParams: { role: 'employee' } });
};
