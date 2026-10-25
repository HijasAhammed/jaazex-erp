import { describe, expect, it } from 'vitest';
import { auditIpLabel, companyPlanLabel, subscriptionPlanCode } from '../src/utils/admin-display';

describe('Super Admin display labels', () => {
  it('does not mislabel a company without a subscription as Enterprise', () => {
    expect(companyPlanLabel(null)).toBe('No Plan Assigned');
    expect(companyPlanLabel('')).toBe('No Plan Assigned');
    expect(companyPlanLabel('Enterprise Plan')).toBe('Enterprise Plan');
  });

  it('does not report a plan code for a company without a subscription', () => {
    expect(subscriptionPlanCode()).toBe('UNASSIGNED');
    expect(subscriptionPlanCode('ENTERPRISE')).toBe('ENTERPRISE');
  });

  it('does not fabricate a loopback IP for missing audit data', () => {
    expect(auditIpLabel(null)).toBe('Unknown');
    expect(auditIpLabel('')).toBe('Unknown');
    expect(auditIpLabel('203.0.113.10')).toBe('203.0.113.10');
  });
});
