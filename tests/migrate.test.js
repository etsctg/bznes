globalThis.window = globalThis;
globalThis.UE = require('../js/units-engine.js'); globalThis.Ledger = require('../js/ledger.js');
let pass=0, fail=0; const eq=(n,g,e)=>{ const ok=JSON.stringify(g)===JSON.stringify(e); ok?pass++:fail++; console.log((ok?'PASS ':'FAIL ')+n+(ok?'':` got ${JSON.stringify(g)} exp ${JSON.stringify(e)}`)); };
const store = {};  // ledger docs
globalThis.DB = {products:[{id:1,name:'A',stock:82,unit:'পিস',buyPrice:480},{id:2,name:'B',stock:0},{id:3,name:'C',stock:-2},{id:4,name:'D',stock:155,unit:'কেজি',buyPrice:30}]};
const before = JSON.stringify(DB.products);
globalThis.currentUser = {role:'admin', name:'Admin', username:'admin'};
globalThis.todayStr = ()=>'2026-12-19'; globalThis.toast=()=>{}; globalThis.logAudit=()=>{}; globalThis.userErr=e=>e.message;
Object.defineProperty(globalThis,'navigator',{value:{onLine:true},configurable:true}); globalThis.downloadBackup = async()=>{}; globalThis.alert=m=>{globalThis.__a=m}; globalThis.confirm=()=>true;
let marker=null;
store['sale:INV0:1:-:0.S0.1']={id:'sale:INV0:1:-:0.S0.1',productId:'1',refId:'INV0',stockIn:0,stockOut:9,type:'sale'};
globalThis.fsDB = {
  collection:c=>({ get:async()=>{ const docs=Object.entries(store).map(([k,d])=>({data:()=>d, ref:{k}})); return {docs, forEach:fn=>docs.forEach(fn)}; }, doc:i=>({c,i}), where:(f,o,v)=>({get:async()=>{ const docs=Object.entries(store).filter(([k,d])=>d[f]===v).map(([k,d])=>({data:()=>d, ref:{k}})); return {docs, forEach:fn=>docs.forEach(fn)}; }}) }),
  batch:()=>{ const w=[]; return {set:(r,v)=>w.push(()=>{ if(r.c==='erp_stock_ledger'){ if(store[r.i]) throw new Error('exists'); store[r.i]=v; } else marker=v; }), delete:r=>w.push(()=>delete store[r.k]), commit:async()=>w.forEach(f=>f())}; }
};
globalThis.fsDB.collection = (orig=>c=>{ const o=orig(c); const d=o.doc; o.doc=i=>({...d(i), set:async v=>{ marker=v; }, delete:async()=>{ marker=null; }}); return o; })(globalThis.fsDB.collection);
require('../js/migrate-319.js');
(async()=>{
  const pl = await migrate319Plan();
  eq('প্ল্যান: ২টি তৈরি (১ ও ৪), ২ ও ৩ বাদ→ ৩ এ ঋণাত্মক স্টক ধরা', [pl.toCreate.length, pl.zero.length, pl.negative.length], [3,1,1]);
  await migrate319Run();
  console.log('ALERT:', globalThis.__a);
  eq('৩টি মাইগ্রেশন এন্ট্রি + আগের ১টি', Object.keys(store).length, 4);
  eq('পণ্য ১: ওপেনিং = ৮২ − (−৯) = ৯১ (লেজার-নেট স্টকের সমান হবে)', [store['opening:MIG319:1:-:0'].stockIn, store['opening:MIG319:1:-:0'].baseQty], [91,91]);
  eq('পণ্য ৪: ওপেনিং ১৫৫', store['opening:MIG319:4:-:0'].baseQty, 155);
  eq('পণ্য ৩ (স্টক −২): সংশোধনী আউট ২', [store['opening:MIG319:3:-:0'].type, store['opening:MIG319:3:-:0'].stockOut], ['adjustment',2]);
  const net=pid=>Object.values(store).filter(d=>String(d.productId)===pid).reduce((s,d)=>s+(d.stockIn||0)-(d.stockOut||0),0);
  eq('লেজার-নেট = স্টক (১: ৮২, ৪: ১৫৫, ৩: −২)', [net('1'),net('4'),net('3')], [82,155,-2]);
  eq('পণ্যের ডেটা অপরিবর্তিত', JSON.stringify(DB.products), before);
  eq('মার্কার সেট', marker && marker.done, true);
  await migrate319Run();   // আবার চালালে
  eq('পুনরায় চালালে ডুপ্লিকেট নেই', Object.keys(store).length, 4);
  await migrate319Rollback();
  eq('রোলব্যাকে শুধু মাইগ্রেশন-এন্ট্রি মোছা (আগের লেনদেন থাকে)', Object.keys(store).length, 1);
  eq('রোলব্যাকে পণ্য অপরিবর্তিত', JSON.stringify(DB.products), before);
  console.log(`\n${pass} পাস, ${fail} ফেল`); process.exit(fail?1:0);
})();
