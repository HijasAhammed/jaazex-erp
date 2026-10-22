import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(__dirname, '../..');
const probe = resolve(__dirname, 'helpers/owner-forwarding-probe.cjs');
const args = ['owner', '--bootstrap-owner', '--email', 'owner@example.test', '--name', 'Forwarding Test Owner'];
const environment = (authorization?: string) => {
  const result: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'development', NODE_OPTIONS: `--require "${probe.replaceAll('\\', '/')}"` };
  for (const key of Object.keys(result)) {
    if (/^OWNER_(PASSWORD|BOOTSTRAP_AUTHORIZED)$/i.test(key)) delete result[key];
  }
  if (authorization !== undefined) result.OWNER_BOOTSTRAP_AUTHORIZED = authorization;
  return result;
};
const readResult = (child: ReturnType<typeof spawnSync>) => {
  // main() refuses invalid input or reaches our controlled configuration stop.
  // The preload never calls the launcher exports or exits before main().
  expect(child.status).toBe(1);
  const output = child.stdout?.toString() || '';
  const match = output.match(/FORWARDING_RESULT:(\{[^\r\n]+\})/);
  expect(match).not.toBeNull();
  return JSON.parse(match![1]);
};

describe('Real-process owner argument and authorization forwarding (no DB access)', () => {
  it.each(['true', 'True', 'TRUE'])('both parsers accept explicit boolean true spelling %s', authorization => {
    const result = readResult(spawnSync(process.execPath, ['backend/scripts/isolated-dev.cjs', ...args], {
      cwd: root, env: environment(authorization), encoding: 'utf8', timeout: 15000,
    }));
    expect(result).toMatchObject({ flagForwarded: true, authorizationBooleanTrue: true,
      launcherAccepted: true, ownerAccepted: true, identityForwarded: true, realMainReachedConfiguration: true });
  });
  it.each([undefined, '', 'false', 'False', '1', 'yes', ' true ', 'true\n'])('rejects non-true authorization %s', authorization => {
    const result = readResult(spawnSync(process.execPath, ['backend/scripts/isolated-dev.cjs', ...args], {
      cwd: root, env: environment(authorization), encoding: 'utf8', timeout: 15000,
    }));
    expect(result.launcherAccepted).toBe(false);
    expect(result.ownerAccepted).toBe(false);
    expect(result.realMainReachedConfiguration).toBe(false);
  });
  it('still requires the explicit bootstrap argument', () => {
    const result = readResult(spawnSync(process.execPath, ['backend/scripts/isolated-dev.cjs', ...args.filter(arg => arg !== '--bootstrap-owner')], {
      cwd: root, env: environment('true'), encoding: 'utf8', timeout: 15000,
    }));
    expect(result.launcherAccepted).toBe(false);
  });
  it.skipIf(process.platform !== 'win32').each(["'true'", '$true'])('Windows PowerShell and npm.cmd forward %s and a quoted name intact', assignment => {
    const child = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      `$env:OWNER_BOOTSTRAP_AUTHORIZED = ${assignment}\n& npm.cmd run dev:isolated:owner -- --bootstrap-owner --email 'owner@example.test' --name 'Forwarding Test Owner'\nexit $LASTEXITCODE`], {
      cwd: root, env: environment(), encoding: 'utf8', timeout: 20000,
    });
    expect(readResult(child)).toMatchObject({ flagForwarded: true, authorizationPresent: true,
      authorizationBooleanTrue: true, launcherAccepted: true, ownerAccepted: true, identityForwarded: true,
      realMainReachedConfiguration: true });
  });
  it.skipIf(process.platform !== 'win32')('npm consumes owner flags without --, despite valid environment authorization', () => {
    const child = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      "$env:OWNER_BOOTSTRAP_AUTHORIZED = 'true'\n& npm.cmd run dev:isolated:owner --bootstrap-owner --email 'owner@example.test' --name 'Forwarding Test Owner'\nexit $LASTEXITCODE"], {
      cwd: root, env: environment(), encoding: 'utf8', timeout: 20000,
    });
    expect(readResult(child)).toMatchObject({ flagForwarded: false, authorizationPresent: true,
      authorizationLowercase: true, launcherAccepted: false, ownerAccepted: false });
  });
  it.skipIf(process.platform !== 'win32')('a temporary probe authorization does not authorize the subsequent normal command', () => {
    const child = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      "$env:OWNER_BOOTSTRAP_AUTHORIZED = 'true'\n& npm.cmd run dev:isolated:owner -- --bootstrap-owner --email 'owner@example.test' --name 'Forwarding Test Owner'\nRemove-Item Env:OWNER_BOOTSTRAP_AUTHORIZED\n& npm.cmd run dev:isolated:owner -- --bootstrap-owner --email 'owner@example.test' --name 'Forwarding Test Owner'\nexit $LASTEXITCODE"], {
      cwd: root, env: environment(), encoding: 'utf8', timeout: 30000,
    });
    expect(child.status).toBe(1);
    const results = [...child.stdout.matchAll(/FORWARDING_RESULT:(\{[^\r\n]+\})/g)].map(match => JSON.parse(match[1]));
    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({ authorizationPresent: true, launcherAccepted: true, realMainReachedConfiguration: true });
    expect(results[1]).toMatchObject({ authorizationPresent: false, flagForwarded: true,
      launcherAccepted: false, realMainReachedConfiguration: false });
  });
});
