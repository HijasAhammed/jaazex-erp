// Only predefined stages and exact, reviewed messages may reach the terminal.
// Never print exception text, stacks, inputs, URLs, secrets or Prisma diagnostics.
const stages = new Set([
  'command arguments', 'TypeScript loader', 'owner arguments', 'configuration loading',
  'secret validation', 'database preflight', 'frontend startup', 'environment loading',
  'migration', 'reference seed', 'server startup', 'owner configuration validation',
  'owner database preflight', 'owner database module loading', 'owner password prompt',
  'owner password confirmation', 'owner bootstrap module loading', 'owner account transaction',
]);
const hints = new Map([
  ['Owner bootstrap authorization requires OWNER_BOOTSTRAP_AUTHORIZED=true in the current process environment.',
    'Set OWNER_BOOTSTRAP_AUTHORIZED=true in this same PowerShell process before running npm. Explicit true is required.'],
  ['Owner bootstrap authorization requires the explicit --bootstrap-owner argument.',
    'Include --bootstrap-owner after the npm -- separator. Environment authorization alone is insufficient.'],
  ['Owner provisioning requires OWNER_BOOTSTRAP_AUTHORIZED=true and --bootstrap-owner.',
    'Set OWNER_BOOTSTRAP_AUTHORIZED=true in this PowerShell session and include --bootstrap-owner.'],
  ['Explicit bootstrap authorization requires OWNER_BOOTSTRAP_AUTHORIZED=true and --bootstrap-owner.',
    'Set OWNER_BOOTSTRAP_AUTHORIZED=true in this PowerShell session and include --bootstrap-owner.'],
  ['Environment passwords are not accepted. Use the secure terminal prompt.',
    'Remove OWNER_PASSWORD from the environment; use the hidden terminal prompts.'],
  ['Provide --email and --name explicitly.', 'Provide --email and a quoted --name explicitly.'],
  ['Missing bootstrap argument value.', 'Provide a value for each owner identity argument.'],
  ['Only --bootstrap-owner, --email and --name are accepted. Password arguments are forbidden.',
    'Only --bootstrap-owner, --email and --name are accepted. Never pass passwords in arguments.'],
  ['Owner passwords require an interactive terminal. Redirected input is forbidden.',
    'Run from an interactive PowerShell terminal with both input and output attached. Do not pipe or redirect input/output.'],
  ['Owner bootstrap cancelled.', 'Owner bootstrap cancelled.'],
  ['Passwords do not match.', 'Password confirmation did not match; no bootstrap was attempted.'],
  ['An owner already exists. Bootstrap is closed; use a separately authorized recovery process.',
    'An owner already exists; bootstrap is closed. No existing account was changed.'],
  ['Owner bootstrap was already recorded. Use a separately authorized recovery process.',
    'Bootstrap was already recorded; use a separately authorized recovery process.'],
  ['Email belongs to an existing account. Bootstrap never promotes or changes existing users.',
    'The email is already registered; existing accounts cannot be promoted by bootstrap.'],
  ['Seed reference roles before owner bootstrap.', 'Reference roles are missing; bootstrap stopped without seeding.'],
]);

function formatDevelopmentFailure(stage, error) {
  const safeStage = stages.has(stage) ? stage : 'command arguments';
  const hint = hints.get(error?.message) ||
    (['ERR_MODULE_NOT_FOUND', 'MODULE_NOT_FOUND'].includes(error?.code)
      ? 'An application module could not be loaded. Module paths and error details suppressed.'
      : 'Check the protected configuration, database availability and permissions. Sensitive diagnostics suppressed.');
  return `Isolated development command stopped at ${safeStage}. ${hint}`;
}

module.exports = { formatDevelopmentFailure };
