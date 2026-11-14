import { apiError } from '../shared/api-boundary';

/**
 * Per-tenant staff roles and the maker-checker machinery shared by the
 * settings and user-change approvals (spec section 12: the approver must
 * be a different user holding a checker role). The transition functions
 * are pure and throw BEFORE any write; the applied approval table backs
 * them with a CHECK refusing checker_id = maker_id.
 */

export const STAFF_ROLES = [
  'SUPER_ADMIN',
  'TM_MAKER',
  'TM_CHECKER',
  'FINANCE',
  'SUPPORT',
  'SALES_REP',
  'DISTRIBUTOR_ADMIN',
  'AUDITOR',
] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];

export function isStaffRole(role: string): role is StaffRole {
  return (STAFF_ROLES as readonly string[]).includes(role);
}

/** Roles allowed to decide an approval (the checker side of maker-checker). */
export const CHECKER_ROLES: readonly StaffRole[] = ['SUPER_ADMIN', 'TM_CHECKER'];

/** Thrown when the maker tries to approve their own change; refused before any write. */
export class SelfApprovalForbiddenError extends Error {
  constructor() {
    super('the maker of a change cannot approve it');
    this.name = 'SelfApprovalForbiddenError';
    return Object.assign(this, apiError(403, 'SELF_APPROVAL_FORBIDDEN'));
  }
}

/** Thrown when a rejection carries no reason; maps to REASON_REQUIRED. */
export class ReasonRequiredError extends Error {
  constructor() {
    super('a rejection requires a reason');
    this.name = 'ReasonRequiredError';
    return Object.assign(this, apiError(422, 'REASON_REQUIRED'));
  }
}

/** Thrown when the approval is not in the state the action needs. */
export class InvalidTransitionError extends Error {
  constructor(message = 'the approval is not pending') {
    super(message);
    this.name = 'InvalidTransitionError';
    return Object.assign(this, apiError(409, 'INVALID_TRANSITION'));
  }
}

/** Thrown when the caller lacks the checker role for the kind. */
export class RoleRequiredError extends Error {
  constructor(roles: readonly string[]) {
    super(`approving requires one of the checker roles: ${roles.join(', ')}`);
    this.name = 'RoleRequiredError';
    return Object.assign(this, apiError(403, 'ROLE_REQUIRED', [{ field: 'roles', issue: `requires one of ${roles.join(', ')}` }]));
  }
}

/**
 * The reusable maker-checker guard. Throws before any write, so callers
 * run it as the first statement of an approve path.
 */
export function assertNotSelfApproval(makerId: string, checkerId: string): void {
  if (makerId === checkerId) {
    throw new SelfApprovalForbiddenError();
  }
}

/** The approval row as the applied 0002 table stores it. */
export interface ApprovalRecord {
  readonly approval_id: string;
  readonly subject_type: string;
  readonly subject_id: string;
  readonly subject_version: number;
  readonly maker_id: string;
  readonly checker_id: string | null;
  readonly status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  readonly reason: string | null;
  readonly decided_at: Date | null;
}

/**
 * Approve transition: PENDING to APPROVED by a checker who is not the
 * maker. Every refusal happens before the caller writes anything.
 */
export function approveApprovalRecord(record: ApprovalRecord, checkerId: string, decidedAt: Date): ApprovalRecord {
  if (record.status !== 'PENDING') {
    throw new InvalidTransitionError(`approval is ${record.status}, only PENDING can be approved`);
  }
  assertNotSelfApproval(record.maker_id, checkerId);
  return { ...record, status: 'APPROVED', checker_id: checkerId, reason: null, decided_at: decidedAt };
}

/**
 * Reject transition: PENDING to REJECTED, reason required (also enforced
 * by the approval table's CHECK).
 */
export function rejectApprovalRecord(record: ApprovalRecord, checkerId: string, reason: string | undefined, decidedAt: Date): ApprovalRecord {
  if (record.status !== 'PENDING') {
    throw new InvalidTransitionError(`approval is ${record.status}, only PENDING can be rejected`);
  }
  assertNotSelfApproval(record.maker_id, checkerId);
  if (reason === undefined || reason.trim() === '') {
    throw new ReasonRequiredError();
  }
  return { ...record, status: 'REJECTED', checker_id: checkerId, reason, decided_at: decidedAt };
}
