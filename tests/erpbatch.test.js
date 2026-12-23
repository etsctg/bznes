globalThis.window = globalThis; globalThis.UE = require('../js/units-engine.js'); const L = require('../js/ledger.js');
let pass=0, fail=0; const eq=(n,g,e)=>{ const ok=JSON.stringify(g)===JSON.stringify(e); ok?pass++:fail++; console.log((ok?'PASS ':'FAIL ')+n+(ok?'':`\n  got ${JSON.stringify(g)}\n  exp ${JSON.stringify(e)}`)); };
globalThis.currentUser = {username:'u1', name:'U'};
function mk(){
  const data = {}; const key=(c,i)=>c+'/'+i;
  const ref=(c,i)=>({c,i,get:async()=>({exists:key(c,i) in data,data:()=>data[key(c,i)]})});
  const applyUpd=(r,v)=>{ const d=data[key(r.c,r.i)]; if(!d) throw new Error('no doc '+key(r.c,r.i)); Object.keys(v).forEach(k=>{ d[k]=(v[k]&&v[k].__inc!=null)?(d[k]||0)+v[k].__inc:v[k]; }); };
  const applySet=(r,v)=>{ if(r.c==='erp_stock_ledger'&&key(r.c,r.i) in data) throw new Error('RULES: ledger overwrite'); data[key(r.c,r.i)]=JSON.parse(JSON.stringify(v)); };
  const db = { data, failTx:null, txCount:0,
    collection:c=>({doc:i=>ref(c,i)}),
    async runTransaction(fn){ if(db.failTx){ const e=db.failTx; throw e; } db.txCount++; const w=[]; const tx={ get:async r=>({exists:key(r.c,r.i) in data,data:()=>data[key(r.c,r.i)]}), set:(r,v)=>w.push(()=>applySet(r,v)), update:(r,v)=>w.push(()=>applyUpd(r,v)), delete:r=>w.push(()=>delete data[key(r.c,r.i)]) }; const res=await fn(tx); w.forEach(f=>f()); return res; },
    batch(){ const w=[]; return { set:(r,v)=>w.push(()=>applySet(r,v)), update:(r,v)=>w.push(()=>applyUpd(r,v)), delete:r=>w.push(()=>delete data[key(r.c,r.i)]), commit:async()=>{ const snap=JSON.stringify(data); try{ w.forEach(f=>f()); }catch(e){ Object.keys(data).forEach(k=>delete data[k]); Object.assign(data,JSON.parse(snap)); throw e; } } }; } };
  return db;
}
const inc=n=>({__inc:n});
/* বিদ্যমান saveSale-এর মতোই: স্টক আপডেট + logStockMove */
function sellVoucher(db, opId, saleId, lines, opts){
  const b = L.erpBatch(db, opId, opts);
  lines.forEach(l=>{ b.update(db.collection('erp_products').doc(String(l.pid)), {stock: inc(-l.qty)}); b.ledgerMove({productId:l.pid, qty:-l.qty, type:'sale', refType:'sale', refId:saleId, date:'2026-12-19'}); });
  b.update(db.collection('erp_customers').doc('c1'), {due: inc(100)});
  b.set(db.collection('erp_sales').doc(String(saleId)), {id:saleId, n:lines.length});
  return b;
}
(async()=>{
  let db = mk(); db.data['erp_products/1']={name:'Tile',stock:82}; db.data['erp_products/2']={name:'Basin',stock:10}; db.data['erp_customers/c1']={due:0};
  await sellVoucher(db,'S1','S1',[{pid:1,qty:9}]).commit();
  eq('বিক্রয়: স্টক 73, সেল-ডক আছে, due 100', [db.data['erp_products/1'].stock, !!db.data['erp_sales/S1'], db.data['erp_customers/c1'].due], [73,true,100]);
  const led = Object.values(db.data).filter(d=>d.type==='sale');
  eq('লেজার: ১টি, running balance 73, approx=false, ইউজার', [led.length, led[0].runningBalance, led[0].balanceApprox, led[0].userId], [1,73,false,'u1']);
  // ডাবল-সাবমিট (একই opId)
  const r = await sellVoucher(db,'S1','S1',[{pid:1,qty:9}]).commit();
  eq('একই ভাউচার আবার: স্কিপ, স্টক/due অপরিবর্তিত', [r.skipped, db.data['erp_products/1'].stock, db.data['erp_customers/c1'].due], [true,73,100]);
  // স্টক ছাড়ালে অ্যাটমিক ফেল
  let err=null; try{ await sellVoucher(db,'S2','S2',[{pid:2,qty:3},{pid:1,qty:100}]).commit(); }catch(e){ err=e; }
  eq('ওভারসেল: erp-guard এরর', err && err.code, 'erp-guard');
  eq('ফেল হলে কিছুই লেখা হয়নি (স্টক, সেল, due, লেজার)', [db.data['erp_products/2'].stock, db.data['erp_products/1'].stock, !!db.data['erp_sales/S2'], db.data['erp_customers/c1'].due, Object.values(db.data).filter(d=>d.type==='sale').length], [10,73,false,100,1]);
  // একই ভাউচারে একই পণ্যের দুই লাইন — আলাদা ID
  await sellVoucher(db,'S3','S3',[{pid:2,qty:2},{pid:2,qty:3}]).commit();
  eq('দুই লাইন: স্টক 5, লেজার ২টি আলাদা আইডি', [db.data['erp_products/2'].stock, Object.keys(db.data).filter(k=>k.startsWith('erp_stock_ledger/sale:S3')).length], [5,2]);
  // দুই ডিভাইসের কনকারেন্ট: ক্যাশ-স্টক পুরনো (10) ধরে দুজনেই ৮ বিক্রি
  db.data['erp_products/3']={name:'Fit',stock:10};
  await sellVoucher(db,'D1','D1',[{pid:3,qty:8}]).commit();
  err=null; try{ await sellVoucher(db,'D2','D2',[{pid:3,qty:8}]).commit(); }catch(e){ err=e; }
  eq('কনকারেন্ট দ্বিতীয় বিক্রি আটকায়, স্টক 2 (ঋণাত্মক নয়)', [err&&err.code, db.data['erp_products/3'].stock], ['erp-guard',2]);
  // এডিট: revert + apply, নতুন opId
  const be = L.erpBatch(db,'S1~e1'); 
  be.update(db.collection('erp_products').doc('1'),{stock:inc(+9-4)});
  be.ledgerMove({productId:1,qty:9,type:'sale-edit-revert',refType:'sale',refId:'S1',date:'d'}); be.ledgerMove({productId:1,qty:-4,type:'sale-edit-apply',refType:'sale',refId:'S1',date:'d'});
  await be.commit();
  eq('এডিট: নেট স্টক 78, লেজার ৩টি S1-এর', [db.data['erp_products/1'].stock, Object.keys(db.data).filter(k=>k.startsWith('erp_stock_ledger/')&&k.includes(':S1:')).length], [78,3]);
  eq('revert-এন্ট্রির ধরন void ও stockIn 9', (d=>[d.type,d.stockIn])(Object.values(db.data).find(d=>d.type==='void')), ['void',9]);
  // মুছে ফেলা (void) বিক্রয়ে স্টক ফেরত
  const bv = L.erpBatch(db,'S3~void1'); bv.update(db.collection('erp_products').doc('2'),{stock:inc(5)}); bv.ledgerMove({productId:2,qty:2,type:'sale-void',refType:'sale',refId:'S3',date:'d'}); bv.ledgerMove({productId:2,qty:3,type:'sale-void',refType:'sale',refId:'S3',date:'d'}); bv.delete(db.collection('erp_sales').doc('S3'));
  await bv.commit(); eq('ভয়েড: স্টক 10 ফিরল, সেল মুছল', [db.data['erp_products/2'].stock, !!db.data['erp_sales/S3']], [10,false]);
  // ক্রয়: নতুন পণ্য (ডক নেই) + ক্রয় ফেরত গার্ড
  const bp = L.erpBatch(db,'P1'); bp.set(db.collection('erp_products').doc('9'),{name:'New',stock:20}); bp.ledgerMove({productId:9,qty:20,type:'purchase',refType:'purchase',refId:'P1',date:'d'}); await bp.commit();
  eq('নতুন পণ্যের ক্রয়: লেজার running 20', Object.values(db.data).find(d=>d.type==='purchase').runningBalance, 20);
  const brt = L.erpBatch(db,'R1'); brt.update(db.collection('erp_products').doc('9'),{stock:inc(-50)}); brt.ledgerMove({productId:9,qty:-50,type:'purchase-return',refType:'preturn',refId:'R1',date:'d'});
  err=null; try{ await brt.commit(); }catch(e){ err=e; } eq('ক্রয়-ফেরত স্টকের বেশি আটকায়', err&&err.code, 'erp-guard');
  // নেটওয়ার্ক সমস্যায় অফলাইন পথ
  db.failTx = Object.assign(new Error('unavailable'),{code:'unavailable'});
  await sellVoucher(db,'O1','O1',[{pid:3,qty:1}]).commit();
  const o = Object.values(db.data).find(d=>d.refId==='O1');
  eq('নেটওয়ার্ক-সমস্যায় fallback: স্টক 1, approx=true', [db.data['erp_products/3'].stock, o.balanceApprox], [1,true]);
  db.failTx = null;
  // অফলাইন মোড
  const off = sellVoucher(db,'O2','O2',[{pid:3,qty:1}],{online:false}); await off.commit();
  eq('অফলাইন মোড: স্টক 0', db.data['erp_products/3'].stock, 0);
  // স্টক-মুভ ছাড়া ভাউচার (শুধু টাকা) — আগের মতো, লেজার নেই
  const before = Object.keys(db.data).filter(k=>k.startsWith('erp_stock_ledger')).length;
  const dueBefore = db.data['erp_customers/c1'].due; const bm = L.erpBatch(db,'M1'); bm.update(db.collection('erp_customers').doc('c1'),{due:inc(-50)}); await bm.commit();
  eq('মুভ ছাড়া: due ৫০ কমল, লেজার বাড়েনি', [db.data['erp_customers/c1'].due - dueBefore, Object.keys(db.data).filter(k=>k.startsWith('erp_stock_ledger')).length===before], [-50,true]);
  // দশমিক স্টক (কেজি 0.125)
  db.data['erp_products/5']={name:'Adh',stock:155}; await sellVoucher(db,'K1','K1',[{pid:5,qty:0.125}]).commit();
  eq('0.125 কেজি সঠিক', db.data['erp_products/5'].stock, 154.875);
  console.log(`\n${pass} পাস, ${fail} ফেল`); process.exit(fail?1:0);
})();
