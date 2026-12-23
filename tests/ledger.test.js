globalThis.UE = require('../js/units-engine.js');
const L = require('../js/ledger.js');
let pass=0, fail=0;
function eq(n,g,e){ const ok=JSON.stringify(g)===JSON.stringify(e); ok?pass++:fail++; console.log((ok?'PASS ':'FAIL ')+n+(ok?'':`\n  got ${JSON.stringify(g)}\n  exp ${JSON.stringify(e)}`)); }

/* ছোট ইন-মেমরি Firestore মক (transaction, batch, increment, Rules-সদৃশ: ledger update/delete নিষিদ্ধ) */
function mockDb(){
  const data = {};
  const key=(c,i)=>c+'/'+i;
  const ref=(c,i)=>({c,i,id:i,get:async()=>({exists:key(c,i) in data, data:()=>data[key(c,i)]})});
  const db = {
    data,
    collection:c=>({ doc:i=>ref(c,i), where:(f,op,v)=>({ get:async()=>{ const docs=Object.keys(data).filter(k=>k.startsWith(c+'/')&&data[k][f]===v).map(k=>({data:()=>data[k]})); return {size:docs.length, forEach:fn=>docs.forEach(fn)}; } }) }),
    async runTransaction(fn){
      const writes=[]; const tx={
        get:async r=>({exists:key(r.c,r.i) in data, data:()=>data[key(r.c,r.i)]}),
        set:(r,v)=>{ if(r.c==='erp_stock_ledger' && key(r.c,r.i) in data) throw new Error('RULES: ledger overwrite denied'); writes.push(()=>data[key(r.c,r.i)]=v); },
        update:(r,v)=>writes.push(()=>Object.assign(data[key(r.c,r.i)],v))};
      const res = await fn(tx); writes.forEach(w=>w()); return res; },
    batch(){ const w=[]; return { set:(r,v)=>w.push(()=>{ if(r.c==='erp_stock_ledger'&&key(r.c,r.i) in data) throw new Error('RULES: ledger overwrite denied'); data[key(r.c,r.i)]=v;}),
      update:(r,v)=>w.push(()=>{ const d=data[key(r.c,r.i)]; Object.keys(v).forEach(k=>{ d[k] = (v[k]&&v[k].__inc!=null) ? (d[k]||0)+v[k].__inc : v[k]; }); }),
      commit:async()=>{ /* অ্যাটমিক: আগে সব চেক */ const snapshot=JSON.stringify(data); try{ w.forEach(f=>f()); }catch(e){ Object.keys(data).forEach(k=>delete data[k]); Object.assign(data, JSON.parse(snapshot)); throw e; } } }; }
  };
  return db;
}
const inc = n => ({__inc:n});

(async()=>{
  const db = mockDb();
  db.data['erp_products/1'] = {id:1, name:'Tile 24x24', stock:0};
  const E = (o)=>L.buildEntry({date:'2026-12-19', dp:0, ...o}, 'u1');

  // টাইলস ক্রয় 82 পিস
  let r = await L.post(db, [E({type:'purchase', refId:'PUR1', productId:1, baseQty:82, unitCost:480})]);
  eq('ক্রয়: পোস্টেড ১, ব্যালেন্স 82', [r.posted.length, db.data['erp_products/1'].stock], [1,82]);
  // একই লেনদেন আবার (ডাবল-ক্লিক / রিট্রাই) — স্কিপ হবে
  r = await L.post(db, [E({type:'purchase', refId:'PUR1', productId:1, baseQty:82, unitCost:480})]);
  eq('ডুপ্লিকেট ক্রয়: স্কিপ, স্টক অপরিবর্তিত', [r.posted.length, r.skipped.length, db.data['erp_products/1'].stock], [0,1,82]);
  // বিক্রি 9
  r = await L.post(db, [E({type:'sale', refId:'INV1', productId:1, baseQty:9, unitCost:480})]);
  eq('বিক্রয় 9 → 73', db.data['erp_products/1'].stock, 73);
  eq('running balance সংরক্ষিত', db.data['erp_stock_ledger/'+L.ledgerId('sale','INV1',1)].runningBalance, 73);
  // বিক্রয়ে ডুপ্লিকেট
  await L.post(db, [E({type:'sale', refId:'INV1', productId:1, baseQty:9})]);
  eq('ডুপ্লিকেট বিক্রয়ে ডাবল-ডিডাক্ট নেই', db.data['erp_products/1'].stock, 73);
  // নেগেটিভ-গার্ড
  let err=null; try{ await L.post(db, [E({type:'sale', refId:'INV2', productId:1, baseQty:100})]); }catch(e){ err=e.message; }
  eq('স্টকের বেশি বিক্রি আটকায়', !!err && err.includes('স্টক অপর্যাপ্ত'), true);
  eq('ব্যর্থ লেনদেনে স্টক/লেজার অপরিবর্তিত', [db.data['erp_products/1'].stock, !!db.data['erp_stock_ledger/'+L.ledgerId('sale','INV2',1)]], [73,false]);
  // একই ব্যাচে ২ লাইন — দ্বিতীয় লাইন মোট ছাড়ালে পুরোটাই ফেল
  err=null; try{ await L.post(db, [E({type:'sale', refId:'INV3', productId:1, baseQty:60, seq:1}), E({type:'sale', refId:'INV3', productId:1, baseQty:20, seq:2})]); }catch(e){ err=e.message; }
  eq('একই ভাউচারের মোট স্টক ছাড়ালে অ্যাটমিক ফেল', [!!err, db.data['erp_products/1'].stock], [true,73]);
  // ড্যামেজ 2 পিস
  await L.post(db, [E({type:'damage', refId:'DMG1', productId:1, baseQty:2})]);
  eq('ড্যামেজ 2 → 71', db.data['erp_products/1'].stock, 71);
  // বিক্রয় ফেরত
  await L.post(db, [E({type:'sale_return', refId:'RET1', productId:1, baseQty:1})]);
  eq('বিক্রয় ফেরত +1 → 72', db.data['erp_products/1'].stock, 72);
  // পুনর্মিলন
  const rec = await L.reconcile(db, 1);
  eq('reconcile: লেজার = পণ্যের স্টক', [rec.ledgerNet, rec.productStock, rec.diff, rec.entries], [72,72,0,4]);
  // adjustment-এ direction বাধ্যতামূলক
  err=null; try{ E({type:'adjustment', refId:'ADJ1', productId:1, baseQty:3}); }catch(e){ err=e.message; }
  eq('adjustment-এ direction না দিলে ত্রুটি', !!err, true);
  await L.post(db, [E({type:'adjustment', refId:'ADJ1', productId:1, baseQty:3, direction:'in'})]);
  eq('adjustment in +3 → 75', db.data['erp_products/1'].stock, 75);
  // ভুল ইনপুট
  err=null; try{ E({type:'sale', refId:'X', productId:1, baseQty:0}); }catch(e){ err=e.message; }
  eq('শূন্য পরিমাণ প্রত্যাখ্যাত', !!err, true);
  // অফলাইন পথ: একই ID আবার সিঙ্ক হলে ব্যর্থ (Rules-সদৃশ) এবং স্টক বদলায় না
  const off = {online:false, increment:inc, localStock:()=>db.data['erp_products/1'].stock};
  await L.post(db, [E({type:'sale', refId:'INV9', productId:1, baseQty:5})], off);
  eq('অফলাইন বিক্রয় 5 → 70', db.data['erp_products/1'].stock, 70);
  err=null; try{ await L.post(db, [E({type:'sale', refId:'INV9', productId:1, baseQty:5})], off); }catch(e){ err=e.message; }
  eq('অফলাইন ডুপ্লিকেট ব্লকড, স্টক 70-ই', [!!err, db.data['erp_products/1'].stock], [true,70]);
  eq('অফলাইন entry-তে approx চিহ্ন', db.data['erp_stock_ledger/'+L.ledgerId('sale','INV9',1)].balanceApprox, true);
  // দশমিক পরিমাণ (কেজি)
  db.data['erp_products/2'] = {id:2, name:'Adhesive', stock:200};
  await L.post(db, [E({type:'sale', refId:'INV10', productId:2, baseQty:45, dp:3})]);
  eq('অ্যাডহেসিভ 200-45 = 155', db.data['erp_products/2'].stock, 155);
  console.log(`\n${pass} পাস, ${fail} ফেল`); process.exit(fail?1:0);
})();
