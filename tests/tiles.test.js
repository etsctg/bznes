globalThis.window = globalThis; globalThis.UE = require('../js/units-engine.js'); const L = require('../js/ledger.js'); globalThis.Ledger = L; const TL = require('../js/tiles.js');
let pass=0, fail=0; const eq=(n,g,e)=>{ const ok=JSON.stringify(g)===JSON.stringify(e); ok?pass++:fail++; console.log((ok?'PASS ':'FAIL ')+n+(ok?'':`\n  got ${JSON.stringify(g)}\n  exp ${JSON.stringify(e)}`)); };
globalThis.currentUser = {username:'u1', name:'U'};
const inc=n=>({__inc:n});
function mk(){
  const data={}; const key=(c,i)=>c+'/'+i;
  const ref=(c,i)=>({c,i,get:async()=>({exists:key(c,i) in data,data:()=>data[key(c,i)]})});
  const clone=v=>JSON.parse(JSON.stringify(v));
  const upd=(r,v)=>{ const d=data[key(r.c,r.i)]; if(!d) throw new Error('no doc '+key(r.c,r.i)); Object.keys(v).forEach(k=>{ d[k]=(v[k]&&v[k].__inc!=null)?(d[k]||0)+v[k].__inc:v[k]; }); };
  const set=(r,v,o)=>{ if(r.c==='erp_stock_ledger'&&key(r.c,r.i) in data) throw new Error('RULES ledger overwrite'); const cur=data[key(r.c,r.i)]; if(o&&o.merge&&cur){ Object.keys(v).forEach(k=>{ cur[k]=(v[k]&&v[k].__inc!=null)?(cur[k]||0)+v[k].__inc:v[k]; }); } else { const nv={}; Object.keys(v).forEach(k=>{ nv[k]=(v[k]&&v[k].__inc!=null)?v[k].__inc:v[k]; }); data[key(r.c,r.i)]=clone(nv); } };
  const db={data, collection:c=>({doc:i=>ref(c,i), where:(f,op,v)=>({get:async()=>{ const docs=Object.keys(data).filter(k=>k.startsWith(c+'/')&&String(data[k][f])===String(v)).map(k=>({data:()=>data[k]})); return {size:docs.length, forEach:fn=>docs.forEach(fn)}; }})}),
    async runTransaction(fn){ const w=[]; const tx={get:async r=>({exists:key(r.c,r.i) in data,data:()=>data[key(r.c,r.i)]}), set:(r,v,o)=>w.push(()=>set(r,v,o)), update:(r,v)=>w.push(()=>upd(r,v)), delete:r=>w.push(()=>delete data[key(r.c,r.i)])}; const res=await fn(tx); w.forEach(f=>f()); return res; },
    batch(){ const w=[]; return {set:(r,v,o)=>w.push(()=>set(r,v,o)), update:(r,v)=>w.push(()=>upd(r,v)), delete:r=>w.push(()=>delete data[key(r.c,r.i)]), commit:async()=>w.forEach(f=>f())}; }};
  return db;
}
const db = mk(); globalThis.fsDB = db;
const tilePrd = {id:1,name:'Tile 24x24',unit:'পিস',stock:0,buyPrice:0,sellPrice:480,conv:{v:1,type:'tile',dp:0,units:[{name:'বক্স',ratio:4}],tile:{lengthIn:24,widthIn:24,pcsPerBox:4,sftPerPiece:4}}};
db.data['erp_products/1']={...tilePrd};
globalThis.DB = {products:[tilePrd], lots:[], remnants:[], cuttings:[], settings:{}};
const sync=()=>{ DB.products[0].stock = db.data['erp_products/1'].stock; DB.lots = Object.values(db.data).filter(d=>d.id&&String(d.id).startsWith('L:')); DB.remnants = Object.values(db.data).filter(d=>d.id&&String(d.id).startsWith('R-')); };
const LOTA = L.lotId(1,'01','A'), LOTB = L.lotId(1,'02','B');

(async()=>{
  // ক্রয়: লট A/শেড 01 = 10 বক্স (40 পিস) @ ৪০০/পিস; লট B/শেড 02 = 5 বক্স (20 পিস) @ ৪৫০/পিস
  let b = L.erpBatch(db,'P1'); b.update(db.collection('erp_products').doc('1'),{stock:inc(40)}); b.ledgerMove({productId:1,qty:40,type:'purchase',refType:'purchase',refId:'P1',date:'2026-01-01',lot:{shade:'01',batch:'A',cost:400}}); await b.commit();
  b = L.erpBatch(db,'P2'); b.update(db.collection('erp_products').doc('1'),{stock:inc(20)}); b.ledgerMove({productId:1,qty:20,type:'purchase',refType:'purchase',refId:'P2',date:'2026-02-01',lot:{shade:'02',batch:'B',cost:450}}); await b.commit(); sync();
  eq('লট A: 40 পিস, কস্ট ৪০০', [db.data['erp_product_lots/'+LOTA].qty, TL.lotCost(DB.lots.find(l=>l.id===LOTA))], [40,400]);
  eq('লট B: 20 পিস, কস্ট ৪৫০', [db.data['erp_product_lots/'+LOTB].qty, TL.lotCost(DB.lots.find(l=>l.id===LOTB))], [20,450]);
  eq('পণ্যের মোট স্টক 60, লট-ছাড়া 0', [db.data['erp_products/1'].stock, TL.unassigned(DB.products[0])], [60,0]);
  eq('FIFO: ডিফল্ট লট A (পুরনো)', TL.defaultLot(DB.products[0], []).id, LOTA);
  eq('কার্টে শেড 02 থাকলে ডিফল্ট B (একই শেড অগ্রাধিকার)', TL.defaultLot(DB.products[0], [{productId:1,lotId:LOTB,shade:'02'}]).id, LOTB);
  eq('ভিন্ন শেড সতর্কতা শনাক্ত', TL.shadeMismatch(DB.products[0], DB.lots.find(l=>l.id===LOTA), [{productId:1,lotId:LOTB,shade:'02'}]), '02');
  // একই লটে আবার ক্রয় → ওয়েটেড কস্ট
  b = L.erpBatch(db,'P3'); b.update(db.collection('erp_products').doc('1'),{stock:inc(40)}); b.ledgerMove({productId:1,qty:40,type:'purchase',refType:'purchase',refId:'P3',date:'2026-03-01',lot:{shade:'01',batch:'A',cost:440}}); await b.commit(); sync();
  eq('একই লটে ক্রয়: 80 পিস, গড় কস্ট ৪২০, receivedAt অপরিবর্তিত', [db.data['erp_product_lots/'+LOTA].qty, TL.lotCost(DB.lots.find(l=>l.id===LOTA)), db.data['erp_product_lots/'+LOTA].receivedAt], [80,420,'2026-01-01']);
  // টেস্ট ৬: শেড 01 থেকে বিক্রি → শেড 02 অপরিবর্তিত
  b = L.erpBatch(db,'S1'); b.update(db.collection('erp_products').doc('1'),{stock:inc(-9)}); b.ledgerMove({productId:1,qty:-9,type:'sale',refType:'sale',refId:'S1',date:'d',lot:{shade:'01',batch:'A'}}); await b.commit(); sync();
  eq('T6: শেড 01 থেকে ৯ বিক্রি → A=71, B=20 অপরিবর্তিত', [db.data['erp_product_lots/'+LOTA].qty, db.data['erp_product_lots/'+LOTB].qty], [71,20]);
  eq('লটের value ও গড় কস্ট ঠিক (৪২০ বজায়)', [db.data['erp_product_lots/'+LOTA].value, Math.round(db.data['erp_product_lots/'+LOTA].value/db.data['erp_product_lots/'+LOTA].qty*100)/100], [29820,420]);
  eq('লেজারে লট/শেড/ব্যাচ সংরক্ষিত', (e=>[e.lotId,e.shadeId,e.batchId])(Object.values(db.data).find(d=>d.refId==='S1')), [LOTA,'01','A']);
  // লটের বেশি বিক্রি আটকায়, কিছু লেখা হয় না
  b = L.erpBatch(db,'S2'); b.update(db.collection('erp_products').doc('1'),{stock:inc(-25)}); b.ledgerMove({productId:1,qty:-25,type:'sale',refType:'sale',refId:'S2',date:'d',lot:{shade:'02',batch:'B'}});
  let err=null; try{ await b.commit(); }catch(e){ err=e; }
  eq('লট B-তে ২৫ > ২০ আটকায়', [err&&err.code, db.data['erp_product_lots/'+LOTB].qty, db.data['erp_products/1'].stock], ['erp-guard',20,91]);
  // টেস্ট ৩: ২ SFT কেটে বিক্রি
  sync();
  const plan = TL.planCut(DB.products[0], 2, {});
  eq('planCut ২ SFT: ১ পিস, বিক্রি ২, রেমন্যান্ট ২, অপচয় ০', [plan.needsCut, plan.consumedPieces, plan.partialSft, plan.remnantSft, plan.wasteSft], [true,1,2,2,0]);
  const before = db.data['erp_products/1'].stock;
  b = L.erpBatch(db,'S3');
  b.update(db.collection('erp_products').doc('1'),{stock:inc(-1)});
  b.ledgerMove({productId:1,qty:-1,type:'cutting',refType:'sale',refId:'S3',date:'d',lot:{shade:'01',batch:'A'}});
  b.ledgerMove({productId:1,qty:-plan.soldPieceEq,type:'sale',refType:'sale',refId:'S3',date:'d',noStock:true});
  b.ledgerMove({productId:1,qty:plan.remnantPieceEq,type:'remnant-creation',refType:'sale',refId:'S3',date:'d',noStock:true});
  b.set(db.collection('erp_remnants').doc('R-CUT-S3-0'),{id:'R-CUT-S3-0',productId:1,shade:'01',batch:'A',sft:2,remainingSft:2,costPerSft:105,status:'available'});
  b.set(db.collection('erp_cutting').doc('CUT-S3-0'),{id:'CUT-S3-0',pieces:1,soldSft:2,remnantSft:2,wasteSft:0}); await b.commit(); sync();
  eq('T3: পিস-স্টক ঠিক ১ কমল, লট A −১', [before-db.data['erp_products/1'].stock, db.data['erp_product_lots/'+LOTA].qty], [1,70]);
  eq('T3: রেমন্যান্ট ২ SFT আলাদা স্টকে, পূর্ণ স্টকে মেশেনি', [db.data['erp_remnants/R-CUT-S3-0'].remainingSft, db.data['erp_products/1'].stock], [2,90]);
  eq('T3: কাটিং ডক-এ অপচয় আলাদা (০)', db.data['erp_cutting/CUT-S3-0'].wasteSft, 0);
  eq('noStock এন্ট্রির runningBalance নেই, affectsStock=false', (es=>es.map(e=>[e.type,e.affectsStock===false,e.runningBalance]))(Object.values(db.data).filter(d=>d.refId==='S3'&&d.type!=='cutting')).sort(), [['remnant_creation',true,null],['sale',true,null]].sort());
  const rec = await L.reconcile(db,1);
  eq('reconcile: লেজার-নেট = পণ্যের স্টক (noStock বাদ)', rec.diff, 0);
  // রেমন্যান্ট বিক্রি ১.৫ SFT: guard, পিস-স্টক অপরিবর্তিত
  b = L.erpBatch(db,'S4'); b.ledgerMove({productId:1,qty:-1.5/4,type:'remnant-sale',refType:'sale',refId:'S4',date:'d',noStock:true}); b.guard(db.collection('erp_remnants').doc('R-CUT-S3-0'),'remainingSft',-1.5,'রেমন্যান্ট'); await b.commit(); sync();
  eq('রেমন্যান্ট ১.৫ বিক্রি → ০.৫ বাকি; পিস-স্টক অপরিবর্তিত', [db.data['erp_remnants/R-CUT-S3-0'].remainingSft, db.data['erp_products/1'].stock], [0.5,90]);
  b = L.erpBatch(db,'S5'); b.ledgerMove({productId:1,qty:-1,type:'remnant-sale',refType:'sale',refId:'S5',date:'d',noStock:true}); b.guard(db.collection('erp_remnants').doc('R-CUT-S3-0'),'remainingSft',-1,'রেমন্যান্ট');
  err=null; try{ await b.commit(); }catch(e){ err=e; }
  eq('রেমন্যান্টের বেশি বিক্রি আটকায়', [err&&err.code, db.data['erp_remnants/R-CUT-S3-0'].remainingSft], ['erp-guard',0.5]);
  // রেমন্যান্ট সীমা: ৩.৫ SFT → ১ পিস পূর্ণ নয় (৪ SFT পিসে ৩.৫ বিক্রি, বাকি ০.৫ < ১) → অপচয়
  const p2 = TL.planCut(DB.products[0], 3.5, {});
  eq('৩.৫ SFT: অবশিষ্ট ০.৫ < ১ সীমা → রেমন্যান্ট নেই, অপচয় ০.৫', [p2.remnantSft, p2.wasteSft], [0,0.5]);
  const p3 = TL.planCut(DB.products[0], 1.5, {waste:0.2});
  eq('১.৫ SFT + অপচয় ০.২: রেমন্যান্ট ২.৩, অপচয় ০.২', [p3.remnantSft, p3.wasteSft], [2.3,0.2]);
  const p4 = TL.planCut(DB.products[0], 6, {});
  eq('৬ SFT = ১ পূর্ণ পিস + কাটা ২ SFT', [p4.fullPieces, p4.partialSft, p4.remnantSft], [1,2,2]);
  eq('৮ SFT = ২ পূর্ণ পিস, কাটিং নয়', TL.planCut(DB.products[0], 8, {}).needsCut, false);
  DB.settings.remnantMinSft = 2.5; eq('সেটিংসের সীমা ২.৫ হলে ২ SFT অবশিষ্টও অপচয়', TL.planCut(DB.products[0], 2, {}).remnantSft, 0); DB.settings.remnantMinSft = 1;
  // ভয়েড: কাটা বিক্রি বাতিল — পিস ফেরত, রেমন্যান্ট void (অবিক্রীত থাকলেই)
  b = L.erpBatch(db,'S3~v'); b.update(db.collection('erp_products').doc('1'),{stock:inc(1)}); b.ledgerMove({productId:1,qty:1,type:'sale-void',refType:'sale',refId:'S3',date:'d',lot:{shade:'01',batch:'A',cost:420}});
  b.guard(db.collection('erp_remnants').doc('R-CUT-S3-0'),'remainingSft',-2,'রেমন্যান্ট',{status:'void'});
  err=null; try{ await b.commit(); }catch(e){ err=e; }
  eq('আংশিক-বিক্রীত রেমন্যান্ট থাকলে ভয়েড আটকায় (কিছু লেখা হয় না)', [err&&err.code, db.data['erp_products/1'].stock, db.data['erp_remnants/R-CUT-S3-0'].status], ['erp-guard',90,'available']);
  // বিক্রি-ফেরত লটে ফিরে যায়
  b = L.erpBatch(db,'RET1'); b.update(db.collection('erp_products').doc('1'),{stock:inc(2)}); b.ledgerMove({productId:1,qty:2,type:'sale-return',refType:'return',refId:'RET1',date:'d',lot:{shade:'02',batch:'B',cost:450}}); await b.commit(); sync();
  eq('T7: বিক্রয়-ফেরত শেড 02 লটে +২', [db.data['erp_product_lots/'+LOTB].qty, db.data['erp_products/1'].stock], [22,92]);
  // T8 ড্যামেজ ২ পিস লট A থেকে
  b = L.erpBatch(db,'DM1'); b.update(db.collection('erp_products').doc('1'),{stock:inc(-2)}); b.ledgerMove({productId:1,qty:-2,type:'damage',refType:'damage',refId:'DM1',date:'d',lot:{shade:'01',batch:'A'}}); await b.commit(); sync();
  eq('T8: ড্যামেজ ২ → লট A ৬৮, মোট ১৩০', [db.data['erp_product_lots/'+LOTA].qty, db.data['erp_products/1'].stock], [68,90]);
  // ক্রয় মুছলে লট কমে; লট বিক্রি হয়ে গেলে আটকায়
  b = L.erpBatch(db,'P2~v'); b.update(db.collection('erp_products').doc('1'),{stock:inc(-25)}); b.ledgerMove({productId:1,qty:-25,type:'purchase-void',refType:'purchase',refId:'P2',date:'d',lot:{shade:'02',batch:'B',cost:450}});
  err=null; try{ await b.commit(); }catch(e){ err=e; } eq('ক্রয় মুছতে গিয়ে লটের চেয়ে বেশি কমানো আটকায়', err&&err.code, 'erp-guard');
  // অফলাইন পথে লটে লেখা
  const off = L.erpBatch(db,'OFF1',{online:false, increment:inc, localStock:()=>90}); off.update(db.collection('erp_products').doc('1'),{stock:inc(-4)}); off.ledgerMove({productId:1,qty:-4,type:'sale',refType:'sale',refId:'OFF1',date:'d',lot:{shade:'01',batch:'A'}}); await off.commit(); sync();
  eq('অফলাইন: লট A −৪ = ৬৪', db.data['erp_product_lots/'+LOTA].qty, 64);
  console.log(`\n${pass} পাস, ${fail} ফেল`); process.exit(fail?1:0);
})();
