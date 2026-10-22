import readline from 'node:readline';
import { Writable } from 'node:stream';
import { securitySchema } from '../config/security';
const { assertOwnerBootstrapAuthorization } = require('../../scripts/owner-bootstrap-authorization.cjs');

export function parseOwnerArgs(argv: string[]): { email?: string; fullName?: string } {
  const args = argv.filter((arg) => arg !== '--');
  assertOwnerBootstrapAuthorization(args);
  const result: { email?: string; fullName?: string } = {};
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === '--bootstrap-owner') continue;
    if (arg !== '--email' && arg !== '--name') {
      throw new Error('Only --bootstrap-owner, --email and --name are accepted. Password arguments are forbidden.');
    }
    const value = args[++index];
    if (!value || value.startsWith('--')) throw new Error('Missing bootstrap argument value.');
    if (arg === '--email') result.email = value;
    else result.fullName = value;
  }
  return result;
}

export function promptPassword(question: string): Promise<string> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    return Promise.reject(new Error('Owner passwords require an interactive terminal. Redirected input is forbidden.'));
  }
  return new Promise((resolve, reject) => {
    // readline controls terminal input; its output (including typed characters) is discarded.
    const muted = new Writable({ write(_chunk, _encoding, callback) { callback(); } });
    const rl = readline.createInterface({ input: process.stdin, output: muted, terminal: true, historySize: 0 });
    let answered = false;
    process.stdout.write(question);
    rl.on('SIGINT', () => rl.close());
    rl.on('close', () => {
      process.stdout.write('\n');
      if (!answered) reject(new Error('Owner bootstrap cancelled.'));
    });
    rl.question('', (value) => {
      answered = true;
      rl.close();
      resolve(value);
    });
  });
}

export async function provisionOwner(argv = process.argv.slice(2), reportStage: (stage: string) => void = () => {}) {
  reportStage('owner arguments');
  const args = parseOwnerArgs(argv);
  if (!args.email || !args.fullName) throw new Error('Provide --email and --name explicitly.');
  // Fail before importing the normal env/database loader. This CLI is restricted
  // to the isolated runtime role; it must never fall back to backend/.env.
  reportStage('owner configuration validation');
  const { validateDevelopmentConfig } = require('../../scripts/isolated-dev-config.cjs');
  validateDevelopmentConfig(process.env, 'runtime');
  if (!securitySchema.safeParse(process.env).success) throw new Error('Development secrets failed security validation.');
  const { verifyDatabase } = require('../../scripts/isolated-dev.cjs');
  reportStage('owner database preflight');
  await verifyDatabase(process.env, 'runtime');
  reportStage('owner database module loading');
  // The launcher registers tsx's CommonJS require hook. Native import() does not
  // use that hook to resolve extensionless .ts modules in the source CLI.
  const { prisma } = require('../config/database') as typeof import('../config/database');
  try {
    reportStage('owner password prompt');
    const password = await promptPassword('Owner password (hidden): ');
    reportStage('owner password confirmation');
    const confirmation = await promptPassword('Confirm owner password (hidden): ');
    if (password !== confirmation) throw new Error('Passwords do not match.');
    reportStage('owner bootstrap module loading');
    const { bootstrapOwner } = require('../services/owner-bootstrap.service') as typeof import('../services/owner-bootstrap.service');
    // Reference roles must already exist; owner bootstrap never runs a seeder.
    reportStage('owner account transaction');
    await bootstrapOwner({ email: args.email, fullName: args.fullName, password, authorized: true });
    console.log('Initial development owner provisioned. Remove OWNER_BOOTSTRAP_AUTHORIZED from your environment.');
  } finally { await prisma.$disconnect(); }
}

if (require.main === module) {
  let stage = 'owner arguments';
  provisionOwner(process.argv.slice(2), (next) => { stage = next; })
    .catch((error: unknown) => {
      // Do not dump Prisma errors or validation inputs, which may contain credentials.
      const { formatDevelopmentFailure } = require('../../scripts/isolated-dev-diagnostics.cjs');
      console.error(formatDevelopmentFailure(stage, error));
      process.exitCode = 1;
    });
}
