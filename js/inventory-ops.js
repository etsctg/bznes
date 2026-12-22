/* inventory-ops.js — ড্যামেজ ও স্টক অ্যাডজাস্টমেন্ট (৩.১৯, ধাপ ৪)
   সব পরিবর্তন erpBatch (লেজার + অ্যাটমিক গার্ড) দিয়ে। কোনো লেনদেন মোছা/বদলানো যায় না — ভুল হলে নতুন অ্যাডজাস্টমেন্ট দিয়ে সংশোধন (অডিট ট্রেইল থাকে)।
   শুধু ম্যানেজার/এডমিন। ড্যামেজের ক্ষতি (Damage Loss) বিক্রয়ের COGS-এ মেশে না — রিপোর্টে আলাদা লাইনে দেখানো হয়। */
(function(root){
  'use strict';
  const el = id => document.getElementById(id);
  const val = id => (el(id)||{}).value;
  const DAMAGE_TYPES = ['ভাঙা','নষ্ট / ত্রুটিপূর্ণ','হারানো / চুরি','মেয়াদোত্তীর্ণ','অন্যান্য'];
  const ADJ_KINDS = [
    ['opening','ওপেনিং স্টক (প্রথম স্টক যোগ)'],
    ['in','স্টক সংশোধন — বাড়ান'],
    ['out','স্টক সংশোধন — কমান'],
    ['count','ফিজিক্যাল গণনা মেলানো'],
    ['assign','পুরনো (লট-ছাড়া) স্টক শেড/ব্যাচে বরাদ্দ']
  ];
  let ctx = null;

  function ioProducts(q){
    q = String(q||'').trim().toLowerCase();
    let list = (DB.products||[]).filter(p=>p.status!=='inactive');
    if(q) list = list.filter(p=>[p.name,p.code,p.brand,p.size,p.color,p.barcode].some(x=>String(x||'').toLowerCase().includes(q)));
    return list.slice(0,200);
  }
  function ioPickerHtml(pid){
    return `<div class="form-row full"><label>পণ্য খুঁজুন</label><input id="io_q" autocomplete="off" placeholder="নাম / কোড / বারকোড" oninput="ioFilter()"></div>
      <div class="form-row full"><label>পণ্য</label><select id="io_prod" onchange="ioPick()">${ioProducts('').map(p=>`<option value="${p.id}" ${p.id==pid?'selected':''}>${esc(productShort(p))}</option>`).join('')}</select></div>
      <div id="io_pinfo" style="font-size:12.5px;color:var(--muted);margin:-4px 0 8px;"></div>
      <div class="form-row full" id="io_lotRow" style="display:none;"><label>লট (শেড / ব্যাচ)</label><select id="io_lot" onchange="ioCalc()"></select></div>`;
  }
  window.ioFilter = function(){
    const sel = el('io_prod'), keep = sel.value, list = ioProducts(val('io_q'));
    sel.innerHTML = list.map(p=>`<option value="${p.id}" ${p.id==keep?'selected':''}>${esc(productShort(p))}</option>`).join('') || '<option value="">— কিছু পাওয়া যায়নি —</option>';
    ioPick();
  };
  window.ioPick = function(){
    const p = (DB.products||[]).find(x=>x.id==val('io_prod')); ctx.p = p || null;
    if(!p){ el('io_pinfo').textContent=''; return; }
    const info = UE.unitsOf(p); const tile = TL.isTile(p);
    const brk = typeof stockBreakHtml==='function' ? stockBreakHtml(p, p.stock) : '';
    el('io_pinfo').innerHTML = `বর্তমান স্টক: <b>${p.stock} ${esc(p.unit||'')}</b>${brk?` (≈ ${brk})`:''} • WAC ${money(p.buyPrice||0)}/${esc(info.base)}`;
    // লট
    const lotRow = el('io_lotRow'), ls = el('io_lot');
    const lots = tile ? TL.lotsOf(p.id) : [], un = tile ? TL.unassigned(p) : p.stock;
    if(tile && (lots.length || ctx.mode==='adjust')){
      lotRow.style.display = '';
      ls.innerHTML = lots.map(l=>`<option value="lot:${esc(l.id)}">${esc(TL.lotLabel(l))} — ${l.qty} পিস</option>`).join('') + (un>0?`<option value="none">লট ছাড়া (পুরনো স্টক) — ${un} পিস</option>`:'');
    } else { lotRow.style.display = 'none'; ls.innerHTML=''; }
    // একক
    const us = el('io_unit'); if(us){ us.innerHTML = info.units.map(u=>`<option value="${esc(u.name)}">${esc(u.name)}</option>`).join(''); }
    ioToggleAdj(); ioCalc();
  };
  function ioBaseQty(){
    const p = ctx.p; if(!p) return {err:'পণ্য বাছুন'};
    const q = Number(val('io_qty'))||0, ex = Number(val('io_extra'))||0;
    if(q<0 || ex<0 || (q<=0 && ex<=0)) return {err:'পরিমাণ দিন'};
    let base; try{ base = UE.add(q>0?UE.toBase(p, q, val('io_unit') || UE.unitsOf(p).base, 6):0, ex, 6); }catch(e){ return {err:'একক রূপান্তর ব্যর্থ: '+e.message}; }
    if(TL.isTile(p) && Math.abs(base-Math.round(base))>1e-6) return {err:`টাইলসের এখানে পূর্ণ পিস দিতে হবে (এখন ${base} পিস)। কাটা টাইলস বিক্রয়ের সময় কাটিংয়ে হিসাব হয়।`};
    return {base};
  }
  function ioLotSel(){ const v = val('io_lot'); return v && v.startsWith('lot:') ? TL.findLot(v.slice(4)) : null; }
  function ioCost(p, lot){ return lot ? TL.lotCost(lot) : (Number(p.buyPrice)||0); }
  function ioShowQtyInfo(){
    const p = ctx.p, r = ioBaseQty(), box = el('io_calc'); if(!box) return null;
    if(!p){ box.innerHTML=''; return null; }
    if(r.err){ box.innerHTML = r.err==='পরিমাণ দিন' ? '' : `<span style="color:var(--danger-text);">⚠️ ${esc(r.err)}</span>`; return null; }
    const info = UE.unitsOf(p); let h = `= <b>${UE.round(r.base,3)} ${esc(info.base)}</b>`;
    if(TL.isTile(p)) h += ` = <b>${UE.convert(p, r.base, info.base, 'SFT', 2)} SFT</b>`;
    box.innerHTML = h; return r.base;
  }
  window.ioCalc = function(){
    if(!ctx || !ctx.p) return; const base = ioShowQtyInfo(); const p = ctx.p;
    if(ctx.mode==='damage'){
      const lot = ioLotSel(), c = ioCost(p, lot);
      el('io_loss').innerHTML = base ? `ক্ষতি (ক্রয়মূল্যে): <b style="color:var(--danger-text);">${money(UE.mul(base, c, 2))}</b> (${money(c)}/${esc(p.unit||'')})` : '';
    } else if(ctx.mode==='adjust' && val('io_kind')==='count'){
      const lot = ioLotSel(); const sys = lot ? lot.qty : (TL.isTile(p) && el('io_lotRow').style.display!=='none' ? TL.unassigned(p) : p.stock);
      const info = UE.unitsOf(p);
      el('io_countInfo').innerHTML = base!=null && base!==undefined ? `সিস্টেমে: <b>${sys}</b> • গণনা: <b>${base}</b> → পার্থক্য <b style="color:${UE.sub(base,sys,6)===0?'var(--success)':'var(--danger-text)'};">${UE.sub(base, sys, 6)>0?'+':''}${UE.sub(base, sys, 6)} ${esc(info.base)}</b>` : '';
    }
  };

  /* ---------- ড্যামেজ ---------- */
  window.openDamageModal = function(pid){
    if(!hasAccess('manager')){ alert('ড্যামেজ এন্ট্রি শুধু ম্যানেজার/এডমিন দিতে পারেন।'); return; }
    ctx = {mode:'damage', p:null};
    openModal(`<div class="entry-head"><h3>💥 ড্যামেজ / নষ্ট পণ্য</h3></div><div class="entry-body">
      ${ioPickerHtml(pid)}
      <div class="form-row"><div><label>একক</label><select id="io_unit" onchange="ioCalc()"></select></div><div><label>পরিমাণ</label><input id="io_qty" type="number" step="any" min="0" oninput="ioCalc()"></div></div>
      <div class="form-row full"><label>+ খুচরা (প্রধান এককে, ঐচ্ছিক)</label><input id="io_extra" type="number" step="any" min="0" oninput="ioCalc()"></div>
      <div id="io_calc" style="font-size:13px;margin:-2px 0 4px;"></div><div id="io_loss" style="font-size:13px;margin-bottom:8px;"></div>
      <div class="form-row"><div><label>ড্যামেজের ধরন</label><select id="io_dtype">${DAMAGE_TYPES.map(t=>`<option>${t}</option>`).join('')}</select></div><div><label>তারিখ</label><input id="io_date" type="date" value="${todayStr()}"></div></div>
      <div class="form-row"><div><label>কারণ</label><input id="io_reason" placeholder="যেমন: নামানোর সময় ভেঙেছে"></div><div><label>দায়ী ব্যক্তি (ঐচ্ছিক)</label><input id="io_person"></div></div>
      <div class="set-note">ড্যামেজের ক্ষতি বিক্রয়ের লাভ-হিসাবে মেশে না — রিপোর্টে "Damage/Waste Loss" আলাদা লাইনে দেখায়। ভুল হলে মুছে নয়, স্টক অ্যাডজাস্টমেন্ট দিয়ে সংশোধন করুন।</div>
    </div><div class="entry-foot"><div class="foot-btns" style="margin-left:auto;"><button class="btn btn-outline" onclick="closeModal()">বাতিল</button><button class="btn btn-gold" onclick="saveDamage()">💾 সংরক্ষণ</button></div></div>`);
    document.getElementById('modalBox').className = 'modal entry-modal';
    ioPick();
  };
  window.saveDamage = function(){
    const p = ctx && ctx.p; if(!p) return alert('পণ্য বাছুন');
    const r = ioBaseQty(); if(r.err) return alert(r.err);
    const lot = ioLotSel(), lotRowShown = el('io_lotRow').style.display!=='none';
    if(lotRowShown && !lot && val('io_lot')!=='none') return alert('লট বাছুন');
    if(r.base > p.stock + 1e-9) return alert(`স্টকের (${p.stock}) বেশি ড্যামেজ দেওয়া যায় না`);
    if(lot && r.base > lot.qty + 1e-9) return alert(`এই লটে মাত্র ${lot.qty} পিস আছে`);
    if(lotRowShown && !lot && r.base > TL.unassigned(p) + 1e-9) return alert(`"লট ছাড়া" স্টকে মাত্র ${TL.unassigned(p)} পিস আছে`);
    const reason = val('io_reason').trim(); if(!reason) return alert('কারণ লিখুন');
    const date = val('io_date') || todayStr(), id = genId(), c = ioCost(p, lot), loss = UE.mul(r.base, c, 2), info = UE.unitsOf(p);
    const batch = erpBatch('DMG'+id);
    batch.update(fsDB.collection('erp_products').doc(String(p.id)), {stock:_incQ(-r.base)});
    logStockMove(batch, {productId:p.id, qty:-r.base, type:'damage', refType:'damage', refId:id, date, lot: lot?{shade:lot.shade, batch:lot.batch, cost:c}:undefined});
    batch.set(fsDB.collection('erp_damage').doc(String(id)), {id, date, type:val('io_dtype'), productId:p.id, lotId:lot?lot.id:'', shade:lot?lot.shade||'':'', batch:lot?lot.batch||'':'',
      baseQty:r.base, unit:info.base, sft: TL.isTile(p) ? UE.convert(p, r.base, info.base, 'SFT', 4) : null, costPerBase:c, loss, reason, person:val('io_person').trim(), status:'active', by:currentUser?currentUser.name:'', createdAt:new Date().toISOString()});
    logAudit('ড্যামেজ এন্ট্রি', `${p.name}: ${r.base} ${info.base} — ক্ষতি ${money(loss)} (${reason})`);
    closeModal(); fireWrite(batch.commit(), 'ড্যামেজ এন্ট্রি'); ctx = null;
  };

  /* ---------- স্টক অ্যাডজাস্টমেন্ট ---------- */
  window.ioToggleAdj = function(){
    if(!ctx || ctx.mode!=='adjust') return; const k = val('io_kind'), p = ctx.p; const tile = p && TL.isTile(p);
    const show = (id,on)=>{ const e = el(id); if(e) e.style.display = on?'':'none'; };
    show('io_newlot', tile && (k==='opening'||k==='in'||k==='assign'));
    show('io_costRow', k==='opening'||k==='in'||k==='assign');
    show('io_countInfo', k==='count');
    const lr = el('io_lotRow'); if(lr && tile){ lr.style.display = (k==='opening'||k==='in'||k==='assign') ? 'none' : ((TL.lotsOf(p.id).length||TL.unassigned(p)>0) ? '' : 'none'); }
    ioCalc();
  };
  window.openAdjustModal = function(pid){
    if(!hasAccess('manager')){ alert('স্টক অ্যাডজাস্টমেন্ট শুধু ম্যানেজার/এডমিন দিতে পারেন।'); return; }
    ctx = {mode:'adjust', p:null};
    openModal(`<div class="entry-head"><h3>🔧 স্টক অ্যাডজাস্টমেন্ট</h3></div><div class="entry-body">
      <div class="form-row full"><label>ধরন</label><select id="io_kind" onchange="ioPick()">${ADJ_KINDS.map(([k,l])=>`<option value="${k}">${l}</option>`).join('')}</select></div>
      ${ioPickerHtml(pid)}
      <div class="form-row" id="io_newlot" style="display:none;"><div><label>শেড (টাইলস, ঐচ্ছিক)</label><input id="io_shade"></div><div><label>ব্যাচ (টাইলস, ঐচ্ছিক)</label><input id="io_batch"></div></div>
      <div class="form-row"><div><label>একক</label><select id="io_unit" onchange="ioCalc()"></select></div><div><label>পরিমাণ (গণনার ক্ষেত্রে: গণনা করা মোট)</label><input id="io_qty" type="number" step="any" min="0" oninput="ioCalc()"></div></div>
      <div class="form-row full"><label>+ খুচরা (প্রধান এককে, ঐচ্ছিক)</label><input id="io_extra" type="number" step="any" min="0" oninput="ioCalc()"></div>
      <div id="io_calc" style="font-size:13px;margin:-2px 0 4px;"></div><div id="io_countInfo" style="font-size:13px;margin-bottom:6px;display:none;"></div>
      <div class="form-row full" id="io_costRow" style="display:none;"><label>প্রতি প্রধান-এককে কস্ট (ঐচ্ছিক — ফাঁকা হলে বর্তমান গড় কস্ট)</label><input id="io_cost" type="number" step="any" min="0"></div>
      <div class="form-row"><div><label>তারিখ</label><input id="io_date" type="date" value="${todayStr()}"></div><div><label>কারণ (বাধ্যতামূলক)</label><input id="io_reason" placeholder="যেমন: গণনায় পাওয়া গেছে"></div></div>
      <div class="set-note">প্রতিটি অ্যাডজাস্টমেন্ট অডিট-লগে ও স্টক-লেজারে থাকে এবং পরে মোছা যায় না।</div>
    </div><div class="entry-foot"><div class="foot-btns" style="margin-left:auto;"><button class="btn btn-outline" onclick="closeModal()">বাতিল</button><button class="btn btn-gold" onclick="saveAdjust()">💾 সংরক্ষণ</button></div></div>`);
    document.getElementById('modalBox').className = 'modal entry-modal';
    ioPick();
  };
  window.saveAdjust = function(){
    const p = ctx && ctx.p; if(!p) return alert('পণ্য বাছুন');
    const kind = val('io_kind'), tile = TL.isTile(p), info = UE.unitsOf(p);
    const r = ioBaseQty(); if(r.err) return alert(r.err);
    const reason = val('io_reason').trim(); if(!reason) return alert('কারণ লিখুন');
    const date = val('io_date') || todayStr(), id = genId();
    const lot = ioLotSel(), lotShown = el('io_lotRow').style.display!=='none';
    let dir, q = r.base, lotInfo, systemQty = null, countedQty = null, lotOnly = false, costIn = Number(val('io_cost'))||0;
    const newShade = tile ? (val('io_shade')||'').trim() : '', newBatch = tile ? (val('io_batch')||'').trim() : '';
    if(kind==='opening' || kind==='in'){ dir = 'in'; if(newShade||newBatch) lotInfo = {shade:newShade, batch:newBatch, cost: costIn>0?costIn:(Number(p.buyPrice)||0)}; }
    else if(kind==='out'){
      dir = 'out'; if(q > p.stock + 1e-9) return alert(`স্টকের (${p.stock}) বেশি কমানো যায় না`);
      if(lot){ if(q > lot.qty + 1e-9) return alert(`এই লটে মাত্র ${lot.qty} পিস আছে`); lotInfo = {shade:lot.shade, batch:lot.batch}; }
      else if(lotShown && q > TL.unassigned(p) + 1e-9) return alert(`"লট ছাড়া" স্টকে মাত্র ${TL.unassigned(p)} পিস আছে`);
    }
    else if(kind==='count'){
      systemQty = lot ? lot.qty : (lotShown ? TL.unassigned(p) : p.stock); countedQty = q;
      const diff = UE.sub(q, systemQty, 6); if(diff===0){ alert('গণনা ও সিস্টেমের স্টক মিলে গেছে — কিছু বদলানোর দরকার নেই।'); return; }
      dir = diff>0 ? 'in' : 'out'; q = Math.abs(diff);
      if(lot) lotInfo = {shade:lot.shade, batch:lot.batch};
      if(dir==='out' && q > p.stock + 1e-9) return alert('পার্থক্য স্টকের চেয়ে বেশি');
    }
    else if(kind==='assign'){
      if(!tile) return alert('শেড/ব্যাচ বরাদ্দ শুধু টাইলস পণ্যে');
      if(!newShade && !newBatch) return alert('শেড বা ব্যাচ নম্বর দিন');
      if(q > TL.unassigned(p) + 1e-9) return alert(`"লট ছাড়া" স্টকে মাত্র ${TL.unassigned(p)} পিস আছে`);
      dir = 'in'; lotOnly = true; lotInfo = {shade:newShade, batch:newBatch, cost: costIn>0?costIn:(Number(p.buyPrice)||0)};
    }
    const batch = erpBatch('ADJ'+id);
    const cost = lotInfo && lotInfo.cost!=null ? lotInfo.cost : (lot?TL.lotCost(lot):(costIn>0?costIn:(Number(p.buyPrice)||0)));
    if(!lotOnly) batch.update(fsDB.collection('erp_products').doc(String(p.id)), {stock:_incQ(dir==='in'?q:-q)});
    logStockMove(batch, {productId:p.id, qty: dir==='in'?q:-q, type: kind==='opening'?'opening':'adjustment', refType:'adjust', refId:id, date, lot:lotInfo, lotOnly});
    // নতুন কস্টে স্টক বাড়লে গড় ক্রয়মূল্য (WAC) হালনাগাদ — ক্রয়ের মতোই
    if(dir==='in' && !lotOnly && costIn>0){
      const fs = p.stock + q, val_ = Math.max(0,p.stock)*(p.buyPrice||0) + q*costIn;
      if(fs>0) batch.update(fsDB.collection('erp_products').doc(String(p.id)), {buyPrice: Math.round(val_/fs*100)/100});
    }
    batch.set(fsDB.collection('erp_stock_adjustments').doc(String(id)), {id, date, kind, productId:p.id, lotId:(lotInfo?Ledger.lotId(p.id, lotInfo.shade, lotInfo.batch):''), shade:lotInfo?lotInfo.shade||'':'', batch:lotInfo?lotInfo.batch||'':'',
      direction:dir, baseQty:q, unit:info.base, costPerBase:cost, value:UE.mul(q, cost, 2), lotOnly, systemQty, countedQty, reason, by:currentUser?currentUser.name:'', createdAt:new Date().toISOString()});
    logAudit('স্টক অ্যাডজাস্টমেন্ট ('+kind+')', `${p.name}: ${dir==='in'?'+':'−'}${q} ${info.base} — ${reason}`);
    closeModal(); fireWrite(batch.commit(), 'স্টক অ্যাডজাস্টমেন্ট'); ctx = null;
  };
  root.__ioCtx = () => ctx;
})(typeof window!=='undefined' ? window : globalThis);
