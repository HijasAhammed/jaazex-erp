function assertOwnerBootstrapAuthorization(args, environment = process.env) {
  if (environment.OWNER_PASSWORD) {
    throw new Error('Environment passwords are not accepted. Use the secure terminal prompt.');
  }
  // PowerShell serializes $true as "True". Accept only that explicit boolean
  // word (case-insensitively), never truthiness, whitespace, 1, yes or on.
  const authorization = environment.OWNER_BOOTSTRAP_AUTHORIZED;
  if (typeof authorization !== 'string' || authorization.toLowerCase() !== 'true') {
    throw new Error('Owner bootstrap authorization requires OWNER_BOOTSTRAP_AUTHORIZED=true in the current process environment.');
  }
  if (!args.includes('--bootstrap-owner')) {
    throw new Error('Owner bootstrap authorization requires the explicit --bootstrap-owner argument.');
  }
}

module.exports = { assertOwnerBootstrapAuthorization };
