'use strict';
// Pure, offline evidence metadata review. NEVER opens a DB, verifies a real
// backup, authorizes a read, permits a restore, or changes any environment.
const REQUIRED = Object.freeze([
  'targetAlias','sourceCommitSha','migrationManifestRef',
  'backupId','backupCompletedUtc','backupIntegrityRef',
  'backupEncryptionCustodyRef','backupRetentionRef',
  'restoreTargetAlias','restoreId','restoreSourceBackupId',
  'restoredMigrationManifestRef','restoreStartedUtc',
  'restoreFinishedUtc','restoreIntegrityRef','isolationEvidenceRef',
  'tenantLedgerReconciliationRef','recoveryTimingRef',
  'ownerApprovedRtoRpoRef','postSnapshotWritesRef',
  'writerFenceEvidenceRef','independentReviewRef',
  'evidenceRetentionRef','operatorId','independentReviewerId',
  'backupRetentionUntilUtc','reviewCompletedUtc',
]);
function reviewRecoveryEvidencePacket(record){
  const blockers=[];
  if(!record||typeof record!=='object'||Array.isArray(record)){
    return {structurallyReviewable:false,executionAuthorized:false,
      protectedReadAuthorized:false,blockers:['INVALID_PACKET']};
  }
  const badValue=value=>typeof value!=='string'||!value.trim()||
    /^(?:MISSING|UNSET|PENDING|NOT TESTED|NOT VERIFIED|UNKNOWN|TBD|N\/A)$/i.test(value.trim());
  for(const key of REQUIRED){
    if(badValue(record[key]))blockers.push('MISSING_'+key);
  }
  if(!badValue(record.sourceCommitSha)&&
     !/^[0-9a-f]{40}$/.test(record.sourceCommitSha)){
    blockers.push('INVALID_SOURCE_SHA');
  }
  if(!badValue(record.targetAlias)&&
     !badValue(record.restoreTargetAlias)&&
     record.targetAlias.trim().toLowerCase()===record.restoreTargetAlias.trim().toLowerCase()){
    blockers.push('RESTORE_REUSES_SOURCE_TARGET');
  }
  if(!badValue(record.operatorId)&&
     !badValue(record.independentReviewerId)&&
     record.operatorId.trim().toLowerCase()===record.independentReviewerId.trim().toLowerCase()){
    blockers.push('REVIEW_NOT_INDEPENDENT');
  }
  if(!badValue(record.backupId)&&!badValue(record.restoreSourceBackupId)&&
     record.backupId.trim()!==record.restoreSourceBackupId.trim()){
    blockers.push('RESTORE_BACKUP_REFERENCE_MISMATCH');
  }
  if(!badValue(record.migrationManifestRef)&&
     !badValue(record.restoredMigrationManifestRef)&&
     record.migrationManifestRef.trim()!==record.restoredMigrationManifestRef.trim()){
    blockers.push('RESTORED_MANIFEST_MISMATCH');
  }
  if(!badValue(record.backupId)&&!badValue(record.restoreId)&&
     record.backupId.trim()===record.restoreId.trim()){
    blockers.push('RESTORE_REUSES_BACKUP_ID');
  }
  if(record.restoreIsolated!==true){
    blockers.push('ISOLATION_NOT_CONFIRMED');
  }
  if(record.productionWritersConnected!==false){
    blockers.push('WRITERS_NOT_FENCED');
  }
  const utc=(key)=>{
    const v=record[key];
    if(badValue(v)||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(v)||
      !Number.isFinite(Date.parse(v))||
      new Date(v).toISOString().slice(0,19)!==v.slice(0,19)){
      if(!badValue(v))blockers.push('INVALID_UTC_'+key);
      return null;
    }
    return Date.parse(v);
  };
  const backup=utc('backupCompletedUtc');
  const started=utc('restoreStartedUtc');
  const finished=utc('restoreFinishedUtc');
  const retained=utc('backupRetentionUntilUtc');
  const reviewed=utc('reviewCompletedUtc');
  if(backup!==null&&started!==null&&backup>started){
    blockers.push('RESTORE_BEFORE_BACKUP');
  }
  if(started!==null&&finished!==null&&started>=finished){
    blockers.push('INVALID_RESTORE_DURATION');
  }
  if(retained!==null&&finished!==null&&retained<=finished){
    blockers.push('BACKUP_EXPIRES_BEFORE_RESTORE');
  }
  if(reviewed!==null&&finished!==null&&reviewed<finished){
    blockers.push('REVIEW_BEFORE_RESTORE_FINISHED');
  }
  if(reviewed!==null&&retained!==null&&reviewed>=retained){
    blockers.push('REVIEW_AFTER_BACKUP_RETENTION');
  }
  function number(key,allowZero){
    const v=record[key];
    if(typeof v!=='number'||!Number.isFinite(v)||v<0||
       (!allowZero&&v===0)){
      blockers.push('INVALID_NUMBER_'+key);
      return null;
    }
    return v;
  }
  const measured=number('measuredRestoreSeconds',false);
  const limit=number('approvedRtoSeconds',false);
  const lag=number('measuredRecoveryPointLagSeconds',true);
  const rpo=number('approvedRpoSeconds',true);
  if(measured!==null&&started!==null&&finished!==null&&
     Math.abs(measured-(finished-started)/1000)>1){
    blockers.push('RESTORE_DURATION_METADATA_MISMATCH');
  }
  if(measured!==null&&limit!==null&&measured>limit){
    blockers.push('DECLARED_RTO_EXCEEDED');
  }
  if(lag!==null&&rpo!==null&&lag>rpo){
    blockers.push('DECLARED_RPO_EXCEEDED');
  }
  // A complete packet is ONLY ready for independent human source
  // verification; metadata and synthetic references prove nothing.
  return {structurallyReviewable:blockers.length===0,
    executionAuthorized:false,protectedReadAuthorized:false,blockers};
}
module.exports={reviewRecoveryEvidencePacket};
