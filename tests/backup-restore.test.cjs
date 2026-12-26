const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const {webcrypto:crypto}=require('node:crypto');
const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
const cryptoSource=html.slice(html.indexOf('async function deriveKey('),html.indexOf('async function useDek('));
const restore=html.slice(html.indexOf('function backupObject('),html.indexOf('/* ---------- end authenticated backup restore'));
function harness({failStorage=false,failFiles=false,syncPut=false}={}){
  const saved=new Map([['salt','old salt'],['data','old ciphertext'],['wrap','old key'],['bio','old biometric'],['fail','old counter']]);
  const old=JSON.stringify([...saved]);let files=[{id:'old'}], writes=0, aborted=false;
  const ctx={crypto, enc:new TextEncoder(),dec:new TextDecoder(),b64:x=>Buffer.from(x).toString('base64'),unb64:x=>new Uint8Array(Buffer.from(x,'base64')),
    LS_SALT:'salt',LS_DATA:'data',LS_WRAP:'wrap',LS_BIO:'bio',LS_FAIL:'fail',
    localStorage:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>{if(failStorage&&k==='data'&&v!=='old ciphertext')throw Error('quota');saved.set(k,v);},removeItem:k=>saved.delete(k)},
    idb:async(_mode,fn)=>{let pending=[...files];writes++;const st={clear(){pending=[];},put(f){if(syncPut)throw Error('write');pending.push(f);},transaction:{abort(){aborted=true;}}};fn(st);if(failFiles)throw Error('transaction aborted');files=pending;}
  };
  vm.createContext(ctx);vm.runInContext(cryptoSource+'\n'+restore,ctx);
  return {ctx,saved,old,get files(){return files},get writes(){return writes},get aborted(){return aborted}};
}
async function fixture(h,{legacy=false,reference=true}={}){
  const pin='123456', salt=crypto.getRandomValues(new Uint8Array(16)), kek=await h.ctx.deriveKey(pin,salt);
  const raw=crypto.getRandomValues(new Uint8Array(32)), key=legacy?kek:await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
  const json=x=>new TextEncoder().encode(JSON.stringify(x));
  const data=await h.ctx.aesEnc(key,json({sections:{projects:[]},members:[{name:'Synthetic',docs:[{t:'Test',p:reference?['one']:[]}]}],notes:'Synthetic note'}));
  const file={id:'one',m:await h.ctx.aesEnc(key,json({type:'image/png',name:'synthetic.png'})),...await h.ctx.aesEnc(key,new Uint8Array([1,2,3]))};
  const j={app:'hub',v:legacy?1:2,salt:Buffer.from(salt).toString('base64'),data,files:[file]};
  if(!legacy)j.wrap=await h.ctx.aesEnc(kek,raw);
  return j;
}
function unchanged(h){assert.equal(JSON.stringify([...h.saved]),h.old);assert.deepEqual(h.files,[{id:'old'}]);}
test('current encrypted backup verifies without changing existing vault',async()=>{const h=harness(),j=await fixture(h);assert.equal(await h.ctx.verifyBackup(j,'123456'),j);unchanged(h);assert.equal(h.writes,0);});
test('legacy direct-PIN encrypted backup verifies without migration or writes',async()=>{const h=harness(),j=await fixture(h,{legacy:true});assert.equal(await h.ctx.verifyBackup(j,'123456'),j);unchanged(h);});
test('wrong PIN and invalid ciphertext never mutate vault',async()=>{const h=harness(),j=await fixture(h);await assert.rejects(h.ctx.verifyBackup(j,'654321'));j.data.ct=Buffer.alloc(32).toString('base64');await assert.rejects(h.ctx.verifyBackup(j,'123456'));unchanged(h);assert.equal(h.writes,0);});
test('malformed fake backup matching the former superficial shape is rejected',async()=>{const h=harness();await assert.rejects(h.ctx.verifyBackup({app:'hub',salt:'invalid',data:{iv:'invalid',ct:'invalid'}},'123456'));unchanged(h);});
test('tampered attachment and missing reference are rejected',async()=>{const h=harness(),j=await fixture(h);const bad=structuredClone(j);bad.files[0].ct=Buffer.alloc(32).toString('base64');await assert.rejects(h.ctx.verifyBackup(bad,'123456'));j.files=[];await assert.rejects(h.ctx.verifyBackup(j,'123456'));unchanged(h);});
test('duplicate attachment IDs are rejected',async()=>{const h=harness(),j=await fixture(h);j.files.push({...j.files[0]});await assert.rejects(h.ctx.verifyBackup(j,'123456'));unchanged(h);});
test('valid commit replaces the encrypted vault and all files together',async()=>{const h=harness(),j=await fixture(h);await h.ctx.commitBackup(await h.ctx.verifyBackup(j,'123456'));assert.equal(h.saved.get('data'),JSON.stringify(j.data));assert.equal(h.saved.get('wrap'),JSON.stringify(j.wrap));assert.equal(h.saved.has('bio'),false);assert.equal(h.saved.has('fail'),false);assert.equal(h.files[0].id,'one');assert.equal(h.writes,1);});
test('localStorage quota failure retains previous ciphertext and attachments',async()=>{const h=harness({failStorage:true}),j=await fixture(h);await assert.rejects(h.ctx.commitBackup(await h.ctx.verifyBackup(j,'123456')));unchanged(h);assert.equal(h.writes,0);});
test('failed IndexedDB transaction rolls back previous ciphertext and retains attachments',async()=>{const h=harness({failFiles:true}),j=await fixture(h);await assert.rejects(h.ctx.commitBackup(await h.ctx.verifyBackup(j,'123456')));unchanged(h);});
test('synchronous attachment write failure aborts transaction and restores metadata',async()=>{const h=harness({syncPut:true}),j=await fixture(h);await assert.rejects(h.ctx.commitBackup(await h.ctx.verifyBackup(j,'123456')));unchanged(h);assert.equal(h.aborted,true);});
