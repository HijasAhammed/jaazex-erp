// Test-only preload: let Node execute the real launcher main function, then
// abort at configuration loading before any protected file or DB access.
const path = require('node:path');
const Module = require('node:module');
const launcherPath = path.resolve(__dirname, '../../scripts/isolated-dev.cjs');
if (process.argv[1] && path.resolve(process.argv[1]) === launcherPath) {
  const result = {
    flagForwarded: process.argv.includes('--bootstrap-owner'),
    authorizationPresent: process.env.OWNER_BOOTSTRAP_AUTHORIZED !== undefined,
    authorizationLowercase: process.env.OWNER_BOOTSTRAP_AUTHORIZED === 'true',
    authorizationBooleanTrue: process.env.OWNER_BOOTSTRAP_AUTHORIZED?.toLowerCase() === 'true',
    launcherAccepted: false, ownerAccepted: false, identityForwarded: false,
    realMainReachedConfiguration: false,
  };
  const load = Module._load;
  Module._load = function(id, parent, ...rest) {
    if (parent?.filename === launcherPath && id === './isolated-dev-config.cjs') {
      return {
        backendRoot: path.resolve(__dirname, '../..'),
        loadDevelopmentConfig() {
          result.realMainReachedConfiguration = true;
          // Reaching this line requires both real argument validators to pass.
          result.launcherAccepted = true;
          throw new Error('Forwarding probe intentionally stopped before configuration access.');
        },
      };
    }
    const loaded = load.call(this, id, parent, ...rest);
    if (parent?.filename === launcherPath && id === '../src/scripts/provision-owner.ts') {
      return { ...loaded, parseOwnerArgs(...args) {
        const owner = loaded.parseOwnerArgs(...args);
        result.ownerAccepted = true;
        result.identityForwarded = owner.email === 'owner@example.test' && owner.fullName === 'Forwarding Test Owner';
        return owner;
      } };
    }
    return loaded;
  };
  process.once('exit', () => console.log('FORWARDING_RESULT:' + JSON.stringify(result)));
}
