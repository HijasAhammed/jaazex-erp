// Display labels must reflect actual API data; never invent subscriptions or source IPs.
export const companyPlanLabel = (name?: string | null): string =>
  name?.trim() || 'No Plan Assigned';

export const subscriptionPlanCode = (code?: string | null): string =>
  code?.trim() || 'UNASSIGNED';

export const auditIpLabel = (ip?: string | null): string =>
  ip?.trim() || 'Unknown';
