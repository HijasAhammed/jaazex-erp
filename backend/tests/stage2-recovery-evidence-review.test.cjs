'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {reviewRecoveryEvidencePacket:review}=require('../scripts/stage2-recovery-evidence-review.cjs');
function example(){
  return {
    targetAlias:'synthetic-source',restoreTargetAlias:'synthetic-isolated-copy',
    sourceCommitSha:'a'.repeat(40),migrationManifestRef:'example-manifest',
    backupId:'fake-backup',backupCompletedUtc:'2026-01-02T10:00:00Z',
    backupIntegrityRef:'example-backup-integrity',
    backupEncryptionCustodyRef:'example-key-custody',
    backupRetentionRef:'example-retention',
    restoreId:'fake-restore',restoreStartedUtc:'2026-01-02T10:10:00Z',
    restoreFinishedUtc:'2026-01-02T10:25:00Z',
    restoreIntegrityRef:'example-restore-hash',
    isolationEvidenceRef:'example-isolation',
    tenantLedgerReconciliationRef:'example-row-digests',
    recoveryTimingRef:'example-rto-rpo-measurement',
    ownerApprovedRtoRpoRef:'example-owner-signature',
    postSnapshotWritesRef:'example-new-write-reconciliation',
    writerFenceEvidenceRef:'example-fence-check',
    independentReviewRef:'example-independent-review',
    evidenceRetentionRef:'example-storage-policy',
    operatorId:'fictional-operator',independentReviewerId:'fictional-dba',
    restoreIsolated:true,productionWritersConnected:false,
  };
}
function blocked(v,code){
  const result=review(v);
  assert.equal(result.structurallyReviewable,false,code);
  assert.equal(result.executionAuthorized,false);
  assert.equal(result.protectedReadAuthorized,false);
  assert(result.blockers.includes(code),code+' missing: '+result.blockers.join(','));
}
test('synthetic structurally complete recovery packet NEVER authorizes execution',()=>{
  const r=review(example());
  assert.equal(r.structurallyReviewable,true);
  assert.equal(r.executionAuthorized,false);
  assert.equal(r.protectedReadAuthorized,false);
  assert.deepEqual(r.blockers,[]);
});
test('missing, placeholder, absent and malformed backup evidence fail closed',()=>{
  blocked(null,'INVALID_PACKET');
  const missing=example();delete missing.backupIntegrityRef;
  blocked(missing,'MISSING_backupIntegrityRef');
  const stale=example();stale.restoreIntegrityRef='NOT TESTED';
  blocked(stale,'MISSING_restoreIntegrityRef');
  const sha=example();sha.sourceCommitSha='not-a-real-commit';
  blocked(sha,'INVALID_SOURCE_SHA');
  const stamp=example();stamp.restoreFinishedUtc='yesterday';
  blocked(stamp,'INVALID_UTC_restoreFinishedUtc');
});
test('source overwrite, connected writers, self-review, and time reversal fail closed',()=>{
  const same=example();same.restoreTargetAlias=same.targetAlias;
  blocked(same,'RESTORE_REUSES_SOURCE_TARGET');
  const connected=example();connected.productionWritersConnected=true;
  blocked(connected,'WRITERS_NOT_FENCED');
  const unknown=example();delete unknown.restoreIsolated;
  blocked(unknown,'ISOLATION_NOT_CONFIRMED');
  const single=example();single.independentReviewerId=single.operatorId;
  blocked(single,'REVIEW_NOT_INDEPENDENT');
  const backwards=example();backwards.restoreStartedUtc='2026-01-02T09:00:00Z';
  blocked(backwards,'RESTORE_BEFORE_BACKUP');
  const duration=example();duration.restoreFinishedUtc=duration.restoreStartedUtc;
  blocked(duration,'INVALID_RESTORE_DURATION');
});
