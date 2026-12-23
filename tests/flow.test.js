const {JSDOM} = require('jsdom'); const fs = require('fs');
const dom = new JSDOM(`<body><input id="sf_customer" value="1"><input id="sf_date" value="2026-12-19"><input id="sf_paid" value="0"><input id="sf_discPct" value="0"><input id="sf_discAmt" value="0">
<input id="pf2_supplier" value="1"><input id="pf2_date" value="2026-12-19"><input id="pf2_paid" value="0"><input id="pf2_discAmt" value="0"></body>`, {runScripts:'outside-only'});
const w = dom.window; let pass=0, fail=0; const eq=(n,g,e)=>{ const ok=JSON.stringify(g)===JSON.stringify(e); ok?pass++:fail++; console.log((ok?'PASS ':'FAIL ')+n+(ok?'':`\n  got ${JSON.stringify(g)}\n  exp ${JSON.stringify(e)}`)); };
// ---- মক Firestore (transaction, batch, increment sentinel) ----
const data={}; const key=(c,i)=>c+'/'+i; let autoId=0; const clone=v=>JSON.parse(JSON.stringify(v));
const ref=(c,i)=>{ i = i==null ? 'auto'+(++autoId) : String(i); return {c,i,get:async()=>({exists:key(c,i) in data,data:()=>data[key(c,i)]})}; };
const upd=(r,v)=>{ const d=data[key(r.c,r.i)]; if(!d) throw new Error('no doc '+key(r.c,r.i)); Object.keys(v).forEach(k=>{ d[k]=(v[k]&&v[k].__inc!=null)?(d[k]||0)+v[k].__inc:v[k]; }); };
const set=(r,v,o)=>{ if(r.c==='erp_stock_ledger'&&key(r.c,r.i) in data) throw new Error('RULES overwrite'); const cur=data[key(r.c,r.i)]; if(o&&o.merge&&cur){ Object.keys(v).forEach(k=>{ cur[k]=(v[k]&&v[k].__inc!=null)?(cur[k]||0)+v[k].__inc:v[k]; }); } else { const nv={}; Object.keys(v).forEach(k=>{ nv[k]=(v[k]&&v[k].__inc!=null)?v[k].__inc:v[k]; }); data[key(r.c,r.i)]=clone(nv); } };
const fsDB={ collection:c=>({doc:i=>ref(c,i), where:(f,op,v)=>({get:async()=>{ const docs=Object.keys(data).filter(k=>k.startsWith(c+'/')&&String(data[k][f])===String(v)).map(k=>({data:()=>data[k]})); return {size:docs.length, forEach:fn=>docs.forEach(fn)}; }})}),
  async runTransaction(fn){ const wr=[]; const tx={get:async r=>({exists:key(r.c,r.i) in data,data:()=>data[key(r.c,r.i)]}), set:(r,v,o)=>wr.push(()=>set(r,v,o)), update:(r,v)=>wr.push(()=>upd(r,v)), delete:r=>wr.push(()=>delete data[key(r.c,r.i)])}; const res=await fn(tx); wr.forEach(f=>f()); return res; },
  batch(){ const wr=[]; return {set:(r,v,o)=>wr.push(()=>set(r,v,o)), update:(r,v)=>wr.push(()=>upd(r,v)), delete:r=>wr.push(()=>delete data[key(r.c,r.i)]), commit:async()=>wr.forEach(f=>f())}; } };
w.fsDB = fsDB; w.__pending=[];
w.eval(`
 globalThis.esc=s=>String(s==null?'':s); globalThis.money=x=>String(Math.round(x*100)/100); globalThis.r2=x=>Math.round(x*100)/100;
 globalThis.can=()=>true; globalThis.hasAccess=()=>true; globalThis.toast=()=>{}; globalThis.hintIc=()=>''; globalThis.alert=m=>{ globalThis.__alert=m; };
 globalThis.confirm=()=>true; globalThis.closeModal=()=>{}; globalThis.logAudit=()=>{}; globalThis.refNo=(a,b)=>a+b; globalThis.todayStr=()=>'2026-12-19';
 let _g=0; globalThis.genId=()=>(++_g)+1000; globalThis.currentUser={username:'u1',name:'U',role:'admin'};
 globalThis.readPayMethod=()=>({}); globalThis.applyStatsDelta=()=>{}; globalThis.entryFlush=()=>true;
 globalThis._inc=n=>({__inc:Math.round(n*100)/100}); globalThis._incQ=n=>({__inc:UE.round(n,4)});
 globalThis.fireWrite=(p)=>{ __pending.push(p); return p; };
 globalThis.saleCart=[]; globalThis.purchaseCart=[]; globalThis.editingSaleId=null; globalThis.editingPurchaseId=null; globalThis.currentSalesRows=()=>DB.sales; globalThis.currentPurchaseRows=()=>DB.purchases;
 globalThis.DB={settings:{},customers:[{id:1,name:'C',due:0}],suppliers:[{id:1,name:'S',due:0}],sales:[],purchases:[],lots:[],remnants:[],cuttings:[],
  products:[{id:1,name:'Tile 24x24',unit:'পিস',stock:0,lowStock:5,buyPrice:0,sellPrice:480,altUnit:'বক্স',factor:4,conv:{v:1,type:'tile',dp:0,units:[{name:'বক্স',ratio:4}],tile:{lengthIn:24,widthIn:24,pcsPerBox:4,sftPerPiece:4}}}]};
 globalThis.salePriceOf=(l,p)=> l.price!=null ? Number(l.price) : p.sellPrice;
`);
w.eval(fs.readFileSync('js/units-engine.js','utf8')); w.eval(fs.readFileSync('js/ledger.js','utf8')); w.eval(fs.readFileSync('js/tiles.js','utf8'));
// core-data থেকে আসল logStockMove ও erpBatch বের করা
const core = fs.readFileSync('js/core-data.js','utf8');
const lsm = core.slice(core.indexOf('function logStockMove('), core.indexOf('/* ৩.১৯: ক্রয়/বিক্রয়/রিটার্নে'));
const eb = core.slice(core.indexOf('function erpBatch('), core.indexOf('\n', core.indexOf('function erpBatch(')));
w.eval(lsm+'\n'+eb);
w.eval(fs.readFileSync('js/entry-bar.js','utf8'));
const pur = fs.readFileSync('js/purchase.js','utf8'), pex = fs.readFileSync('js/purchase-extra.js','utf8');
w.eval(`globalThis.purchaseAllocBy='value'; globalThis.reserveProductCode=()=>'C1'; globalThis.purchaseExtras=[]; globalThis.extraLabel=t=>t;`);
w.eval(pex.slice(pex.indexOf('function computeLanded'), pex.indexOf('let pretCtx')));
w.eval(pur.slice(pur.indexOf('function savePurchase()'), pur.indexOf('function deletePurchase')));
w.eval(pur.slice(pur.indexOf('function deletePurchase'), pur.indexOf('function deletePurchase')+2600).split('\nfunction ')[0]);
const $ = id=>w.document.getElementById(id);
const sync = ()=>{ const g=w.eval; w.DB.products[0].stock = data['erp_products/1'].stock; w.DB.lots = Object.keys(data).filter(k=>k.startsWith('erp_product_lots/')).map(k=>data[k]); w.DB.remnants = Object.keys(data).filter(k=>k.startsWith('erp_remnants/')).map(k=>data[k]); w.DB.customers[0].due = data['erp_customers/1'].due; };
const flush = async()=>{ const ps = w.__pending.splice(0); for(const p of ps){ try{ await p; }catch(e){ w.__err = e; } } sync(); };
data['erp_products/1'] = {id:1,name:'Tile 24x24',stock:0,buyPrice:0}; data['erp_customers/1']={id:1,due:0}; data['erp_suppliers/1']={id:1,due:0};

(async()=>{
  // ---- ক্রয়: শেড 01/ব্যাচ A = ১০ বক্স @১৬০০/বক্স; শেড 02/ব্যাচ B = ৫ বক্স @১৮০০ ----
  w.purchaseCart.push({productId:1, qty:40, color:'', shelf:'', shade:'01', batch:'A', price:400, newSell:0, dispQty:10, dispUnit:'বক্স', dispPrice:1600});
  w.purchaseCart.push({productId:1, qty:20, color:'', shelf:'', shade:'02', batch:'B', price:450, newSell:0, dispQty:5, dispUnit:'বক্স', dispPrice:1800});
  w.savePurchase(); await flush(); if(w.__err) console.log('ERR', w.__err.message);
  const LA = w.Ledger.lotId(1,'01','A'), LB = w.Ledger.lotId(1,'02','B');
  eq('ক্রয়: পণ্য স্টক 60, লট A 40, লট B 20', [data['erp_products/1'].stock, data['erp_product_lots/'+LA].qty, data['erp_product_lots/'+LB].qty], [60,40,20]);
  eq('ক্রয়: লট কস্ট A ৪০০, B ৪৫০', [data['erp_product_lots/'+LA].value/40, data['erp_product_lots/'+LB].value/20], [400,450]);
  const purId = Object.keys(data).find(k=>k.startsWith('erp_purchases/')).split('/')[1];
  eq('ক্রয় আইটেমে শেড/ব্যাচ সংরক্ষিত', (it=>[it[0].shade,it[0].batch,it[1].shade])(data['erp_purchases/'+purId].items), ['01','A','02']);
  w.DB.purchases.push(data['erp_purchases/'+purId]);

  // ---- বিক্রয়: ২ বক্স + ১ পিস, লট A ----
  w.saleCart.length=0; w.saleCart.push({productId:1, qty:8, lotId:LA, shade:'01', batch:'A', buyPrice:400, dispQty:2, dispUnit:'বক্স', dispPrice:1920}, {productId:1, qty:1, lotId:LA, shade:'01', batch:'A', buyPrice:400});
  w.DB.products[0].stock = data['erp_products/1'].stock; sync();
  w.saveSale(); await flush(); if(w.__err) console.log('ERR', w.__err.message);
  eq('বিক্রয় ৯ পিস: স্টক 51, লট A 31, লট B 20 অপরিবর্তিত', [data['erp_products/1'].stock, data['erp_product_lots/'+LA].qty, data['erp_product_lots/'+LB].qty], [51,31,20]);
  const sid1 = Object.keys(data).find(k=>k.startsWith('erp_sales/')).split('/')[1]; const sale1 = data['erp_sales/'+sid1];
  eq('ইনভয়েস: মোট ৪৩২০, COGS ৩৬০০ (লট কস্ট ৪০০×৯)', [sale1.total, sale1.cogs], [4320,3600]);
  eq('ইনভয়েস আইটেমে লট ও disp ফিল্ড', [sale1.items[0].lotId, sale1.items[0].dispUnit, sale1.items[0].dispQty], [LA,'বক্স',2]);
  w.DB.sales.push(sale1);

  // ---- ২ SFT কেটে বিক্রি (লট A): ১ পিস কমবে, রেমন্যান্ট ২ SFT ----
  w.saleCart.length=0; w.saleCart.push({productId:1, qty:0.5, lotId:LA, shade:'01', batch:'A', buyPrice:400, dispQty:2, dispUnit:'SFT', dispPrice:120, cut:{pieces:1, soldSft:2, remnantSft:2, wasteSft:0, spp:4, remnantPieceEq:0.5, location:'র‍্যাক ১', size:''}});
  sync(); w.saveSale(); await flush(); if(w.__err) console.log('ERR', w.__err.message);
  eq('কাটা-বিক্রি: পিস-স্টক 50 (−১), লট A 30', [data['erp_products/1'].stock, data['erp_product_lots/'+LA].qty], [50,30]);
  const sid2 = Object.keys(data).filter(k=>k.startsWith('erp_sales/')).map(k=>k.split('/')[1]).find(x=>x!==sid1); const sale2 = data['erp_sales/'+sid2];
  eq('কাটা-বিক্রি ইনভয়েস: মোট ২৪০ (২ SFT×১২০), COGS ২০০ (০.৫×৪০০)', [sale2.total, sale2.cogs], [240,200]);
  const remId = 'R-CUT-'+sid2+'-0';
  eq('রেমন্যান্ট তৈরি: ২ SFT, খরচ ১০০/SFT, জায়গা, শেড/ব্যাচ', (r=>[r.remainingSft,r.costPerSft,r.location,r.shade,r.batch,r.status])(data['erp_remnants/'+remId]), [2,100,'র‍্যাক ১','01','A','available']);
  eq('কাটিং ডক: ১ পিস, বিক্রি ২, রেমন্যান্ট ২, অপচয় ০', (c=>[c.pieces,c.soldSft,c.remnantSft,c.wasteSft,c.status])(data['erp_cutting/CUT-'+sid2+'-0']), [1,2,2,0,'active']);
  eq('ইনভয়েস আইটেমে cutId ও remnantId', [sale2.items[0].cutId, sale2.items[0].cut.remnantId], ['CUT-'+sid2+'-0', remId]);
  w.DB.sales.push(sale2); sync();
  const rec = await w.Ledger.reconcile(fsDB, 1);
  eq('লেজার-পুনর্মিলন: নেট = পণ্য-স্টক (৫০)', [rec.ledgerNet, rec.productStock], [50,50]);

  // ---- রেমন্যান্ট ১.৫ SFT বিক্রি ----
  w.saleCart.length=0; w.saleCart.push({productId:1, qty:0.375, price:480, buyPrice:400, remnantId:remId, dispQty:1.5, dispUnit:'SFT', dispPrice:120});
  sync(); w.saveSale(); await flush(); if(w.__err) console.log('ERR', w.__err.message);
  eq('রেমন্যান্ট বিক্রি: অবশিষ্ট ০.৫, পিস-স্টক ৫০ অপরিবর্তিত', [data['erp_remnants/'+remId].remainingSft, data['erp_products/1'].stock], [0.5,50]);
  const sid3 = Object.keys(data).filter(k=>k.startsWith('erp_sales/')).map(k=>k.split('/')[1]).find(x=>x!==sid1&&x!==sid2); const sale3 = data['erp_sales/'+sid3]; w.DB.sales.push(sale3);
  eq('রেমন্যান্ট ইনভয়েস: মোট ১৮০, COGS ১৫০', [sale3.total, sale3.cogs], [180,150]);

  // ---- কাটা ভাউচার মুছতে চাইলে: রেমন্যান্ট আংশিক-বিক্রীত → আটকায় ----
  w.__alert=''; w.deleteSale(isNaN(sid2)?sid2:Number(sid2)); await flush();
  eq('আংশিক-বিক্রীত রেমন্যান্টের ভাউচার মোছা আটকায়', [/রেমন্যান্ট ইতিমধ্যে/.test(w.__alert||''), !!data['erp_sales/'+sid2]], [true,true]);
  // ---- রেমন্যান্ট-বিক্রি মুছলে রেমন্যান্ট ফিরে আসে; তারপর কাটা বিক্রিও মোছা যায় ----
  w.deleteSale(isNaN(sid3)?sid3:Number(sid3)); await flush(); if(w.__err) console.log('ERR', w.__err.message);
  eq('রেমন্যান্ট-বিক্রি মুছতেই অবশিষ্ট ২ ফিরল', [data['erp_remnants/'+remId].remainingSft, !!data['erp_sales/'+sid3]], [2,false]);
  w.DB.sales = w.DB.sales.filter(s=>String(s.id)!==String(sid3));
  w.deleteSale(isNaN(sid2)?sid2:Number(sid2)); await flush(); if(w.__err) console.log('ERR', w.__err.message);
  eq('কাটা-বিক্রি মুছলে: পিস ফিরল (৫১), লট A ৩১, রেমন্যান্ট void', [data['erp_products/1'].stock, data['erp_product_lots/'+LA].qty, data['erp_remnants/'+remId].status, data['erp_remnants/'+remId].remainingSft], [51,31,'void',0]);
  eq('কাটিং ডক void', data['erp_cutting/CUT-'+sid2+'-0'].status, 'void');
  // ---- সাধারণ বিক্রি মুছলে লটে ফেরত ----
  w.DB.sales = w.DB.sales.filter(s=>String(s.id)!==String(sid2));
  w.deleteSale(isNaN(sid1)?sid1:Number(sid1)); await flush(); if(w.__err) console.log('ERR', w.__err.message);
  eq('মূল বিক্রি মুছলে স্টক ৬০, লট A ৪০, কাস্টমার due ০', [data['erp_products/1'].stock, data['erp_product_lots/'+LA].qty, data['erp_customers/1'].due], [60,40,0]);
  const rec2 = await w.Ledger.reconcile(fsDB, 1);
  eq('শেষে লেজার-নেট = স্টক (৬০) — সব আপ-ডাউনের পর', [rec2.ledgerNet, rec2.productStock, rec2.diff], [60,60,0]);
  // ---- ওভারসেল: লট B তে ২১ পিস ----
  w.saleCart.length=0; w.saleCart.push({productId:1, qty:21, lotId:LB, shade:'02', batch:'B', buyPrice:450}); sync(); w.__err=null; w.__alert='';
  w.saveSale(); await flush();
  eq('লট B-তে ২১ > ২০: গার্ডে ব্যর্থ, কিছুই বদলায়নি', [!!w.__err && w.__err.code, data['erp_product_lots/'+LB].qty, data['erp_products/1'].stock], ['erp-guard',20,60]);

  // ---- ক্রয় এডিট: লট A ৪০→৪৪ পিস ----
  const orig = data['erp_purchases/'+purId]; w.DB.purchases.length=0; w.DB.purchases.push(orig);
  w.editingPurchaseId = orig.id; w.purchaseCart.length=0;
  w.purchaseCart.push({productId:1, qty:44, color:'', shelf:'', shade:'01', batch:'A', price:400, newSell:0}, {productId:1, qty:20, color:'', shelf:'', shade:'02', batch:'B', price:450, newSell:0});
  w.__err=null; w.savePurchase(); await flush(); if(w.__err) console.log('ERR', w.__err.message);
  eq('ক্রয় এডিট: স্টক ৬৪, লট A ৪৪, লট B ২০', [data['erp_products/1'].stock, data['erp_product_lots/'+LA].qty, data['erp_product_lots/'+LB].qty], [64,44,20]);
  eq('এডিটের পর লেজার-নেট = স্টক', (r=>[r.ledgerNet,r.productStock])(await w.Ledger.reconcile(fsDB,1)), [64,64]);
  // ---- ক্রয় মোছা: লট A থেকে কিছু বিক্রি হলে আটকায়, নাহলে যায় ----
  w.saleCart.length=0; w.saleCart.push({productId:1, qty:30, lotId:LA, shade:'01', batch:'A', buyPrice:400}); sync(); w.saveSale(); await flush();
  const pnow = data['erp_purchases/'+purId]; w.DB.purchases.length=0; w.DB.purchases.push(pnow); w.__err=null;
  w.deletePurchase(isNaN(purId)?purId:Number(purId)); await flush();
  eq('বিক্রির পর ক্রয় মুছতে গেলে লট-গার্ডে আটকায় (ক্রয় থাকে, লট অপরিবর্তিত)', [!!w.__err, !!data['erp_purchases/'+purId], data['erp_product_lots/'+LA].qty], [true,true,14]);
  console.log(`\n${pass} পাস, ${fail} ফেল`); process.exit(fail?1:0);
})().catch(e=>{ console.error('HARNESS ERROR', e); process.exit(2); });
