const test=require('node:test');
const assert=require('node:assert/strict');
const s=require('../subscriptions.js');
const sub=(fields={})=>({id:'id-a',name:'Example',amount:25,currency:'AED',cycle:'monthly',date:'2026-01-31',status:'active',group:'personal',paid:[],url:'',...fields});
test('monthly recurrence clamps independently and restores original day',()=>assert.deepEqual(s.dates(sub(),'2026-01-01','2026-04-30'),['2026-01-31','2026-02-28','2026-03-31','2026-04-30']));
test('annual leap-day recurrence',()=>assert.deepEqual(s.dates(sub({date:'2024-02-29',cycle:'yearly'}),'2025-01-01','2028-12-31'),['2025-02-28','2026-02-28','2027-02-28','2028-02-29']));
test('weekly recurrence across year',()=>assert.deepEqual(s.dates(sub({date:'2026-12-30',cycle:'weekly'}),'2026-12-01','2027-01-10'),['2026-12-30','2027-01-06']));
test('weekly scans from old anchor and does not invent charges before start',()=>assert.deepEqual(s.dates(sub({date:'2020-01-01',cycle:'weekly'}),'2026-12-01','2026-12-09'),['2026-12-02','2026-12-09']));
test('cancelled subscriptions do not generate future bills',()=>assert.deepEqual(s.dates(sub({status:'stopped'}),'2026-01-01','2027-12-31'),[]));
test('trial renewal is predicted but never charged automatically',()=>assert.deepEqual(s.dates(sub({status:'trial',date:'2026-12-24'}),'2026-12-01','2027-01-31'),['2026-12-24','2027-01-24']));
test('paid flags and separate currencies reflected by month totals',()=>{const e=s.occurrences([s.markPaid(sub({date:'2026-12-01'}),'2026-12-01',true),sub({id:'b',date:'2026-12-25',amount:12,currency:'USD'})],'2026-12-01','2026-12-31');assert.deepEqual(s.totals(e),{AED:{planned:25,paid:25,remaining:0},USD:{planned:12,paid:0,remaining:12}});});
test('validation rejects invalid dates, amounts, cycles and unsafe URLs',()=>{for(const f of [{date:'2026-02-31'},{amount:-1},{cycle:'daily'},{name:''},{url:'javascript:alert(1)'}])assert.throws(()=>s.validate(sub(f)));});
test('calendar exports stable UID, two alerts, safe iCalendar content',()=>{const e=s.occurrences([sub({date:'2026-12-31',name:'X, Y;Z\nBEGIN:VEVENT'})],'2026-12-01','2026-12-31');const text=s.calendar(e,new Date('2026-12-24T00:00:00Z'));assert.match(text,/UID:id-a-20261231@hub-subscriptions/);assert.match(text,/TRIGGER:-P7D/);assert.match(text,/TRIGGER:-P1D/);assert.equal((text.match(/\r\nBEGIN:VEVENT\r\n/g)||[]).length,1);});
test('calendar excludes already marked paid events',()=>{const e=s.occurrences([sub({date:'2026-12-31',paid:['2026-12-31']})],'2026-12-01','2026-12-31');assert.doesNotMatch(s.calendar(e),/BEGIN:VEVENT/);});
test('month boundary helper handles leap years',()=>assert.deepEqual(s.monthBounds(2028,1),['2028-02-01','2028-02-29']));

test('changing cycle preserves recorded payment dates and stopping retains paid history',()=>{const a={...s.markPaid(sub({date:'2026-12-01'}),'2026-12-01',true),date:'2026-12-02',status:'stopped'};const e=s.occurrences([a],'2026-12-01','2026-12-31');assert.equal(e.length,1);assert.equal(e[0].paid,true);assert.equal(s.totals(e).AED.remaining,0);});
test('historical confirmed amount remains unchanged after amount edit',()=>{
  const paid=s.markPaid(sub({date:'2026-01-05'}),'2026-01-05',true);
  const edited={...paid,amount:49};
  const jan=s.occurrences([edited],'2026-01-01','2026-01-31');
  const feb=s.occurrences([edited],'2026-02-01','2026-02-28');
  assert.deepEqual(s.totals(jan),{AED:{planned:25,paid:25,remaining:0}});
  assert.deepEqual(s.totals(feb),{AED:{planned:49,paid:0,remaining:49}});
  assert.equal(jan[0].amount,25);
});
test('historical currency stays AED when future plan is changed to USD',()=>{
  const paid=s.markPaid(sub({date:'2026-01-05'}),'2026-01-05',true);
  const edited={...paid,amount:49,currency:'USD'};
  assert.deepEqual(s.totals(s.occurrences([edited],'2026-01-01','2026-02-28')),{AED:{planned:25,paid:25,remaining:0},USD:{planned:49,paid:0,remaining:49}});
});
test('older date-only payments stay unknown, and undo removes snapshot',()=>{
  const legacy=s.validate(sub({date:'2026-01-05',paid:['2026-01-05']}));
  const edited={...legacy,amount:49,currency:'USD'};
  const legacyEvent=s.occurrences([edited],'2026-01-01','2026-01-31')[0];
  assert.equal(legacyEvent.amount,null);assert.equal(legacyEvent.currency,null);assert.equal(legacyEvent.paid,true);
  assert.deepEqual(s.totals([legacyEvent]),{});
  const undone=s.markPaid(edited,'2026-01-05',false);
  assert.deepEqual(undone.paid,[]);
  assert.equal(undone.paymentDetails['2026-01-05'],undefined);
  const rePaid=s.markPaid(undone,'2026-01-05',true);
  assert.equal(s.occurrences([rePaid],'2026-01-01','2026-01-31')[0].currency,'USD');
  assert.equal(s.occurrences([rePaid],'2026-01-01','2026-01-31')[0].amount,49);
});
