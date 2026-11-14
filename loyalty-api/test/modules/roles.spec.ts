import { describe, expect, it } from 'vitest';
import {
  ApprovalRecord,
  InvalidTransitionError,
  ReasonRequiredError,
  SelfApprovalForbiddenError,
  approveApprovalRecord,
  assertNotSelfApproval,
  isStaffRole,
  rejectApprovalRecord,
} from '../../src/modules/identity/roles';
import { SettingsPatch } from '../../src/modules/tenancy/tenant-settings.service';

/**
 * The maker-checker state machine on an in-memory approval store: the
 * transition functions from roles.ts run against a plain Map the same way
 * StaffService and TenantSettingsService run them against the approval
 * table. Every refusal happens before the change lands.
 */

const MAKER = '11111111-1111-4111-8111-111111111101';
const CHECKER = '11111111-1111-4111-8111-111111111102';
const TENANT = '11111111-1111-4111-8111-111111111110';

class InMemoryApprovals {
  readonly records = new Map<string, ApprovalRecord>();
  settingsVersion = 1;
  readonly appliedChanges: SettingsPatch[] = [];

  submit(approvalId: string, change: SettingsPatch): ApprovalRecord {
    const record: ApprovalRecord = {
      approval_id: approvalId,
      subject_type: 'TENANT_SETTINGS',
      subject_id: TENANT,
      subject_version: this.settingsVersion + 1,
      maker_id: MAKER,
      checker_id: null,
      status: 'PENDING',
      reason: null,
      decided_at: null,
    };
    this.records.set(approvalId, record);
    return record;
  }

  /** Mirrors the service order: transition first, then apply, then persist. */
  approve(approvalId: string, checkerId: string, now: Date): ApprovalRecord {
    const record = this.records.get(approvalId);
    if (!record) {
      throw new Error('no such approval');
    }
    const decided = approveApprovalRecord(record, checkerId, now);
    this.appliedChanges.push({ limits: { daily_redemption_limit: 5 } });
    this.settingsVersion += 1;
    this.records.set(approvalId, decided);
    return decided;
  }

  reject(approvalId: string, checkerId: string, reason: string | undefined, now: Date): ApprovalRecord {
    const record = this.records.get(approvalId);
    if (!record) {
      throw new Error('no such approval');
    }
    const decided = rejectApprovalRecord(record, checkerId, reason, now);
    this.records.set(approvalId, decided);
    return decided;
  }
}

describe('assertNotSelfApproval', () => {
  it('refuses the maker approving their own change', () => {
    expect(() => assertNotSelfApproval(MAKER, MAKER)).toThrow(SelfApprovalForbiddenError);
  });

  it('accepts a different checker', () => {
    expect(() => assertNotSelfApproval(MAKER, CHECKER)).not.toThrow();
  });
});

describe('the maker-checker approval state machine', () => {
  const now = new Date('2026-11-14T12:00:00Z');

  it('lands the change and bumps settings_version when a different checker approves', () => {
    const store = new InMemoryApprovals();
    const record = store.submit('approval-1', { limits: { daily_redemption_limit: 5 } });

    const decided = store.approve('approval-1', CHECKER, now);

    expect(decided.status).toBe('APPROVED');
    expect(decided.checker_id).toBe(CHECKER);
    expect(decided.decided_at).toBe(now);
    expect(store.settingsVersion).toBe(2);
    expect(store.appliedChanges).toHaveLength(1);
    expect(store.records.get('approval-1')?.status).toBe('APPROVED');
    void record;
  });

  it('refuses self-approval before any write: the change never lands', () => {
    const store = new InMemoryApprovals();
    store.submit('approval-2', { limits: { daily_redemption_limit: 5 } });

    expect(() => store.approve('approval-2', MAKER, now)).toThrow(SelfApprovalForbiddenError);
    expect(store.settingsVersion).toBe(1);
    expect(store.appliedChanges).toHaveLength(0);
    expect(store.records.get('approval-2')?.status).toBe('PENDING');
    expect(store.records.get('approval-2')?.checker_id).toBeNull();
  });

  it('requires a reason to reject and stores it', () => {
    const store = new InMemoryApprovals();
    store.submit('approval-3', { limits: { daily_redemption_limit: 5 } });

    expect(() => store.reject('approval-3', CHECKER, undefined, now)).toThrow(ReasonRequiredError);
    expect(() => store.reject('approval-3', CHECKER, '   ', now)).toThrow(ReasonRequiredError);
    expect(store.records.get('approval-3')?.status).toBe('PENDING');

    const decided = store.reject('approval-3', CHECKER, 'the period is wrong', now);
    expect(decided.status).toBe('REJECTED');
    expect(decided.reason).toBe('the period is wrong');
    expect(store.settingsVersion).toBe(1);
    expect(store.appliedChanges).toHaveLength(0);
  });

  it('refuses self-approval on reject too', () => {
    const store = new InMemoryApprovals();
    store.submit('approval-4', { limits: { daily_redemption_limit: 5 } });
    expect(() => store.reject('approval-4', MAKER, 'no', now)).toThrow(SelfApprovalForbiddenError);
    expect(store.records.get('approval-4')?.status).toBe('PENDING');
  });

  it('refuses deciding an approval that is not pending', () => {
    const store = new InMemoryApprovals();
    store.submit('approval-5', { limits: { daily_redemption_limit: 5 } });
    store.approve('approval-5', CHECKER, now);

    expect(() => store.approve('approval-5', CHECKER, now)).toThrow(InvalidTransitionError);
    expect(() => store.reject('approval-5', CHECKER, 'again', now)).toThrow(InvalidTransitionError);
    expect(store.settingsVersion).toBe(2);
  });
});

describe('staff role vocabulary', () => {
  it('accepts the eight roles the staff_role CHECK allows and nothing else', () => {
    expect(isStaffRole('SUPER_ADMIN')).toBe(true);
    expect(isStaffRole('TM_MAKER')).toBe(true);
    expect(isStaffRole('TM_CHECKER')).toBe(true);
    expect(isStaffRole('FINANCE')).toBe(true);
    expect(isStaffRole('SUPPORT')).toBe(true);
    expect(isStaffRole('SALES_REP')).toBe(true);
    expect(isStaffRole('DISTRIBUTOR_ADMIN')).toBe(true);
    expect(isStaffRole('AUDITOR')).toBe(true);
    expect(isStaffRole('PLATFORM_OPERATOR')).toBe(false);
    expect(isStaffRole('owner')).toBe(false);
  });
});
