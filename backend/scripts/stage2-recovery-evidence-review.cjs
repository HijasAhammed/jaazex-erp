'use strict';
// Pure, offline evidence metadata review. NEVER opens a DB, verifies a real
// backup, authorizes a read, permits a restore, or changes any environment.
const REQUIRED = Object.freeze([
  'targetAlias','sourceCommitSha','migrationManifestRef',
  'backupId','backupCompletedUtc','backupIntegrityRef',
  'backupEncryptionCustodyRef','backupRetentionRef',
  'restoreTargetAlias','restoreId','restoreStartedUtc',
  'restoreFinishedUtc','restoreIntegrityRef','isolationEvidenceRef',
  'tenantLedgerReconciliationRef','recoveryTimingRef',
  'ownerApprovedRtoRpoRef','postSnapshotWritesRef',
  'writerFenceEvidenceRef','independentReviewRef',
  'evidenceRetentionRef','operatorId','independentReviewerId',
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
     record.targetAlias.trim()===record.restoreTargetAlias.trim()){
    blockers.push('RESTORE_REUSES_SOURCE_TARGET');
  }
  if(!badValue(record.operatorId)&&
     !badValue(record.independentReviewerId)&&
     record.operatorId.trim()===record.independentReviewerId.trim()){
    blockers.push('REVIEW_NOT_INDEPENDENT');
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
      !Number.isFinite(Date.parse(v))){
      if(!badValue(v))blockers.push('INVALID_UTC_'+key);
      return null;
    }
    return Date.parse(v);
  };
  const backup=utc('backupCompletedUtc');
  const started=utc('restoreStartedUtc');
  const finished=utc('restoreFinishedUtc');
  if(backup!==null&&started!==null&&backup>started){
    blockers.push('RESTORE_BEFORE_BACKUP');
  }
  if(started!==null&&finished!==null&&started>=finished){
    blockers.push('INVALID_RESTORE_DURATION');
  }
  // A complete packet is ONLY ready for independent human source
  // verification; metadata and synthetic references prove nothing.
  return {structurallyReviewable:blockers.length===0,
    executionAuthorized:false,protectedReadAuthorized:false,blockers};
}
module.exports={reviewRecoveryEvidencePacket};
