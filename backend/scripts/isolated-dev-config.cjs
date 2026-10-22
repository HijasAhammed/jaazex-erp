const fs = require('node:fs');
const path = require('node:path');
const { parse } = require('dotenv');

const backendRoot = path.resolve(__dirname, '..');
const developmentFiles = {
  runtime: path.join(backendRoot, '.env.development.local'),
  migration: path.join(backendRoot, '.env.development.migration.local'),
};

function validateDevelopmentConfig(config, mode = 'runtime') {
  const reject = () => { throw new Error('Isolated development configuration rejected. Check target, role, mode and local ports.'); };
  if (!['runtime', 'migration'].includes(mode) || config.JAAZEX_ISOLATED_DEV !== 'true'
    || config.JAAZEX_DEV_MODE !== mode || config.NODE_ENV !== 'development'
    || config.ACTIVATION_LEGACY_SALT || config.ACTIVATION_BRIDGE_CUTOVER_AUTHORIZED
    || config.HOST !== '127.0.0.1' || String(config.PORT) !== '5100'
    || config.CORS_ORIGIN !== 'http://127.0.0.1:3001') reject();
  let url;
  try { url = new URL(config.DATABASE_URL); } catch { reject(); }
  if (!['postgresql:', 'postgres:'].includes(url.protocol)
    || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
    || !/^jaazex_erp_dev_[a-z0-9_]+$/.test(config.DEV_DATABASE_NAME || '')
    || url.pathname !== '/' + config.DEV_DATABASE_NAME
    || !/^jaazex_dev_runtime_[a-z0-9_]+$/.test(config.DEV_RUNTIME_ROLE || '')
    || !/^jaazex_dev_migrate_[a-z0-9_]+$/.test(config.DEV_MIGRATION_ROLE || '')
    || url.username !== config[mode === 'runtime' ? 'DEV_RUNTIME_ROLE' : 'DEV_MIGRATION_ROLE']
    || !url.password || url.hash || (url.searchParams.get('schema') || 'public') !== 'public'
    || [...url.searchParams.keys()].some(key => key !== 'schema')) reject();
  return config;
}

function loadDevelopmentConfig(mode = 'runtime') {
  if (!developmentFiles[mode]) throw new Error('Unknown development configuration mode.');
  // Deliberately no fallback to backend/.env or inherited DATABASE_URL.
  const config = parse(fs.readFileSync(developmentFiles[mode]));
  return validateDevelopmentConfig(config, mode);
}

module.exports = { validateDevelopmentConfig, loadDevelopmentConfig, developmentFiles, backendRoot };
