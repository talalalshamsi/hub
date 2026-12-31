'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const code=fs.readFileSync(require.resolve('../command-center.js'),'utf8');
function run(body){const c=vm.createContext({URL,Date,crypto:globalThis.crypto});vm.runInContext(code,c);return JSON.parse(JSON.stringify(vm.runInContext(`(()=>{${body}})()`,c)));}
const fixture=`
const d={notes:'PRIVATE-NOTE',members:[{docs:[{t:'PRIVATE-DOC'}]}]};ccMigrate(d);
const p=d.commandCenter.projects['talal-hub'],q=d.commandCenter.projects['my-home'];
const now=Date.now(),wf=(mode='parallel',dependsOn=[],checkpoint='')=>({mode,dependsOn,checkpoint});
const row=(id,extras={})=>({id,title:id,cat:'task',status:'pending',person:'claude',priority:'normal',workflow:wf(),...extras});
d.commandCenter.teamAvailability={claude:{state:'unavailable',at:new Date(now).toISOString()},gemini:{state:'available',at:new Date(now).toISOString()},chatgpt:{state:'available',at:new Date(now-CC_AVAIL_TTL).toISOString()}};
`;
test('unavailable Claude does not block independent Gemini; gates and unknown legacy are distinct',()=>{
 const r=run(`${fixture}p.items.push(row('claude-work'),row('gemini-work',{person:'gemini'}),row('review',{status:'review'}),row('owner',{cat:'decision',person:'talal'}),row('legacy',{workflow:undefined}),row('blocked',{status:'blocked',person:'gemini'}));const before=JSON.stringify(d);const m=ccOpsModel(d,'2026-12-29',ccOpsDefaults());return {states:Object.fromEntries(m.visible.map(i=>[i.id,i.continuity])),counts:m.continuityCounts,unchanged:before===JSON.stringify(d)};`);
 assert.deepEqual(r.states,{'claude-work':'handoff','gemini-work':'ready',review:'gate',owner:'gate',legacy:'classify',blocked:'blocked'});
 assert.deepEqual(r.counts,{ready:1,handoff:1,gate:2,blocked:1,classify:1});assert.equal(r.unchanged,true);
});
test('manual availability expires, future and malformed declarations fail closed, and Muse is one member',()=>{
 const r=run(`${fixture}d.commandCenter.teamAvailability.sara={state:'available',at:new Date(now+1).toISOString()};return [ccAvailability(d,'claude',now),ccAvailability(d,'gemini',now),ccAvailability(d,'chatgpt',now),ccAvailability(d,'sara',now),CC_TEAM,CC_PEOPLE.sara];`);
 assert.deepEqual(r,['unavailable','available','unknown','unknown',['chatgpt','claude','gemini','sara'],'سلطان (Muse)']);
});
test('unfinished or unverified dependency holds only the dependent work; completed evidence releases it',()=>{
 const r=run(`${fixture}const a=row('a',{workflow:wf('parallel',['b']),person:'gemini'}),b=row('b',{status:'pending'}),c=row('c',{person:'gemini'});p.items.push(a,b,c);const before=ccContinuityState(a,p.items,d,now),other=ccContinuityState(c,p.items,d,now);b.status='done';const noEvidence=ccContinuityState(a,p.items,d,now);b.evidence='synthetic proof';return [before,other,noEvidence,ccContinuityState(a,p.items,d,now)];`);assert.deepEqual(r,['blocked','ready','blocked','ready']);
});
test('cyclic, missing, duplicate, and cross-project dependencies fail closed',()=>{
 const r=run(`${fixture}const a=row('a',{workflow:wf('parallel',['b'])}),b=row('b',{workflow:wf('parallel',['a'])});p.items.push(a,b);const cycle=ccDependencies(a,p.items);b.workflow=wf();p.items.push(row('b'));const dup=ccDependencies(a,p.items);p.items=[a];q.items.push(row('b',{status:'done',evidence:'other project proof'}));const cross=ccDependencies(a,p.items);return [cycle,dup,cross];`);for(const x of r)assert.deepEqual(x,{valid:false,complete:false});
});
test('transitive reopened dependency reblocks even if immediate dependency was marked done',()=>{
 const r=run(`${fixture}const a=row('a',{person:'gemini',workflow:wf('parallel',['b'])}),b=row('b',{status:'done',evidence:'proof',workflow:wf('parallel',['c'])}),c=row('c',{status:'done',evidence:'proof'});p.items.push(a,b,c);const first=ccContinuityState(a,p.items,d,now);c.status='pending';return [first,ccContinuityState(a,p.items,d,now)];`);assert.deepEqual(r,['ready','blocked']);
});
test('owner gate dependency cannot be completed on behalf of owner by another member',()=>{
 const r=run(`${fixture}const a=row('a',{person:'gemini',workflow:wf('parallel',['b'])}),b=row('b',{cat:'decision',status:'done',person:'gemini',evidence:'claimed approval',workflow:wf('owner')});p.items.push(a,b);return [ccContinuityState(a,p.items,d,now),ccWorkflowError(b,null,p.items,d,now)];`);assert.equal(r[0],'blocked');assert.match(r[1],/للمالك/);
});
test('handoff requires qualified owner confirmation UI, manually available assignee, pending status and fresh checkpoint',()=>{
 const r=run(`${fixture}const a=row('a',{status:'active',workflow:wf('parallel',[],'old checkpoint')});p.items.push(a);const moved={...a,person:'gemini',status:'pending',workflow:wf('parallel',[],'new checkpoint')};return [ccWorkflowError(moved,a,p.items,d,now),ccWorkflowError({...moved,status:'active'},a,p.items,d,now),ccWorkflowError({...moved,person:'sara'},a,p.items,d,now),ccWorkflowError({...moved,workflow:wf('parallel',[],'old checkpoint')},a,p.items,d,now),ccWorkflowError({...moved,workflow:wf()},a,p.items,d,now)];`);assert.equal(r[0],'');for(const err of r.slice(1))assert.ok(err);
 assert.match(code,/transfer&&!confirmBox/);assert.match(code,/نقل مسؤولية:/);
});
test('review and owner gates cannot be downgraded or reassigned; incomplete dependency prevents active/done',()=>{
 const r=run(`${fixture}const a=row('a',{workflow:wf('review'),status:'review'}),b=row('b',{person:'talal',cat:'decision',workflow:wf('owner')}),c=row('c',{workflow:wf('parallel',['d'])}),dep=row('d');p.items.push(a,b,c,dep);return [ccWorkflowError({...a,workflow:wf()},a,p.items,d,now),ccWorkflowError({...b,person:'gemini'},b,p.items,d,now),ccWorkflowError({...c,status:'active'},c,p.items,d,now),ccWorkflowError({...c,status:'done',evidence:'claimed'},c,p.items,d,now)];`);for(const err of r)assert.ok(err);
});
test('continuity filters keep identical record IDs separate and never read unrelated vault sections',()=>{
 const r=run(`${fixture}p.items.push(row('same',{person:'gemini'}));q.items.push(row('same'));const m=ccOpsModel(d,'2026-12-29',{...ccOpsDefaults(),continuity:'ready'});return m;`);assert.equal(r.visible.length,1);assert.equal(r.visible[0].project,'talal-hub');assert.doesNotMatch(JSON.stringify(r),/PRIVATE-NOTE|PRIVATE-DOC/);
});
test('workflow and availability round-trip through existing migration without altering unrelated storage',()=>{
 const r=run(`${fixture}p.items.push(row('a',{workflow:wf('parallel',[],'synthetic handover')}));const copy=JSON.parse(JSON.stringify(d));ccMigrate(copy);return [copy.commandCenter.projects['talal-hub'].items[0].workflow,copy.commandCenter.teamAvailability.gemini.state,copy.notes,copy.members[0].docs[0].t];`);assert.deepEqual(r,[{mode:'parallel',dependsOn:[],checkpoint:'synthetic handover'},'available','PRIVATE-NOTE','PRIVATE-DOC']);
});
test('unsafe checkpoint and dependency label are escaped in the real form',()=>{
 const r=run(`${fixture}globalThis.esc=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');p.items.push(row('b',{title:'<img src=x onerror=x>'}));return ccWorkflowForm(row('a',{workflow:wf('parallel',['b'],'</textarea><script>x</script>')}),p.items);`);assert.doesNotMatch(r,/<script>|<img /);assert.match(r,/&lt;\/textarea>/);
});

test('an unfinished mandatory gate cannot be removed from a dependent task',()=>{
 const r=run(`${fixture}const gate=row('review',{cat:'test',status:'review',workflow:wf('review')}),a=row('a',{workflow:wf('parallel',['review']),person:'gemini'});p.items.push(a,gate);return ccWorkflowError({...a,workflow:wf(),status:'active'},a,p.items,d,now);`);assert.match(r,/لا يمكن إسقاط/);
});
