'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { summarizeAudit } = require('../../scripts/security-audit.cjs');
const fs = require('node:fs');
const path = require('node:path');

test('audit covers all npm workspaces and the root', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../../scripts/security-audit.cjs'), 'utf8');
  assert.match(source, /'--workspaces', '--include-workspace-root'/);
});

test('security audit treats missing registry results as UNAVAILABLE, never clean', () => {
  assert.equal(summarizeAudit({}, 'all').status, 'UNAVAILABLE');
  assert.equal(summarizeAudit({error:{code:'ENOTFOUND'}}, 'runtime').status, 'UNAVAILABLE');
});

test('security audit distinguishes critical and high vulnerabilities with fix hints', () => {
  const response = summarizeAudit({
    metadata: { vulnerabilities: { critical: 1, high: 1, moderate: 0, low: 0, total: 2 } },
    vulnerabilities: {
      a: { severity: 'high', isDirect: false, fixAvailable: false, via: [] },
      b: { severity: 'critical', isDirect: true, fixAvailable: true, via: [{ name: 'test advisory' }] },
    },
  }, 'production-dependencies-only');
  assert.equal(response.status, 'FINDINGS_REQUIRE_REVIEW');
  assert.equal(response.counts.total, 2);
  assert.deepEqual(response.findings.map(x => x.name), ['b', 'a']);
  assert.equal(response.findings[0].fixAvailable, 'within-range');
});

test('security audit only reports no findings on a verified empty response', () => {
  const x = summarizeAudit({
    metadata: { vulnerabilities: { critical: 0, high: 0, moderate: 0, low: 0, total: 0 } },
    vulnerabilities: {},
  }, 'all-installed-dependencies');
  assert.equal(x.status, 'NO_KNOWN_FINDINGS');
});
