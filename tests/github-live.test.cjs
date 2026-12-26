const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../github-live.js'),'utf8');
const A='a'.repeat(40),B='b'.repeat(40),C='c'.repeat(40),now=Date.parse('2026-12-20T12:00:00Z');
function setup(){
  const c=vm.createContext({Date,URL,AbortController,setTimeout,clearTimeout,console});vm.runInContext(source,c);
  const get=s=>vm.runInContext(s,c);
  return {c,get,config:get('GH_PUBLIC[0]'),state:get('ghStateFactory()'),call:(fn,...args)=>{c.args=args;return get(fn+'(...args)');}};
}
function fixture(url,opts,requests){
  requests.push({url,opts});const u=new URL(url),sha=u.searchParams.get('head_sha');
  let data;
  if(u.pathname.endsWith('/commits'))data=[{sha:A,commit:{message:'<img src=x onerror=evil()>\nsecond line',committer:{date:'2026-12-20T10:00:00Z'}}}];
  else if(u.pathname.endsWith('/pulls'))data=[{number:38,title:'<script>evil()</script>',state:'open',draft:true,head:{sha:B},updated_at:'2026-12-20T10:00:00Z'}];
  else if(u.pathname==='/search/issues')data={total_count:8,incomplete_results:false,items:[{number:12,title:'<b>issue</b>',state:'open'}]};
  else if(u.pathname.endsWith('/actions/runs'))data={workflow_runs:[{id:800,workflow_id:7,head_sha:sha,name:'Test',status:'completed',conclusion:'success',updated_at:'2026-12-20T11:00:00Z'},{id:799,workflow_id:7,head_sha:sha,name:'Test',status:'completed',conclusion:'failure',updated_at:'2026-12-20T10:00:00Z'},{id:801,workflow_id:8,head_sha:C,name:'Other head',status:'completed',conclusion:'failure'}]};
  else throw new Error('Unexpected URL '+url);
  return Promise.resolve({status:200,ok:true,headers:{get:()=>null},json:async()=>data});
}
test('fixed public URLs only; invalid repository and SHA rejected',()=>{
  const t=setup();assert.equal(t.call('ghUrl',t.config,'commit'),'https://api.github.com/repos/talalalshamsi/print3d-calc/commits?per_page=1');assert.throws(()=>t.call('ghUrl',{repo:'evil.test'},'commit'),/invalid/);assert.throws(()=>t.call('ghUrl',t.config,'ci','&evil=true'),/invalid/);assert.equal(t.get('GH_PUBLIC.length'),3);assert.ok(!t.get('JSON.stringify(GH_PUBLIC)').includes('my-home-360'));
});
test('complete public snapshot and separate exact-HEAD CI, safe HTTP options',async()=>{
  const t=setup(),req=[];const x=await t.call('ghRepository',t.config,{fetchImpl:(u,o)=>fixture(u,o,req),clock:()=>now});
  assert.equal(req.length,5);assert.equal(x.commit.sha,A);assert.equal(x.pulls[0].sha,B);assert.equal(x.pulls[0].draft,true);assert.equal(x.issues.count,8);assert.equal(x.ci.state,'success');assert.equal(x.prCI.state,'success');assert.equal(x.ci.runs.length,1);assert.equal(x.at,now);
  assert.ok(req.some(r=>r.url.includes('head_sha='+B)));
  for(const {url,opts} of req){assert.equal(new URL(url).host,'api.github.com');assert.equal(opts.method,'GET');assert.equal(opts.credentials,'omit');assert.equal(opts.cache,'no-store');assert.equal(opts.redirect,'error');assert.equal(opts.referrerPolicy,'no-referrer');assert.equal(Object.keys(opts.headers).length,1);}
});
test('CI rejects unrelated HEAD and identifies running, failures, no run and ambiguous outcomes',()=>{
  const t=setup();const run=(id,sha,status,conclusion)=>({id,head_sha:sha,status,conclusion});
  for(const [runs,expected] of [[[], 'none'],[[run(1,B,'completed','success')],'none'],[[run(1,A,'in_progress',null)],'running'],[[run(1,A,'completed','failure'),run(2,A,'queued',null)],'failure'],[[run(1,A,'completed','cancelled')],'other']])assert.equal(t.call('ghParseCI',{workflow_runs:runs},A).state,expected);
});
test('issue search excludes pull requests and reports incomplete index',()=>{
  const t=setup();const x=t.call('ghParseIssues',{total_count:4,incomplete_results:true,items:[{number:1,state:'open',pull_request:{}},{number:2,title:'real',state:'open'},{number:3,state:'closed'}]});assert.equal(x.incomplete,true);assert.equal(x.items.length,1);assert.equal(x.items[0].number,2);
});
test('HTML escaped, fixed public links and no secret or private repository lookup',async()=>{
  const t=setup(),req=[];const snapshot=await t.call('ghRepository',t.config,{fetchImpl:(u,o)=>fixture(u,o,req),clock:()=>now});const html=t.call('ghRepoCard',t.config,{snapshot,error:null});
  assert.ok(html.includes('&lt;img'));assert.ok(html.includes('&lt;script&gt;'));assert.ok(html.includes('&lt;b&gt;issue'));assert.ok(!html.includes('<script>'));assert.ok(!html.includes('<img'));assert.ok(html.includes('/pull/38'));assert.ok(html.includes('/actions/runs/800'));assert.ok(t.get('ghPanel()').includes('MY HOME 360'));
});
test('automatic and manual refresh cooldowns across all three repositories',async()=>{
  const t=setup(),req=[];let time=now;const opts={fetchImpl:(u,o)=>fixture(u,o,req),clock:()=>time};
  assert.equal((await t.call('ghRefresh',t.state,opts)).started,true);assert.equal(req.length,15);assert.equal(Object.keys(t.state.entries).length,3);
  assert.equal((await t.call('ghRefresh',t.state,opts)).started,false);assert.equal((await t.call('ghRefresh',t.state,{...opts,manual:true})).started,false);
  time+=5*60*1000;assert.equal((await t.call('ghRefresh',t.state,{...opts,manual:true})).started,true);assert.equal(req.length,30);time+=30*60*1000;await t.call('ghRefresh',t.state,opts);assert.equal(req.length,45);
});
test('rate limit stops cycle, retains prior data and applies retry delay',async()=>{
  const t=setup(),req=[];let time=now;const opts={fetchImpl:(u,o)=>fixture(u,o,req),clock:()=>time};await t.call('ghRefresh',t.state,opts);const old=t.state.entries['incira-pro'].snapshot;time+=30*60*1000;let calls=0;
  await t.call('ghRefresh',t.state,{...opts,fetchImpl:async()=>{calls++;return {status:429,headers:{get:k=>k==='retry-after'?'3600':null}}}});
  assert.equal(calls,1);assert.equal(t.state.entries['incira-pro'].snapshot,old);assert.equal(t.state.entries['incira-store'].error,'limited');assert.equal(t.state.blockedUntil,time+3600000);time+=6*60*1000;assert.equal((await t.call('ghRefresh',t.state,{...opts,manual:true})).started,false);assert.ok(t.call('ghRepoCard',t.config,t.state.entries['incira-pro']).includes('آخر بيانات محفوظة'));
});
test('network failures preserve earlier snapshots; 404 and invalid data are distinct',async()=>{
  const t=setup(),req=[];let time=now;const opts={clock:()=>time,fetchImpl:(u,o)=>fixture(u,o,req)};await t.call('ghRefresh',t.state,opts);const old=t.state.entries['incira-pro'].snapshot;
  time+=30*60*1000;await t.call('ghRefresh',t.state,{...opts,fetchImpl:async()=>{throw new Error('offline')}});assert.equal(t.state.entries['incira-pro'].snapshot,old);assert.equal(t.state.entries['incira-pro'].error,'network');
  await assert.rejects(t.call('ghJSON',t.config,'commit',{fetchImpl:async()=>({status:404,ok:false}),clock:()=>time}),/unavailable/);await assert.rejects(t.call('ghJSON',t.config,'commit',{fetchImpl:async()=>({status:200,ok:true,json:async()=>{throw new Error('bad')}}),clock:()=>time}),/invalid/);
});
test('aborted in-flight refresh makes no additional requests or new snapshots',async()=>{
  const t=setup();let calls=0;await t.call('ghRefresh',t.state,{clock:()=>now,fetchImpl:async()=>{calls++;t.state.controller.abort();return {ok:true,status:200,json:async()=>[]}}});assert.equal(calls,1);assert.equal(t.state.entries['incira-pro'].snapshot,null);assert.equal(t.state.busy,false);assert.equal(t.state.controller,null);
});
test('malformed commit message is handled, and missing SHA rejected',()=>{const t=setup();assert.equal(t.call('ghParseCommit',[{sha:A,commit:{message:{}}}]).message,'');assert.throws(()=>t.call('ghParseCommit',[{sha:'bad'}]),/invalid/);});
