const {JSDOM} = require('jsdom'); const fs = require('fs');
const dom = new JSDOM('<body><div id="modalBox"></div></body>', {runScripts:'outside-only'}); const w = dom.window;
let pass=0, fail=0; const eq=(n,g,e)=>{ const ok=JSON.stringify(g)===JSON.stringify(e); ok?pass++:fail++; console.log((ok?'PASS ':'FAIL ')+n+(ok?'':`\n  got ${JSON.stringify(g)}\n  exp ${JSON.stringify(e)}`)); };
const data={}; const key=(c,i)=>c+'/'+i; let auto=0; const clone=v=>JSON.parse(JSON.stringify(v));
const ref=(c,i)=>{ i=i==null?'a'+(++auto):String(i); return {c,i,get:async()=>({exists:key(c,i) in data,data:()=>data[key(c,i)]})}; };
const upd=(r,v)=>{ const d=data[key(r.c,r.i)]; if(!d) throw new Error('no doc '+key(r.c,r.i)); Object.keys(v).forEach(k=>{ d[k]=(v[k]&&v[k].__inc!=null)?(d[k]||0)+v[k].__inc:v[k]; }); };
const set=(r,v,o)=>{ if(r.c==='erp_stock_ledger'&&key(r.c,r.i) in data) throw new Error('RULES'); const cur=data[key(r.c,r.i)]; if(o&&o.merge&&cur){ Object.keys(v).forEach(k=>{ cur[k]=(v[k]&&v[k].__inc!=null)?(cur[k]||0)+v[k].__inc:v[k]; }); } else { const nv={}; Object.keys(v).forEach(k=>{ nv[k]=(v[k]&&v[k].__inc!=null)?v[k].__inc:v[k]; }); data[key(r.c,r.i)]=clone(nv); } };
w.fsDB={ collection:c=>({doc:i=>ref(c,i), where:(f,op,v)=>({get:async()=>{ const docs=Object.keys(data).filter(k=>k.startsWith(c+'/')&&String(data[k][f])===String(v)).map(k=>({data:()=>data[k]})); return {size:docs.length, forEach:fn=>docs.forEach(fn)}; }})}),
  async runTransaction(fn){ const wr=[]; const tx={get:async r=>({exists:key(r.c,r.i) in data,data:()=>data[key(r.c,r.i)]}), set:(r,v,o)=>wr.push(()=>set(r,v,o)), update:(r,v)=>wr.push(()=>upd(r,v)), delete:r=>wr.push(()=>delete data[key(r.c,r.i)])}; const res=await fn(tx); wr.forEach(f=>f()); return res; },
  batch(){ const wr=[]; return {set:(r,v,o)=>wr.push(()=>set(r,v,o)), update:(r,v)=>wr.push(()=>upd(r,v)), delete:r=>wr.push(()=>delete data[key(r.c,r.i)]), commit:async()=>wr.forEach(f=>f())}; } };
w.__pending=[]; w.__role='manager';
w.eval(`
 globalThis.esc=s=>String(s==null?'':s); globalThis.money=x=>String(Math.round(x*100)/100); globalThis.r2=x=>Math.round(x*100)/100;
 globalThis.hasAccess=m=>m==='manager' ? (__role==='manager'||__role==='admin') : true; globalThis.alert=m=>{ globalThis.__alert=m; };
 globalThis.openModal=h=>{ document.getElementById('modalBox').innerHTML=h; }; globalThis.closeModal=()=>{ document.getElementById('modalBox').innerHTML=''; };
 globalThis.logAudit=(a,b)=>{ (globalThis.__audit=globalThis.__audit||[]).push(a+'|'+b); }; globalThis.todayStr=()=>'2026-12-20'; globalThis.productShort=p=>p.name;
 let _g=0; globalThis.genId=()=>(++_g)+2000; globalThis.currentUser={username:'u1',name:'U',role:'manager'};
 globalThis._incQ=n=>({__inc:UE.round(n,4)}); globalThis.fireWrite=p=>{ __pending.push(p); return p; };
 globalThis.DB={settings:{},products:[
   {id:1,name:'Tile 24x24',unit:'পিস',stock:60,lowStock:5,buyPrice:420,sellPrice:480,conv:{v:1,type:'tile',dp:0,units:[{name:'বক্স',ratio:4}],tile:{lengthIn:24,widthIn:24,pcsPerBox:4,sftPerPiece:4}}},
   {id:2,name:'Adhesive',unit:'কেজি',stock:200,lowStock:5,buyPrice:30,sellPrice:40,conv:{v:1,type:'general',units:[{name:'ব্যাগ',ratio:20}]}}],
   lots:[{id:'L:1:01:a',productId:'1',shade:'01',batch:'A',qty:40,value:16000,receivedAt:'2026-01-01'}], remnants:[], cuttings:[]};`);
w.eval(fs.readFileSync('js/units-engine.js','utf8')); w.eval(fs.readFileSync('js/ledger.js','utf8')); w.eval(fs.readFileSync('js/tiles.js','utf8'));
const core=fs.readFileSync('js/core-data.js','utf8'); w.eval(core.slice(core.indexOf('function logStockMove('), core.indexOf('/* ৩.১৯: ক্রয়/বিক্রয়/রিটার্নে'))+'\n'+core.slice(core.indexOf('function erpBatch('), core.indexOf('\n', core.indexOf('function erpBatch('))));
w.eval(`globalThis.stockBreakHtml=(p,n)=>''`);
w.eval(fs.readFileSync('js/inventory-ops.js','utf8'));
data['erp_products/1']={id:1,name:'Tile',stock:60,buyPrice:420}; data['erp_products/2']={id:2,name:'Adh',stock:200,buyPrice:30};
data['erp_product_lots/L:1:01:a']={id:'L:1:01:a',productId:'1',shade:'01',batch:'A',qty:40,value:16000,receivedAt:'2026-01-01'};
const $=id=>w.document.getElementById(id);
const flush=async()=>{ for(const p of w.__pending.splice(0)) await p; const g=(k)=>data[k]; w.DB.products[0].stock=data['erp_products/1'].stock; w.DB.products[1].stock=data['erp_products/2'].stock; w.DB.lots=Object.keys(data).filter(k=>k.startsWith('erp_product_lots/')).map(k=>data[k]); };
const fill=(o)=>{ Object.entries(o).forEach(([k,v])=>{ $(k).value=v; }); };
(async()=>{
  // অনুমতি
  w.__role='user'; w.openDamageModal(1); eq('সাধারণ ইউজার ড্যামেজ খুলতে পারে না', /ম্যানেজার/.test(w.__alert||''), true); w.__role='manager';
  // T8: ড্যামেজ ২ পিস টাইলস, লট A
  w.openDamageModal(1); $('io_prod').value='1'; w.ioPick();
  fill({io_unit:'পিস', io_qty:2, io_reason:'নামানোর সময় ভেঙেছে', io_person:'রহিম'}); w.ioCalc();
  eq('ড্যামেজ প্রিভিউ: ২ পিস = ৮ SFT, ক্ষতি ৮০০', [/8 SFT/.test($('io_calc').textContent), /800/.test($('io_loss').textContent)], [true,true]);
  w.saveDamage(); await flush();
  eq('T8: স্টক ৫৮, লট A ৩৮', [data['erp_products/1'].stock, data['erp_product_lots/L:1:01:a'].qty], [58,38]);
  const dm = Object.values(data).find(d=>d.type==='ভাঙা'&&d.reason);
  eq('ড্যামেজ রেকর্ড: ২ পিস, ৮ SFT, ক্ষতি ৮০০, ব্যক্তি, লট', [dm.baseQty, dm.sft, dm.loss, dm.person, dm.lotId], [2,8,800,'রহিম','L:1:01:a']);
  eq('লেজারে damage এন্ট্রি (লট সহ)', (e=>[e.type,e.stockOut,e.lotId])(Object.keys(data).filter(k=>k.startsWith('erp_stock_ledger/')).map(k=>data[k]).find(d=>d.type==='damage')), ['damage',2,'L:1:01:a']);
  eq('ড্যামেজ অডিট লগ হয়েছে', (w.__audit||[]).some(a=>a.startsWith('ড্যামেজ এন্ট্রি')), true);
  // কারণ ছাড়া/বেশি পরিমাণ আটকায়
  w.openDamageModal(1); fill({io_unit:'বক্স', io_qty:20, io_reason:'x'}); w.saveDamage(); eq('স্টকের বেশি (২০ বক্স=৮০) আটকায়', [/বেশি ড্যামেজ|লটে মাত্র/.test(w.__alert), data['erp_products/1'].stock], [true,58]);
  w.openDamageModal(1); fill({io_unit:'বক্স', io_qty:10, io_reason:'x'}); w.saveDamage(); eq('লটের বেশি (১০ বক্স=৪০ > ৩৮) আটকায়', [/লটে মাত্র 38/.test(w.__alert), data['erp_products/1'].stock], [true,58]);
  w.openDamageModal(1); fill({io_unit:'পিস', io_qty:1.5, io_reason:'x'}); w.saveDamage(); eq('টাইলসে ভগ্নাংশ-পিস ড্যামেজ আটকায়', /পূর্ণ পিস/.test(w.__alert), true);
  w.openDamageModal(1); fill({io_unit:'পিস', io_qty:1, io_reason:''}); w.saveDamage(); eq('কারণ ছাড়া আটকায়', /কারণ/.test(w.__alert), true);
  // সাধারণ পণ্য: অ্যাডহেসিভ ১ ব্যাগ + ৫ কেজি ড্যামেজ
  w.openDamageModal(2); $('io_prod').value='2'; w.ioPick(); fill({io_unit:'ব্যাগ', io_qty:1, io_extra:5, io_reason:'ভিজে গেছে'}); w.saveDamage(); await flush();
  eq('অ্যাডহেসিভ ২৫ কেজি ড্যামেজ → ১৭৫, ক্ষতি ৭৫০', [data['erp_products/2'].stock, Object.values(data).find(d=>d.reason==='ভিজে গেছে').loss], [175,750]);
  // অ্যাডজাস্টমেন্ট: ফিজিক্যাল গণনা (লট A: সিস্টেম ৩৮, গণনা ৩৬ বক্সে ৯ → ৩৬)
  w.openAdjustModal(1); $('io_prod').value='1'; fill({io_kind:'count'}); w.ioPick(); $('io_lot').value='lot:L:1:01:a'; fill({io_unit:'বক্স', io_qty:9, io_reason:'গুদাম গণনা'}); w.ioCalc();
  eq('গণনা প্রিভিউ: সিস্টেম ৩৮, গণনা ৩৬, −২', /−2|-2/.test($('io_countInfo').textContent), true);
  w.saveAdjust(); await flush();
  eq('গণনা: লট A ৩৬, স্টক ৫৬', [data['erp_product_lots/L:1:01:a'].qty, data['erp_products/1'].stock], [36,56]);
  const ad = Object.values(data).find(d=>d.kind==='count');
  eq('অ্যাডজাস্টমেন্ট রেকর্ড: out ২, সিস্টেম ৩৮, গণনা ৩৬', [ad.direction, ad.baseQty, ad.systemQty, ad.countedQty], ['out',2,38,36]);
  // মিলে গেলে কিছু হয় না
  w.openAdjustModal(1); fill({io_kind:'count'}); w.ioPick(); $('io_lot').value='lot:L:1:01:a'; fill({io_unit:'পিস', io_qty:36, io_reason:'আবার'}); w.saveAdjust(); eq('গণনা মিললে কিছু বদলায় না', [/মিলে গেছে/.test(w.__alert), data['erp_product_lots/L:1:01:a'].qty], [true,36]);
  // লটে বরাদ্দ: লট-ছাড়া স্টক = ৫৬−৩৬ = ২০; ১২ পিস শেড 02/ব্যাচ B-তে বরাদ্দ
  w.openAdjustModal(1); fill({io_kind:'assign'}); w.ioPick(); fill({io_shade:'02', io_batch:'B', io_unit:'পিস', io_qty:12, io_reason:'পুরনো স্টকের শেড জানা গেল'}); w.saveAdjust(); await flush();
  const LB = w.Ledger.lotId(1,'02','B');
  eq('বরাদ্দ: নতুন লট B = ১২ (কস্ট ৪২০), পণ্যের মোট স্টক অপরিবর্তিত ৫৬', [data['erp_product_lots/'+LB].qty, data['erp_product_lots/'+LB].value, data['erp_products/1'].stock], [12,5040,56]);
  w.DB.lots = Object.keys(data).filter(k=>k.startsWith('erp_product_lots/')).map(k=>data[k]);
  eq('লট-ছাড়া স্টক এখন ৮', w.TL.unassigned(w.DB.products[0]), 8);
  w.openAdjustModal(1); fill({io_kind:'assign'}); w.ioPick(); fill({io_shade:'03', io_unit:'পিস', io_qty:9, io_reason:'x'}); w.saveAdjust(); eq('লট-ছাড়ার বেশি বরাদ্দ আটকায়', /মাত্র 8 পিস/.test(w.__alert), true);
  // ওপেনিং স্টক নতুন লটে + WAC আপডেট
  w.openAdjustModal(1); fill({io_kind:'opening'}); w.ioPick(); fill({io_shade:'09', io_batch:'Z', io_unit:'বক্স', io_qty:2, io_cost:500, io_reason:'প্রথম স্টক'}); w.saveAdjust(); await flush();
  eq('ওপেনিং: স্টক ৬৪, লট ০৯ = ৮ পিস কস্ট ৫০০', [data['erp_products/1'].stock, data['erp_product_lots/'+w.Ledger.lotId(1,'09','Z')].value/8], [64,500]);
  eq('WAC আপডেট: (৫৬×৪২০+৮×৫০০)/৬৪ = ৪৩০', data['erp_products/1'].buyPrice, 430);
  // ঋণাত্মক-গার্ড (কমানো)
  w.openAdjustModal(2); $('io_prod').value='2'; fill({io_kind:'out'}); w.ioPick(); fill({io_unit:'কেজি', io_qty:999, io_reason:'x'}); w.saveAdjust(); eq('স্টকের বেশি কমানো আটকায়', [/বেশি কমানো/.test(w.__alert), data['erp_products/2'].stock], [true,175]);
  // লেজার নেট = স্টক (পণ্য ১: ওপেনিং ছিল না, তাই শুধু পার্থক্য দেখি)
  const led = Object.values(data).filter(d=>d.productId==='1'||d.productId===1).filter(d=>d.type);
  eq('অ্যাডজাস্টমেন্টের লেজার এন্ট্রিতে assign noStock', led.some(e=>e.affectsStock===false && e.type==='adjustment'), true);
  console.log(`\n${pass} পাস, ${fail} ফেল`); process.exit(fail?1:0);
})().catch(e=>{ console.error('HARNESS ERROR', e); process.exit(2); });
