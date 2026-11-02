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
    restoreId:'fake-restore',restoreSourceBackupId:'fake-backup',
    restoredMigrationManifestRef:'example-manifest',
    restoreStartedUtc:'2026-01-02T10:10:00Z',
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
    backupRetentionUntilUtc:'2026-02-02T10:00:00Z',
    reviewCompletedUtc:'2026-01-02T10:30:00Z',
    measuredRestoreSeconds:900,approvedRtoSeconds:1800,
    measuredRecoveryPointLagSeconds:30,approvedRpoSeconds:60,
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

test('linked artifact and manifest identities detect misattributed restore claims',()=>{
  const wrongBackup=example();wrongBackup.restoreSourceBackupId='different-backup';
  blocked(wrongBackup,'RESTORE_BACKUP_REFERENCE_MISMATCH');
  const mismatched=example();mismatched.restoredMigrationManifestRef='other-manifest';
  blocked(mismatched,'RESTORED_MANIFEST_MISMATCH');
  const copied=example();copied.restoreId=copied.backupId;
  blocked(copied,'RESTORE_REUSES_BACKUP_ID');
  const dest=example();dest.restoreTargetAlias=dest.targetAlias.toUpperCase();
  blocked(dest,'RESTORE_REUSES_SOURCE_TARGET');
  const samePerson=example();samePerson.independentReviewerId=samePerson.operatorId.toUpperCase();
  blocked(samePerson,'REVIEW_NOT_INDEPENDENT');
});
test('chronology, retention, and recovery numbers refuse contradictory claims',()=>{
  const rollover=example();rollover.restoreFinishedUtc='2026-02-30T10:25:00Z';
  blocked(rollover,'INVALID_UTC_restoreFinishedUtc');
  const expired=example();expired.backupRetentionUntilUtc='2026-01-02T10:12:00Z';
  blocked(expired,'BACKUP_EXPIRES_BEFORE_RESTORE');
  const late=example();late.reviewCompletedUtc='2026-01-02T10:20:00Z';
  blocked(late,'REVIEW_BEFORE_RESTORE_FINISHED');
  const reviewExpired=example();reviewExpired.reviewCompletedUtc='2026-02-02T10:00:00Z';
  blocked(reviewExpired,'REVIEW_AFTER_BACKUP_RETENTION');
  const mismatch=example();mismatch.measuredRestoreSeconds=600;
  blocked(mismatch,'RESTORE_DURATION_METADATA_MISMATCH');
  const exceeds=example();exceeds.approvedRtoSeconds=800;
  blocked(exceeds,'DECLARED_RTO_EXCEEDED');
  const lag=example();lag.approvedRpoSeconds=20;
  blocked(lag,'DECLARED_RPO_EXCEEDED');
  const nan=example();nan.measuredRestoreSeconds=Number.NaN;
  blocked(nan,'INVALID_NUMBER_measuredRestoreSeconds');
});

test('missing flags, placeholder references, and normalized identity collisions fail closed',()=>{
  const stringIsolation=example();stringIsolation.restoreIsolated='true';
  blocked(stringIsolation,'ISOLATION_NOT_CONFIRMED');
  const unknownWriters=example();unknownWriters.productionWritersConnected='false';
  blocked(unknownWriters,'WRITERS_NOT_FENCED');
  const placeholder=example();placeholder.writerFenceEvidenceRef='  PENDING  ';
  blocked(placeholder,'MISSING_writerFenceEvidenceRef');
  const empty=example();empty.restoredMigrationManifestRef='  ';
  blocked(empty,'MISSING_restoredMigrationManifestRef');
  const paddedAlias=example();paddedAlias.restoreTargetAlias='  SYNTHETIC-SOURCE  ';
  blocked(paddedAlias,'RESTORE_REUSES_SOURCE_TARGET');
  const paddedReviewer=example();paddedReviewer.independentReviewerId='  FICTIONAL-OPERATOR  ';
  blocked(paddedReviewer,'REVIEW_NOT_INDEPENDENT');
});
test('invalid recovery thresholds and impossible dates are rejected without granting access',()=>{
  const negativeRto=example();negativeRto.approvedRtoSeconds=-1;
  blocked(negativeRto,'INVALID_NUMBER_approvedRtoSeconds');
  const zeroRestore=example();zeroRestore.measuredRestoreSeconds=0;
  blocked(zeroRestore,'INVALID_NUMBER_measuredRestoreSeconds');
  const infiniteLag=example();infiniteLag.measuredRecoveryPointLagSeconds=Infinity;
  blocked(infiniteLag,'INVALID_NUMBER_measuredRecoveryPointLagSeconds');
  const stringRpo=example();stringRpo.approvedRpoSeconds='60';
  blocked(stringRpo,'INVALID_NUMBER_approvedRpoSeconds');
  const invalidLeap=example();invalidLeap.backupCompletedUtc='2026-02-29T10:00:00Z';
  blocked(invalidLeap,'INVALID_UTC_backupCompletedUtc');
  const noTimezone=example();noTimezone.reviewCompletedUtc='2026-01-02T10:30:00+00:00';
  blocked(noTimezone,'INVALID_UTC_reviewCompletedUtc');
});
test('exact declared RTO/RPO boundary is structurally reviewable but never authorized',()=>{
  const edge=example();
  edge.approvedRtoSeconds=edge.measuredRestoreSeconds;
  edge.approvedRpoSeconds=edge.measuredRecoveryPointLagSeconds;
  const result=review(edge);
  assert.equal(result.structurallyReviewable,true);
  assert.deepEqual(result.blockers,[]);
  assert.equal(result.executionAuthorized,false);
  assert.equal(result.protectedReadAuthorized,false);
});
