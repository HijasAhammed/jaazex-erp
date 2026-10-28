type Subject = { role?: string; permissions?: string[] } | null | undefined;

/** Navigation must reflect effective permissions, never assume all company admins have every grant. */
export function canNavigateTo(user: Subject, required?: string): boolean {
  if (!user) return false;
  if (!required) return true;
  return user.role === 'SUPER_ADMIN' || user.permissions?.includes(required) === true;
}
