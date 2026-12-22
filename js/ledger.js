/* ledger.js — কেন্দ্রীয় স্টক লেজার (৩.১৯)
   কালেকশন: erp_stock_ledger — ডকুমেন্ট আইডি = নির্ধারিত Transaction ID (ledgerId)।
   Idempotency: একই ID দ্বিতীয়বার লেখা যায় না (কোড-এ আগে exists চেক + Rules-এ update/delete নিষিদ্ধ),
   তাই ডাবল-ক্লিক/অফলাইন-সিঙ্ক রিট্রাই-এ স্টক দুবার কমে/বাড়ে না।
   সব পরিমাণ বেস-এককে। পুরনো erp_stock_moves অপরিবর্তিত — নতুন লেনদেন ধাপে ধাপে এই লেজারে যাবে। */
(function(root){
  'use strict';
  const COLL = 'erp_stock_ledger', LOTS = 'erp_product_lots';
  const TYPES = ['opening','purchase','purchase_return','sale','sale_return','damage','adjustment','cutting','remnant_creation','remnant_sale','void'];
  const IN_TYPES  = ['opening','purchase','sale_return','remnant_creation'];
  const OUT_TYPES = ['sale','purchase_return','damage','cutting','remnant_sale'];
  const UEng = () => root.UE;

  const safe = s => String(s==null?'-':s).replace(/[\/\\\s#?\[\]]/g,'_');
  const lotNorm = x => String(x==null?'':x).trim().toLowerCase().replace(/[\/\\\s#?\[\]]+/g,'_');
  /* লট-আইডি: পণ্য + শেড + ব্যাচ (ফাঁকা হলে লট নেই → '') */
  function lotId(productId, shade, batch){ const s=lotNorm(shade), b=lotNorm(batch); return (s||b) ? `L:${productId}:${s||'-'}:${b||'-'}` : ''; }
  /* নির্ধারিত (deterministic) ID — একই লেনদেন = একই ID */
  function ledgerId(type, refId, productId, lotId, seq){
    return [safe(type), safe(refId), safe(productId), safe(lotId||'-'), safe(seq||0)].join(':');
  }
  /* entry তৈরি + যাচাই। qty ধনাত্মক (বেস-এককে); দিক নির্ধারিত হয় ধরন বা direction দিয়ে (adjustment-এ 'in'/'out') */
  function buildEntry(o, userId){
    const U = UEng();
    if(!TYPES.includes(o.type)) throw new Error('অজানা লেনদেনের ধরন: '+o.type);
    if(!o.productId) throw new Error('productId দরকার');
    if(!o.refId) throw new Error('refId (রেফারেন্স) দরকার');
    const base = U.round(Math.abs(Number(o.baseQty)), o.dp!=null?o.dp:6);
    if(!(base>0)) throw new Error('পরিমাণ শূন্যের বেশি হতে হবে');
    let dir = o.direction || (IN_TYPES.includes(o.type) ? 'in' : (OUT_TYPES.includes(o.type) ? 'out' : null));
    if(dir!=='in' && dir!=='out') throw new Error('adjustment/void-এ direction ("in"/"out") দিতে হবে');
    const unitCost = o.unitCost!=null ? U.r2(o.unitCost) : 0;
    return {
      id: o.id || ledgerId(o.type, o.refId, o.productId, o.lotId, o.seq),
      type:o.type, refId:String(o.refId), refType:o.refType||'', productId:String(o.productId),
      batchId:o.batchId||'', shadeId:o.shadeId||'', lotId:o.lotId||'',
      date:o.date, unit:o.unit||'', txnQty:o.txnQty!=null?Number(o.txnQty):base, baseQty:base,
      stockIn: dir==='in'?base:0, stockOut: dir==='out'?base:0,
      unitCost, totalCost: U.mul(base, unitCost, 2),
      note:o.note||'', userId: userId||o.userId||'', createdAt: new Date().toISOString(),
      ...(o.affectsStock===false ? {affectsStock:false} : {})
    };
  }

  /* এক বা একাধিক entry পোস্ট। ফেরত: {posted:[ids], skipped:[ids] (আগেই ছিল), balances:{productId:balance}}
     অনলাইন: Firestore transaction — পণ্যের স্টক পড়ে, নেগেটিভ হলে ব্যর্থ (allowNegative না দিলে), স্টক+লেজার একসাথে লেখে।
     অফলাইন: transaction সম্ভব নয় → batch + increment; running balance আনুমানিক (balanceApprox:true) ও নেগেটিভ-গার্ড শুধু স্থানীয় ক্যাশ-ভিত্তিক। */
  async function post(db, entries, opts){
    opts = opts || {};
    const inc = opts.increment || (n => root.firebase.firestore.FieldValue.increment(n));
    const online = opts.online!=null ? opts.online : (typeof navigator==='undefined' || navigator.onLine!==false);
    const U = UEng();
    // একই ব্যাচে ডুপ্লিকেট ID ধরা
    const ids = {}; entries.forEach(e=>{ if(ids[e.id]) throw new Error('একই লেনদেন আইডি দুবার: '+e.id); ids[e.id]=1; });
    const prodRef = pid => db.collection('erp_products').doc(String(pid));
    const ledRef = id => db.collection(COLL).doc(id);

    if(online){
      return await db.runTransaction(async tx=>{
        const out = {posted:[], skipped:[], balances:{}};
        // --- সব পড়া আগে ---
        const lsnaps = {}; for(const e of entries) lsnaps[e.id] = await tx.get(ledRef(e.id));
        const psnaps = {}; for(const e of entries) if(!psnaps[e.productId]) psnaps[e.productId] = await tx.get(prodRef(e.productId));
        // --- যাচাই ও লেখা ---
        const bal = {};
        for(const e of entries){
          if(lsnaps[e.id].exists){ out.skipped.push(e.id); continue; }       // ইতিমধ্যে প্রয়োগ হয়েছে
          const ps = psnaps[e.productId];
          if(!ps.exists) throw new Error('পণ্য পাওয়া যায়নি: '+e.productId);
          if(bal[e.productId]==null) bal[e.productId] = Number(ps.data().stock)||0;
          const next = U.add(bal[e.productId], U.sub(e.stockIn, e.stockOut, 6), 6);
          if(next < 0 && !opts.allowNegative) throw new Error(`স্টক অপর্যাপ্ত: "${ps.data().name}" — আছে ${bal[e.productId]}, প্রয়োজন ${e.stockOut}`);
          bal[e.productId] = next;
          tx.set(ledRef(e.id), {...e, runningBalance: next, balanceApprox:false});
          out.posted.push(e.id);
        }
        Object.keys(bal).forEach(pid=>{
          if(out.posted.some(id=>entries.find(e=>e.id===id).productId===pid)){ tx.update(prodRef(pid), {stock: bal[pid]}); out.balances[pid] = bal[pid]; }
        });
        return out;
      });
    }
    // ---- অফলাইন পথ ----
    const batch = db.batch(); const out = {posted:[], skipped:[], balances:{}}; const bal = {};
    const cache = opts.localStock || (pid => { const p = (root.DB && root.DB.products || []).find(x=>String(x.id)===String(pid)); return p ? Number(p.stock)||0 : null; });
    for(const e of entries){
      if(bal[e.productId]==null){ const c = cache(e.productId); if(c==null) throw new Error('অফলাইনে পণ্য ক্যাশে নেই: '+e.productId); bal[e.productId] = c; }
      const next = U.add(bal[e.productId], U.sub(e.stockIn, e.stockOut, 6), 6);
      if(next < 0 && !opts.allowNegative) throw new Error('স্টক অপর্যাপ্ত (অফলাইন ক্যাশ অনুযায়ী)');
      bal[e.productId] = next;
      batch.set(ledRef(e.id), {...e, runningBalance: next, balanceApprox:true});   // একই ID আবার সিঙ্ক হলে Rules-এ update নিষিদ্ধ → ডাবল-প্রয়োগ হয় না
      batch.update(prodRef(e.productId), {stock: inc(U.sub(e.stockIn, e.stockOut, 6))});
      out.posted.push(e.id); out.balances[e.productId] = next;
    }
    await batch.commit();
    return out;
  }
  /* নেট-স্টক যাচাই: লেজার যোগফল বনাম পণ্যের stock (পুনর্মিলন) */
  async function reconcile(db, productId){
    const snap = await db.collection(COLL).where('productId','==',String(productId)).get();
    let sum = 0n; const U = UEng();
    let total = 0; snap.forEach(d=>{ const x = d.data(); if(x.affectsStock===false) return; total = U.add(total, U.sub(x.stockIn||0, x.stockOut||0, 6), 6); });
    const ps = await db.collection('erp_products').doc(String(productId)).get();
    const stock = ps.exists ? Number(ps.data().stock)||0 : null;
    return {ledgerNet: total, productStock: stock, diff: stock==null?null:U.sub(stock, total, 6), entries: snap.size};
  }

  /* ---------- লেজার-সচেতন ব্যাচ (বিদ্যমান fsDB.batch()-এর হুবহু বদলি) ----------
     বিদ্যমান ক্রয়/বিক্রয়/রিটার্ন কোডের batch.set/update/delete অপরিবর্তিত থাকে। logStockMove প্রতিটি স্টক-মুভ এখানে জানায়
     (batch.ledgerMove)। commit-এ:
       • অনলাইন: একটি Firestore transaction — (১) লেজার ID আগেই থাকলে পুরো ভাউচার স্কিপ (ডাবল-প্রয়োগ নয়)
         (২) বিক্রয়/ড্যামেজ/ক্রয়-ফেরতে স্টক ঋণাত্মক হলে পুরোটা ব্যর্থ (কিছুই লেখা হয় না) (৩) running balance নির্ভুল।
       • অফলাইন/নেটওয়ার্ক-সমস্যা: সাধারণ batch (স্থানীয় ক্যাশ-ভিত্তিক গার্ড, balanceApprox:true); একই ID পরে আবার এলে Rules-এ আটকায়। */
  const MOVE_TYPE = {'sale':'sale','sale-edit-apply':'sale','sale-edit-revert':'void','sale-void':'void','purchase':'purchase','purchase-edit-apply':'purchase',
                     'purchase-edit-revert':'void','purchase-void':'void','sale-return':'sale_return','purchase-return':'purchase_return','opening':'opening','adjustment':'adjustment','damage':'damage','cutting':'cutting','remnant-creation':'remnant_creation','remnant-sale':'remnant_sale','remnant-void':'void'};
  const GUARDED = {'sale':1,'purchase_return':1,'damage':1,'cutting':1};          // এই ধরনের "বের হওয়া" মুভে স্টক ঋণাত্মক হতে দেওয়া হয় না
  function guardErr(msg){ const e = new Error(msg); e.code = 'erp-guard'; return e; }
  function erpBatch(db, opId, opts){
    opts = opts || {};
    const U = UEng();
    const ops = [], moves = [], counters = {}, lotOps = [], guards = [];
    const oid = String(opId!=null ? opId : (root.genId ? root.genId() : Date.now()));
    const b = {
      opId: oid,
      set(ref, data, o){ ops.push({k:'set', ref, data, o}); return b; },
      update(ref, data){ ops.push({k:'update', ref, data}); return b; },
      delete(ref){ ops.push({k:'delete', ref}); return b; },
      ledgerMove(m){
        if(!m || !m.productId || !Number(m.qty)) return;
        const type = MOVE_TYPE[m.type] || (/void|revert/.test(m.type||'') ? 'void' : 'adjustment');
        const key = type+'|'+m.refId+'|'+m.productId; counters[key] = (counters[key]||0) + 1;
        const lot = m.lot || null; const lid = lot ? lotId(m.productId, lot.shade, lot.batch) : '';
        const entry = buildEntry({type, direction: Number(m.qty)>0?'in':'out', refId:m.refId, refType:m.refType, productId:m.productId, baseQty:Math.abs(Number(m.qty)),
          date:m.date, unitCost:m.unitCost!=null?m.unitCost:(lot&&lot.cost!=null?lot.cost:undefined), seq: oid+'.'+counters[key], note:m.type, dp:6,
          lotId:lid, batchId:lot?String(lot.batch||''):'', shadeId:lot?String(lot.shade||''):'', affectsStock: (m.noStock||m.lotOnly) ? false : undefined}, (root.currentUser&&(root.currentUser.username||root.currentUser.name))||'');
        moves.push(entry);
        if(lid && (!m.noStock || m.lotOnly)) lotOps.push({lotId:lid, productId:String(m.productId), shade:String(lot.shade||''), batch:String(lot.batch||''), qty:Number(m.qty), cost:lot.cost, date:m.date, type});
      },
      /* অন্য ডকুমেন্টের (যেমন রেমন্যান্টের remainingSft) ফিল্ডে ±delta — ঋণাত্মক হলে পুরো ভাউচার ব্যর্থ */
      guard(ref, field, delta, label, extra){ guards.push({ref, field, delta:Number(delta), label:label||'', extra:extra||{}}); return b; },
      /* পরীক্ষার জন্য */ _moves: moves,
      async commit(){
        const prodRef = pid => db.collection('erp_products').doc(String(pid));
        const online = opts.online!=null ? opts.online : (typeof navigator==='undefined' || navigator.onLine!==false);
        const plain = (balances) => {
          const wb = db.batch();
          ops.forEach(o=>{ if(o.k==='set') (o.o ? wb.set(o.ref,o.data,o.o) : wb.set(o.ref,o.data)); else if(o.k==='update') wb.update(o.ref,o.data); else wb.delete(o.ref); });
          const inc = opts.increment || (n => root.firebase.firestore.FieldValue.increment(n));
          const cacheLots = (root.DB && root.DB.lots) || [];
          lotOps.forEach(o=>{
            const have = cacheLots.find(x=>x.id===o.lotId);
            if(o.qty<0 && have && have.qty + o.qty < -1e-9) throw guardErr('লটে স্টক অপর্যাপ্ত (অফলাইন ক্যাশ অনুযায়ী)');
            const unit = o.cost!=null ? o.cost : (have && have.qty>0 ? have.value/have.qty : 0);
            wb.set(db.collection(LOTS).doc(o.lotId), {id:o.lotId, productId:o.productId, shade:o.shade, batch:o.batch, lastDate:o.date,
              ...(have?{}:{receivedAt:o.date}), qty:inc(U.round(o.qty,6)), value:inc(U.round(o.qty*unit,4))}, {merge:true});
          });
          guards.forEach(g=>wb.update(g.ref, {[g.field]: inc(U.round(g.delta,6)), ...g.extra}));
          const bal = {};
          moves.forEach(e=>{
            if(e.affectsStock===false){ wb.set(db.collection(COLL).doc(e.id), {...e, runningBalance:null, balanceApprox:true}); return; }
            if(bal[e.productId]==null){ const c = (opts.localStock || (pid=>{ const p=(root.DB&&root.DB.products||[]).find(x=>String(x.id)===String(pid)); return p?Number(p.stock)||0:0; }))(e.productId); bal[e.productId] = c; }
            bal[e.productId] = U.add(bal[e.productId], U.sub(e.stockIn, e.stockOut, 6), 6);
            wb.set(db.collection(COLL).doc(e.id), {...e, runningBalance: bal[e.productId], balanceApprox:true});
          });
          return wb.commit();
        };
        if(!moves.length && !guards.length) return plain();                    // স্টক-মুভ নেই (যেমন শুধু টাকার লেনদেন) — আগের মতোই
        if(!online || ops.length + moves.length*2 > 450) return plain();      // অফলাইন, অথবা Firestore transaction-এর ৫০০-লেখা সীমার কাছাকাছি
        try{
          return await db.runTransaction(async tx=>{
            for(const e of moves){ const ls = await tx.get(db.collection(COLL).doc(e.id)); if(ls.exists) return {skipped:true}; }   // আগেই প্রয়োগ হয়েছে
            const pids = Array.from(new Set(moves.map(e=>e.productId)));
            const snaps = {}; for(const pid of pids) snaps[pid] = await tx.get(prodRef(pid));
            const lotState = {};
            for(const o of lotOps){ if(!lotState[o.lotId]){ const ls = await tx.get(db.collection(LOTS).doc(o.lotId)); lotState[o.lotId] = ls.exists ? {...ls.data(), exists:true} : {exists:false, qty:0, value:0, productId:o.productId, shade:o.shade, batch:o.batch, receivedAt:o.date, id:o.lotId}; } }
            const gstate = [];
            for(const g of guards){ const gs = await tx.get(g.ref); gstate.push(gs); }
            for(const o of lotOps){
              const st = lotState[o.lotId]; const unit = o.cost!=null ? o.cost : (st.qty>0 ? st.value/st.qty : 0);
              const nq = U.add(st.qty, o.qty, 6);
              if(nq < -1e-9) throw guardErr(`লটে স্টক অপর্যাপ্ত — শেড "${o.shade||'-'}" ব্যাচ "${o.batch||'-'}": আছে ${st.qty}, প্রয়োজন ${Math.abs(o.qty)}। কিছুই সেভ হয়নি।`);
              st.value = U.round(st.value + o.qty*unit, 4); st.qty = nq; st.lastDate = o.date;
              if(nq<=1e-9){ st.qty = Math.max(0,nq); if(st.qty===0) st.value = 0; }
            }
            guards.forEach((g,i)=>{
              if(!gstate[i].exists) throw guardErr(`${g.label||'ডকুমেন্ট'} পাওয়া যায়নি। কিছুই সেভ হয়নি।`);
              const cur = Number(gstate[i].data()[g.field])||0; const nv = U.add(cur, g.delta, 6);
              if(nv < -1e-9) throw guardErr(`${g.label||g.field}: আছে ${cur}, প্রয়োজন ${Math.abs(g.delta)}। কিছুই সেভ হয়নি।`);
              g._next = nv;
            });
            const bal = {};
            for(const e of moves){
              if(e.affectsStock===false){ e.runningBalance = null; continue; }
              const ps = snaps[e.productId];
              if(bal[e.productId]==null) bal[e.productId] = ps.exists ? (Number(ps.data().stock)||0) : 0;
              const next = U.add(bal[e.productId], U.sub(e.stockIn, e.stockOut, 6), 6);
              if(next < 0 && GUARDED[e.type] && !opts.allowNegative){
                const nm = ps.exists ? ps.data().name : e.productId;
                throw guardErr(`স্টক অপর্যাপ্ত — "${nm}": আছে ${bal[e.productId]}, প্রয়োজন ${e.stockOut}। (অন্য ডিভাইসে এইমাত্র বিক্রি হয়ে থাকতে পারে) কিছুই সেভ হয়নি।`);
              }
              bal[e.productId] = next; e.runningBalance = next;
            }
            ops.forEach(o=>{ if(o.k==='set') (o.o ? tx.set(o.ref,o.data,o.o) : tx.set(o.ref,o.data)); else if(o.k==='update') tx.update(o.ref,o.data); else tx.delete(o.ref); });
            Object.keys(lotState).forEach(id=>{ const st = lotState[id], {exists, ...doc} = st;
              if(exists) tx.update(db.collection(LOTS).doc(id), {qty:doc.qty, value:doc.value, lastDate:doc.lastDate}); else tx.set(db.collection(LOTS).doc(id), {...doc, lastDate:doc.lastDate}); });
            guards.forEach(g=>tx.update(g.ref, {[g.field]: g._next, ...g.extra}));
            moves.forEach(e=>tx.set(db.collection(COLL).doc(e.id), {...e, runningBalance:e.runningBalance, balanceApprox:false}));
            return {skipped:false};
          });
        }catch(err){
          if(err && err.code==='erp-guard') throw err;
          if(err && (err.code==='unavailable' || /offline|network|unavailable/i.test(String(err.message)))) return plain();   // নেটওয়ার্ক সমস্যা → অফলাইন পথ
          throw err;
        }
      }
    };
    return b;
  }
  const api = {COLL, LOTS, TYPES, ledgerId, lotId, buildEntry, post, reconcile, erpBatch, GUARDED};
  if(typeof module!=='undefined' && module.exports) module.exports = api;
  root.Ledger = api;
})(typeof window!=='undefined' ? window : globalThis);
