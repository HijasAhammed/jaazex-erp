import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const frontendRoot = fileURLToPath(new URL('../', import.meta.url));
const repositoryRoot = fileURLToPath(new URL('../../', import.meta.url));

// Compile in separate processes so Tailwind observes each launcher's actual cwd.
const compileStyles = `
  const fs = require('node:fs');
  const path = require('node:path');
  const { pathToFileURL } = require('node:url');
  const postcss = require('postcss');
  (async () => {
    const frontend = process.argv[1];
    const { default: configuration } = await import(pathToFileURL(path.join(frontend, 'postcss.config.js')).href);
    const plugins = Object.entries(configuration.plugins).map(([name, options]) => require(name)(options));
    const source = path.join(frontend, 'src/index.css');
    const result = await postcss(plugins).process(fs.readFileSync(source, 'utf8'), { from: source });
    process.stdout.write(result.css);
  })().catch(error => { console.error(error); process.exitCode = 1; });
`;

describe('Tailwind compilation from supported launcher directories', () => {
  it.each([
    ['isolated launcher at repository root', repositoryRoot],
    ['frontend workspace', frontendRoot],
  ])('preserves login layout and interaction styles: %s', (_label, cwd) => {
    const result = spawnSync(process.execPath, ['-e', compileStyles, frontendRoot], {
      cwd, encoding: 'utf8', timeout: 20_000,
    });
    expect(result.error).toBeUndefined();
    expect(result.status, result.stderr).toBe(0);
    for (const selector of [
      '.bg-slate-950', '.rounded-2xl', '.max-w-md', '.flex', '.text-white',
      '.from-blue-600', '.sm\\:px-6', '.lg\\:px-8', '.focus\\:ring-2:focus',
      '.disabled\\:opacity-50:disabled',
    ]) {
      expect(result.stdout.includes(selector), `Missing ${selector} from ${cwd}`).toBe(true);
    }
    expect(result.stdout).toContain('@media (min-width: 640px)');
    expect(result.stdout).toContain('@media (min-width: 1024px)');
  }, 25_000);
});
