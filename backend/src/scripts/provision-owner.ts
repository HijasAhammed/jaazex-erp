import readline from 'node:readline';
import { Writable } from 'node:stream';
import { prisma } from '../config/database';
import { SeedService } from '../services/seed.service';
import { bootstrapOwner } from '../services/owner-bootstrap.service';

export function parseOwnerArgs(argv: string[]): { email?: string; fullName?: string } {
  const args = argv.filter((arg) => arg !== '--');
  if (!args.includes('--bootstrap-owner') || process.env.OWNER_BOOTSTRAP_AUTHORIZED !== 'true') {
    throw new Error('Explicit bootstrap authorization requires OWNER_BOOTSTRAP_AUTHORIZED=true and --bootstrap-owner.');
  }
  if (process.env.OWNER_PASSWORD) throw new Error('Environment passwords are not accepted. Use the secure terminal prompt.');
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

export async function provisionOwner() {
  const args = parseOwnerArgs(process.argv.slice(2));
  if (!args.email || !args.fullName) throw new Error('Provide --email and --name explicitly.');
  const password = await promptPassword('Owner password (hidden): ');
  const confirmation = await promptPassword('Confirm owner password (hidden): ');
  if (password !== confirmation) throw new Error('Passwords do not match.');
  await SeedService.seedRolesAndPermissions();
  await bootstrapOwner({ email: args.email, fullName: args.fullName, password, authorized: true });
  console.log('Initial owner provisioned. Remove OWNER_BOOTSTRAP_AUTHORIZED from your environment.');
}

if (require.main === module) {
  provisionOwner()
    .catch((error: unknown) => {
      // Do not dump Prisma errors or validation inputs, which may contain credentials.
      console.error(error instanceof Error && error.name === 'Error' ? error.message : 'Owner bootstrap failed. No existing account was changed.');
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
