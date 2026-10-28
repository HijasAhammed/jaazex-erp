'use strict';
// No application configuration/database import until explicit argument authorization passes.
function parseGrantArguments(argv, environment) {
  if (environment.USER_PERMISSION_GRANTS_AUTHORIZED !== 'true' || !argv.includes('--authorize-user-grants')) {
    throw Error('Explicit session authorization and --authorize-user-grants are required.');
  }
  const values = {}; const permissions = [];
  const allowed = ['--company-code', '--user-id', '--actor-id', '--reason', '--permission'];
  let authorizedFlag = false;
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (key === '--authorize-user-grants') { if (authorizedFlag) throw Error('Duplicate authorization flag.'); authorizedFlag = true; continue; }
    if (!allowed.includes(key) || !argv[i + 1] || argv[i + 1].startsWith('--')) throw Error('Unknown or incomplete argument.');
    const value = argv[++i];
    if (key === '--permission') permissions.push(value);
    else { if (values[key]) throw Error('Duplicate argument.'); values[key] = value; }
  }
  if (!/^JZX-(IND|UAE)-\d{6}$/.test(values['--company-code'] || '')
    || ![values['--user-id'], values['--actor-id']].every(value => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value || ''))
    || !values['--reason'] || values['--reason'].trim().length < 10 || values['--reason'].trim().length > 500
    || !permissions.length || permissions.length > 5 || new Set(permissions).size !== permissions.length
    || permissions.some(name => !['supplier_invoices.read', 'supplier_invoices.create', 'supplier_invoices.finalize', 'supplier_payments.read', 'supplier_payments.create',
      'expenses.read', 'expenses.create', 'expenses.update'].includes(name))) throw Error('Grant arguments rejected.');
  return {companyCode: values['--company-code'], userId: values['--user-id'].toLowerCase(), actorUserId: values['--actor-id'].toLowerCase(), reason: values['--reason'].trim(), permissions};
}
async function main() {
  const args = parseGrantArguments(process.argv.slice(2), process.env);
  if (process.env.NODE_ENV === 'production') throw Error('This launcher supports isolated development only.');
  const { loadDevelopmentConfig } = require('./isolated-dev-config.cjs');
  const config = loadDevelopmentConfig('migration');
  Object.assign(process.env, config);
  delete process.env.TEST_DATABASE_URL;
  delete process.env.TEST_DATABASE_ADMIN_URL;
  require('tsx/cjs/api').register();
  const { verifyDatabase } = require('./isolated-dev.cjs');
  await verifyDatabase(config, 'migration');
  const { prisma } = require('../src/config/database');
  try {
    const migrations = await prisma.$queryRaw`SELECT migration_name FROM "_prisma_migrations"
      WHERE migration_name = '20261013180000_tenant_user_permission_grants' AND finished_at IS NOT NULL AND rolled_back_at IS NULL`;
    if (migrations.length !== 1) throw Error('Tenant grant migration is not installed.');
    const company = await prisma.company.findUnique({where:{companyCode:args.companyCode}});
    if (!company) throw Error('Target company unavailable.');
    const { UserPermissionGrantService } = require('../src/services/user-permission-grant.service');
    const result = await UserPermissionGrantService.provision({companyId:company.id,userId:args.userId,permissions:args.permissions,reason:args.reason},
      {authorized:true,actorUserId:args.actorUserId});
    console.log(JSON.stringify(result));
  } finally { await prisma.$disconnect(); }
}
if (require.main === module) main().catch(error => {console.error('User grant provisioning stopped. '+(error.code || 'Authorization, configuration, target or audit check failed.'));process.exitCode=1;});
module.exports = {parseGrantArguments};
