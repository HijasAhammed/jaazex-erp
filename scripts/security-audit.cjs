'use strict';

/**
 * Read-only npm security report for the Render beta.
 * Audit output is diagnostic, not a passing security gate.
 * Do not mutate npm lockfiles or auto-upgrade production dependencies here.
 */
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

function summarizeAudit(report, scope) {
  if (!report || report.error || !report.metadata || !report.metadata.vulnerabilities ||
      typeof report.vulnerabilities !== 'object' || report.vulnerabilities === null) {
    return { scope, status: 'UNAVAILABLE', error: report?.error?.code || 'AUDIT_RESPONSE_INVALID' };
  }
  const counts = report.metadata.vulnerabilities;
  const findings = Object.entries(report.vulnerabilities)
    .map(([name, entry]) => ({
      name,
      severity: entry.severity || 'unknown',
      direct: entry.isDirect === true,
      fixAvailable: typeof entry.fixAvailable === 'object' ? 'requires-reviewed-update'
        : entry.fixAvailable === true ? 'within-range' : 'none-reported',
      advisoryIds: (entry.via || [])
        .filter(value => typeof value === 'object' && value !== null)
        .map(value => value.name || value.title || 'advisory')
        .slice(0, 3),
    }))
    .sort((a, b) => {
      const rank = { critical: 4, high: 3, moderate: 2, low: 1 };
      return (rank[b.severity] || 0) - (rank[a.severity] || 0) || a.name.localeCompare(b.name);
    });
  return {
    scope, status: findings.length ? 'FINDINGS_REQUIRE_REVIEW' : 'NO_KNOWN_FINDINGS',
    counts: {
      critical: counts.critical || 0, high: counts.high || 0,
      moderate: counts.moderate || 0, low: counts.low || 0,
      total: counts.total || 0,
    },
    findings: findings.slice(0, 50),
  };
}

function audit(scope, args) {
  const command = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const result = spawnSync(command, ['audit', '--json', '--workspaces', '--include-workspace-root', ...args], {
    cwd: root, encoding: 'utf8', timeout: 60000, maxBuffer: 12 * 1024 * 1024,
    windowsHide: true,
  });
  if (result.error) {
    return { scope, status: 'UNAVAILABLE', error: result.error.code || 'AUDIT_EXECUTION_ERROR' };
  }
  try {
    const parsed = JSON.parse(result.stdout || '{}');
    const report = summarizeAudit(parsed, scope);
    // Exit 1 means vulnerabilities exist, not that npm audit failed to run.
    if (result.status !== 0 && result.status !== 1) {
      return { scope, status: 'UNAVAILABLE', error: 'AUDIT_EXECUTION_FAILED' };
    }
    return report;
  } catch {
    return { scope, status: 'UNAVAILABLE', error: 'AUDIT_JSON_PARSE_ERROR' };
  }
}

if (require.main === module) {
  console.log('JAAZEX_SECURITY_AUDIT: read-only advisory check; not beta security approval.');
  const full = audit('all-installed-dependencies', []);
  const runtime = audit('production-dependencies-only', ['--omit=dev']);
  for (const entry of [runtime, full]) console.log('JAAZEX_SECURITY_AUDIT_RESULT ' + JSON.stringify(entry));
  if (runtime.status === 'UNAVAILABLE' || full.status === 'UNAVAILABLE') {
    console.warn('JAAZEX_SECURITY_AUDIT_UNVERIFIED: npm registry audit failed; do not interpret this as zero risk.');
  }
  if (runtime.status === 'FINDINGS_REQUIRE_REVIEW' || full.status === 'FINDINGS_REQUIRE_REVIEW') {
    console.warn('JAAZEX_SECURITY_AUDIT_NOT_APPROVED: unresolved findings; production beta gate stays blocked.');
  }
  // Report-only on the existing preview, to avoid silently breaking its build.
  // Change to a blocking gate after findings are reviewed and remediated.
}
module.exports = { summarizeAudit };
