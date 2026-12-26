const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const {webcrypto:crypto}=require('node:crypto');
const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
const cryptoSource=html.slice(html.indexOf('async function deriveKey('),html.indexOf('async function useDek('));
const restore=html.slice(html.indexOf('const RESTORE_MARKER'),html.indexOf('/* ---------- end authenticated backup restore'));
const gate=html.slice(html.indexOf('let vaultQuiescing'),html.indexOf('/* ---------- end vault write gate'));
function harness({failStorage=false,failFiles=false,syncPut=false,failCleanup=false}={}){
  const saved=new Map([['salt','old salt'],['data','old ciphertext'],['wrap','old key'],['bio','old biometric'],['fail','old counter']]);
  const old=JSON.stringify([...saved]);let files=[{id:'old'}], writes=0, aborted=false, blocked=false;
  const ctx={HubOrganization:require("../hub-organization.js"),crypto, enc:new TextEncoder(),dec:new TextDecoder(),b64:x=>Buffer.from(x).toString('base64'),unb64:x=>new Uint8Array(Buffer.from(x,'base64')),
    LS_SALT:'salt',LS_DATA:'data',LS_WRAP:'wrap',LS_BIO:'bio',LS_FAIL:'fail',
    localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>{if(failStorage&&k==='data'&&v!=='old ciphertext')throw Error('quota');saved.set(k,v);},removeItem:k=>saved.delete(k)},
    lock:()=>{},showVaultUnavailable:()=>{blocked=true;},
    allFiles:async()=>files.filter(f=>f.id!=='__hub_restore_transaction__'),
    idb:async(mode,fn)=>{
      if(mode==='readonly')return fn({get:id=>files.find(f=>f.id===id)});
      let pending=[...files];writes++;
      const st={clear(){pending=[];},put(f){if(syncPut)throw Error('write');pending=pending.filter(x=>x.id!==f.id);pending.push(f);},delete(id){if(failCleanup)throw Error('cleanup');pending=pending.filter(f=>f.id!==id);},transaction:{abort(){aborted=true;}}};
      fn(st);if(failFiles)throw Error('transaction aborted');files=pending;
    }
  };
  vm.createContext(ctx);vm.runInContext(gate+'\n'+cryptoSource+'\n'+restore+'\nvaultLeaseHeld=true;vaultReady=true;',ctx);
  return {ctx,saved,old,get files(){return files},get writes(){return writes},get aborted(){return aborted},get blocked(){return blocked},setFiles:x=>{files=x}};
}
async function fixture(h,{legacy=false,reference=true,noteCards}={}){
  const pin='123456', salt=crypto.getRandomValues(new Uint8Array(16)), kek=await h.ctx.deriveKey(pin,salt);
  const raw=crypto.getRandomValues(new Uint8Array(32)), key=legacy?kek:await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
  const json=x=>new TextEncoder().encode(JSON.stringify(x));
  const data=await h.ctx.aesEnc(key,json({sections:{projects:[]},members:[{name:'Synthetic',docs:[{t:'Test',p:reference?['one']:[]}]}],notes:'Synthetic note',...(noteCards===undefined?{}:{noteCards})}));
  const file={id:'one',m:await h.ctx.aesEnc(key,json({type:'image/png',name:'synthetic.png'})),...await h.ctx.aesEnc(key,new Uint8Array([1,2,3]))};
  const j={app:'hub',v:legacy?1:2,salt:Buffer.from(salt).toString('base64'),data,files:[file]};
  if(!legacy)j.wrap=await h.ctx.aesEnc(kek,raw);
  return j;
}
function unchanged(h){assert.deepEqual(Object.fromEntries(h.saved),Object.fromEntries(JSON.parse(h.old)));assert.deepEqual(h.files,[{id:'old'}]);}
test('current encrypted backup verifies without changing existing vault',async()=>{const h=harness(),j=await fixture(h);assert.equal(await h.ctx.verifyBackup(j,'123456'),j);unchanged(h);assert.equal(h.writes,0);});
test('legacy direct-PIN backup is converted in memory, including every encrypted attachment',async()=>{
  const h=harness(),j=await fixture(h,{legacy:true}),upgraded=await h.ctx.verifyBackup(j,'123456');
  assert.equal(upgraded.v,2);assert.ok(upgraded.wrap);assert.notEqual(upgraded.files[0].ct,j.files[0].ct);unchanged(h);
  const kek=await h.ctx.deriveKey('123456',h.ctx.unb64(upgraded.salt));
  const raw=await h.ctx.aesDec(kek,upgraded.wrap);
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
  assert.deepEqual([...await h.ctx.aesDec(key,upgraded.files[0])],[1,2,3]);
  assert.equal(JSON.parse(new TextDecoder().decode(await h.ctx.aesDec(key,upgraded.files[0].m))).name,'synthetic.png');
  assert.equal(JSON.parse(new TextDecoder().decode(await h.ctx.aesDec(key,upgraded.data))).notes,'Synthetic note');
  await h.ctx.verifyBackup(upgraded,'123456');
});
test('wrong PIN and invalid ciphertext never mutate vault',async()=>{const h=harness(),j=await fixture(h);await assert.rejects(h.ctx.verifyBackup(j,'654321'));j.data.ct=Buffer.alloc(32).toString('base64');await assert.rejects(h.ctx.verifyBackup(j,'123456'));unchanged(h);assert.equal(h.writes,0);});
test('malformed fake backup matching the former superficial shape is rejected',async()=>{const h=harness();await assert.rejects(h.ctx.verifyBackup({app:'hub',salt:'invalid',data:{iv:'invalid',ct:'invalid'}},'123456'));unchanged(h);});
test('tampered attachment and missing reference are rejected',async()=>{const h=harness(),j=await fixture(h);const bad=structuredClone(j);bad.files[0].ct=Buffer.alloc(32).toString('base64');await assert.rejects(h.ctx.verifyBackup(bad,'123456'));j.files=[];await assert.rejects(h.ctx.verifyBackup(j,'123456'));unchanged(h);});
test('duplicate attachment IDs are rejected',async()=>{const h=harness(),j=await fixture(h);j.files.push({...j.files[0]});await assert.rejects(h.ctx.verifyBackup(j,'123456'));unchanged(h);});
test('valid commit replaces the encrypted vault and all files together',async()=>{const h=harness(),j=await fixture(h);await h.ctx.commitBackup(await h.ctx.verifyBackup(j,'123456'));assert.equal(h.saved.get('data'),JSON.stringify(j.data));assert.equal(h.saved.get('wrap'),JSON.stringify(j.wrap));assert.equal(h.saved.has('bio'),false);assert.equal(h.saved.has('fail'),false);assert.equal(h.files[0].id,'one');assert.equal(h.writes,2);});
test('localStorage quota failure rolls back ciphertext and attachments',async()=>{const h=harness({failStorage:true}),j=await fixture(h);await assert.rejects(h.ctx.commitBackup(await h.ctx.verifyBackup(j,'123456')));unchanged(h);assert.equal(h.writes,2);});
test('failed IndexedDB transaction rolls back previous ciphertext and retains attachments',async()=>{const h=harness({failFiles:true}),j=await fixture(h);await assert.rejects(h.ctx.commitBackup(await h.ctx.verifyBackup(j,'123456')));unchanged(h);});
test('synchronous attachment write failure aborts transaction and restores metadata',async()=>{const h=harness({syncPut:true}),j=await fixture(h);await assert.rejects(h.ctx.commitBackup(await h.ctx.verifyBackup(j,'123456')));unchanged(h);assert.equal(h.aborted,true);});

const markerId='__hub_restore_transaction__';
function interrupted(h,j,{partial=false}={}){
  const previous=Object.fromEntries(h.saved);
  const target={salt:j.salt,data:JSON.stringify(j.data),wrap:JSON.stringify(j.wrap),bio:null,fail:null};
  const marker={id:markerId,version:1,previous,target,previousFiles:[{id:'old'}]};
  h.setFiles([...j.files,marker]);
  if(partial)h.saved.set('salt',target.salt);
  return marker;
}
test('interruption after atomic file replacement is recovered before unlock',async()=>{
  const h=harness(),j=await fixture(h);
  interrupted(h,j);await h.ctx.recoverPendingRestore();
  assert.equal(h.saved.get('data'),JSON.stringify(j.data));assert.equal(h.saved.get('wrap'),JSON.stringify(j.wrap));
  assert.deepEqual(h.files.map(f=>f.id),['one']);await h.ctx.recoverPendingRestore();assert.deepEqual(h.files.map(f=>f.id),['one']);
});
test('interruption during localStorage mirror is replayed without mixing vaults',async()=>{
  const h=harness(),j=await fixture(h);interrupted(h,j,{partial:true});
  await h.ctx.recoverPendingRestore();assert.equal(h.saved.get('data'),JSON.stringify(j.data));
  assert.equal(h.saved.get('salt'),j.salt);assert.deepEqual(h.files.map(f=>f.id),['one']);
});
test('recovery rolls back files and metadata if target storage cannot be written',async()=>{
  const h=harness({failStorage:true}),j=await fixture(h);interrupted(h,j,{partial:true});
  await h.ctx.recoverPendingRestore();unchanged(h);
});
test('failed cleanup retains recovery marker and blocks new writes',async()=>{
  const h=harness({failCleanup:true}),j=await fixture(h);await h.ctx.commitBackup(await h.ctx.verifyBackup(j,'123456'));
  assert.equal(h.saved.get('data'),JSON.stringify(j.data));assert.ok(h.files.some(f=>f.id===markerId));assert.equal(h.blocked,true);
  await assert.rejects(h.ctx.vaultWrite(()=>{throw Error('must not run');}));
});
test('restore without exclusive vault lease is rejected before any write',async()=>{
  const h=harness(),j=await fixture(h);vm.runInContext('vaultLeaseHeld=false',h.ctx);
  await assert.rejects(h.ctx.commitBackup(j));unchanged(h);assert.equal(h.writes,0);
});
test('restore drains writes already running and rejects new mutations during restore',async()=>{
  const h=harness(),j=await fixture(h);let release;const wait=new Promise(r=>release=r);
  const running=h.ctx.vaultWrite(async()=>{await wait;h.saved.set('data','pending edit');});
  const pending=h.ctx.commitBackup(j);await Promise.resolve();
  await assert.rejects(h.ctx.vaultWrite(()=>{throw Error('must not run');}));
  assert.equal(h.writes,0);release();await running;await pending;assert.equal(h.saved.get('data'),JSON.stringify(j.data));
});
test('reserved recovery marker ID cannot enter a user backup',async()=>{
  const h=harness(),j=await fixture(h,{reference:false});j.files[0].id=markerId;
  await assert.rejects(h.ctx.verifyBackup(j,'123456'));unchanged(h);
});

test('structured notes are authenticated and duplicate or malformed note IDs reject before mutation',async()=>{
  const h=harness();
  const n={id:'fixture-note',title:'Synthetic',body:'Body',category:'work',updatedAt:42};
  const good=await fixture(h,{noteCards:[n]});assert.equal(await h.ctx.verifyBackup(good,'123456'),good);
  for(const noteCards of [[n,n],[{...n,category:'bogus'}],{not:'array'}]){
    const bad=await fixture(h,{noteCards});await assert.rejects(h.ctx.verifyBackup(bad,'123456'),/invalid notes/);unchanged(h);
  }
  assert.equal(h.writes,0);
});
