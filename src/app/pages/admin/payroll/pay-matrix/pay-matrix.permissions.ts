// Who may do what on the Pay Matrix Master screen - ONE central place.
//
// IMPORTANT
//  - This only decides which buttons the screen shows. It is NOT security.
//    The backend must check the permission again on every request.
//  - The role-code mapping below is an ASSUMPTION that must be confirmed with the project team.
//    Role codes seen in the existing code: 'SUP' (Department Super Admin) and 'DADM' (Office Admin).
//    The Architecture PDF does not say who maintains Pay Matrix.

import { AuthenticatedUser } from '../../../../core/auth/auth.models';

/**
 * TEST MODE.
 * While true, EVERY logged-in Official gets full access, so all dialogs can be tested with any admin login.
 * Set it to false before connecting the real backend or releasing the screen.
 */
export const PAY_MATRIX_TEST_MODE_GRANT_ALL_OFFICIALS = true;

/** ASSUMPTION: "HQ Admin" = role code SUP. Full access (view, create, edit, revise, correction). */
export const PAY_MATRIX_FULL_ACCESS_ROLE_CODES: readonly string[] = ['SUP'];

/** ASSUMPTION: Office Admin (DADM) may only view. */
export const PAY_MATRIX_VIEW_ONLY_ROLE_CODES: readonly string[] = ['DADM'];

export interface PayMatrixPermissions {
  canView: boolean;
  canCreate: boolean;
  canRevise: boolean;
  canCorrect: boolean;
}

const NO_ACCESS: PayMatrixPermissions = {
  canView: false,
  canCreate: false,
  canRevise: false,
  canCorrect: false,
};

const VIEW_ONLY: PayMatrixPermissions = { ...NO_ACCESS, canView: true };

const FULL_ACCESS: PayMatrixPermissions = {
  canView: true,
  canCreate: true,
  canRevise: true,
  canCorrect: true,
};

export function getPayMatrixPermissions(user: AuthenticatedUser | null): PayMatrixPermissions {
  // Employees (contractual staff) never see this screen.
  if (!user || user.userRole !== 'Official') {
    return NO_ACCESS;
  }
  if (PAY_MATRIX_TEST_MODE_GRANT_ALL_OFFICIALS) {
    return FULL_ACCESS;
  }
  if (PAY_MATRIX_FULL_ACCESS_ROLE_CODES.includes(user.roleCode)) {
    return FULL_ACCESS;
  }
  if (PAY_MATRIX_VIEW_ONLY_ROLE_CODES.includes(user.roleCode)) {
    return VIEW_ONLY;
  }
  return NO_ACCESS;
}
