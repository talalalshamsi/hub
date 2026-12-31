// Owner-side encrypted evidence files; no live-import or replay endpoint.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { open, readFile, stat } from 'node:fs/promises';
import { ID } from './queue.mjs';

const FORMAT='team-relay-evidence-encrypted-v1';
const MAX=3_000_000;
const HEX_KEY=/^[a-f0-9]{64}$/;
const FAIL='Invalid evidence file or encryption key';
function keyBytes(hex) {
  if(typeof hex!=='string'||!HEX_KEY.test(hex)) throw new Error(FAIL);
  return Buffer.from(hex,'hex');
}
function cleanRecord(record, project) {
  if (!record || typeof project!=='string'||!ID.test(project) || record.project!==project ||
      !['team-relay-recovery-v1','team-relay-archive-v1'].includes(record.format) ||
      !Array.isArray(record.tasks)||!Array.isArray(record.events)||!Array.isArray(record.receipts) ||
      record.tasks.some(t=>!t||typeof t!=='object'||Object.hasOwn(t,'lease')) ||
      record.receipts.some(r=>!r||typeof r!=='object'||Object.hasOwn(r,'lease'))) throw new Error(FAIL);
  return record;
}
export function encryptEvidence(record,project,hexKey) {
  cleanRecord(record,project);
  const plaintext=Buffer.from(JSON.stringify(record),'utf8');
  if(plaintext.length>MAX) throw new Error(FAIL);
  const iv=randomBytes(12),key=keyBytes(hexKey);
  try {
    const cipher=createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(Buffer.from(FORMAT+'\n'+project,'utf8'));
    const ciphertext=Buffer.concat([cipher.update(plaintext),cipher.final()]);
    // The project name is not written in the outer envelope; caller supplies it for decryption.
    return JSON.stringify({format:FORMAT,iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ciphertext:ciphertext.toString('base64')});
  } finally { key.fill(0); plaintext.fill(0); }
}
export function decryptEvidence(file,project,hexKey) {
  try {
    if(typeof file!=='string'||file.length>MAX*2||typeof project!=='string'||!ID.test(project)) throw new Error(FAIL);
    const envelope=JSON.parse(file);
    if(envelope.format!==FORMAT || Object.keys(envelope).length!==4 ||
        typeof envelope.iv!=='string'||typeof envelope.tag!=='string'||typeof envelope.ciphertext!=='string') throw new Error(FAIL);
    const iv=Buffer.from(envelope.iv,'base64'),tag=Buffer.from(envelope.tag,'base64'),ct=Buffer.from(envelope.ciphertext,'base64');
    if(iv.length!==12||tag.length!==16||ct.length>MAX||iv.toString('base64')!==envelope.iv||
        tag.toString('base64')!==envelope.tag||ct.toString('base64')!==envelope.ciphertext) throw new Error(FAIL);
    const key=keyBytes(hexKey);
    let plaintext;
    try {
      const cipher=createDecipheriv('aes-256-gcm',key,iv);
      cipher.setAAD(Buffer.from(FORMAT+'\n'+project,'utf8')); cipher.setAuthTag(tag);
      plaintext=Buffer.concat([cipher.update(ct),cipher.final()]);
      return cleanRecord(JSON.parse(plaintext.toString('utf8')),project);
    }finally{key.fill(0);plaintext?.fill(0);}
  }catch{throw new Error(FAIL);}
}
export async function writeEvidence(path,record,project,key) {
  const file=encryptEvidence(record,project,key);
  // Never overwrite a prior backup. Private permissions on Unix; use a restricted directory on all OSs.
  const handle=await open(path,'wx',0o600);
  try{await handle.writeFile(file,'utf8');await handle.sync();}finally{await handle.close();}
}
export async function readEvidence(path,project,key) {
  const info=await stat(path);
  if(!info.isFile()||info.size>MAX*2) throw new Error(FAIL);
  return decryptEvidence(await readFile(path,'utf8'),project,key);
}
export function recoveryReport(record,project) {
  cleanRecord(record,project);
  return {project,format:record.format,revision:record.revision??record.sourceRevision,
    taskCount:record.tasks.length,eventCount:record.events.length,receiptCount:record.receipts.length,
    // Evidence only. Every nonterminal task requires reconciliation, including queued tasks.
    reconcile:record.tasks.filter(t=>t.state!=='done').map(t=>({id:t.id,state:t.state,reference:t.reference,previousHolder:t.previousHolder??t.holder??null,checkpoint:t.lastCheckpoint??null})),
    completed:record.tasks.filter(t=>t.state==='done').map(t=>({id:t.id,result:t.result})),
    archivedBatches:record.archives?.map(a=>a.batchId)??[],liveImport:false};
}
