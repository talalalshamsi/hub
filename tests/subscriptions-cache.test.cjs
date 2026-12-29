const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function worker() {
  const events = {}, deleted = [], lookedUp = [], written = [], precached = [];
  const cacheNames = ['hub-v8', 'hub-v9-1', 'hub-v9-subscriptions', 'hub-v9-subscriptions-payment-history', 'hub-v9-subscriptions-isolated-cache', 'hub-v9-3', 'hub-v9-4', 'hub-v9-5', 'hub-v9-6', 'hub-v9-7', 'hub-v9-8', 'hub-v9-8-1', 'hub-v9-8-2', 'hub-v10-0-0', 'hub-v10-0-1', 'hub-v10-1-0', 'incira-pro-v54', 'other-cache'];
  const scope = 'https://example.test/hub/';
  const current = {addAll:async reqs=>precached.push(...reqs),match: async request => {lookedUp.push(request); return 'current cached response';}, put: async (...args) => {written.push(args);}};
  const caches = {keys: async () => cacheNames, delete: async name => {deleted.push(name);return true;}, open: async () => current,
    match: async () => 'wrong cache response'};
  const self = {registration:{scope}, addEventListener: (name, listener) => events[name] = listener, clients:{claim:()=>{}}, skipWaiting:()=>{}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../sw.js'), 'utf8'), {self, caches, URL, Request, location:new URL(scope), fetch:async()=>{throw Error('offline');}});
  return {events,deleted,lookedUp,written,precached,scope};
}

test('activating subscriptions worker only removes old Hub caches, never other projects', async () => {
  const w=worker();let pending;
  w.events.activate({waitUntil(p){pending=p;}});
  await pending;
  assert.deepEqual(w.deleted.sort(), ['hub-v8','hub-v9-1','hub-v9-3','hub-v9-4','hub-v9-5','hub-v9-6','hub-v9-7','hub-v9-8','hub-v9-8-1','hub-v9-8-2','hub-v10-0-0','hub-v10-0-1','hub-v9-subscriptions','hub-v9-subscriptions-payment-history','hub-v9-subscriptions-isolated-cache'].sort());
});

test('out-of-scope requests are not intercepted by the Hub worker', () => {
  const w=worker();
  for (const url of ['https://example.test/incira/index.html','https://api.github.com/repos/x']) {
    let intercepted=false;
    w.events.fetch({request:{method:'GET',url,mode:'cors'},respondWith(){intercepted=true;}});
    assert.equal(intercepted,false,url);
  }
});

test('offline asset and navigation lookups use the current Hub cache only', async () => {
  const w=worker();
  for(const mode of ['cors','navigate']){
    let pending;
    const request={method:'GET',url:w.scope+'index.html',mode};
    w.events.fetch({request,respondWith(p){pending=p;}});
    assert.equal(await pending,'current cached response');
  }
  assert.equal(w.lookedUp.length,2);
});

test('every local JS/CSS/manifest URL is release-versioned and precached with reload', async () => {
  const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
  const urls=[...html.matchAll(/<(?:script src|link rel="stylesheet" href|link rel="manifest" href)="([^"]+)"/g)].map(m=>m[1]).filter(u=>!u.startsWith('https:'));
  assert.equal(urls.length,10);
  assert.ok(urls.every(u=>u.endsWith('?v=10.1.0')),JSON.stringify(urls));
  const w=worker();let pending;w.events.install({waitUntil(p){pending=p;}});await pending;
  assert.ok(w.precached.every(r=>r.cache==='reload'));
  for(const url of urls)assert.ok(w.precached.some(r=>r.url===new URL(url,w.scope).href),url);
});
