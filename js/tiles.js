/* tiles.js — টাইলস: লট (Shade/Batch), কাটিং ও রেমন্যান্ট সহায়ক (৩.১৯, ধাপ ৩)
   স্টক-মূল পরিমাণ পিসে। লট = পণ্যের মোট স্টকের একটি ভাগ (erp_product_lots); লটে না-থাকা অংশ = "লট ছাড়া" (পুরনো স্টক)।
   রেমন্যান্ট = আলাদা স্টক (erp_remnants, SFT-এ) — পূর্ণ টাইলসের স্টকের সাথে কখনো মেশে না। */
(function(root){
  'use strict';
  const U = () => root.UE, D = () => root.DB;
  const TL = {};
  TL.isTile = p => !!(p && p.conv && p.conv.type==='tile');
  TL.spp = p => U().tileCalc(p.conv.tile).sftPerPiece;
  /* এই পরিমাণ (SFT)-এর নিচের অবশিষ্টাংশ রেমন্যান্ট নয়, অপচয়। সেটিংসে "remnantMinSft"; ডিফল্ট ১ */
  TL.minRemnant = () => { const s = D() && D().settings; const v = s && s.remnantMinSft; return (v!=null && v!=='' && isFinite(Number(v)) && Number(v)>=0) ? Number(v) : 1; };
  TL.lotsOf = pid => ((D().lots)||[]).filter(l=>String(l.productId)===String(pid) && Number(l.qty)>1e-9)
        .sort((a,b)=>String(a.receivedAt||'').localeCompare(String(b.receivedAt||'')) || String(a.id).localeCompare(String(b.id)));
  TL.lotCost = l => (l && Number(l.qty)>0) ? U().round(Number(l.value)/Number(l.qty), 4) : 0;
  TL.lotLabel = l => `শেড ${l.shade||'-'} • ব্যাচ ${l.batch||'-'}`;
  TL.findLot = id => ((D().lots)||[]).find(l=>l.id===id) || null;
  /* পণ্যের যে স্টক কোনো লটে নেই (পুরনো/লট-ছাড়া) */
  TL.unassigned = p => { const sum = ((D().lots)||[]).filter(l=>String(l.productId)===String(p.id)).reduce((s,l)=>U().add(s, Math.max(0,Number(l.qty)||0), 6), 0); return Math.max(0, U().sub(Number(p.stock)||0, sum, 6)); };
  /* ডিফল্ট লট: কার্টে এই পণ্যের আগের লাইনের শেড থাকলে সেই শেডের লট (একই শেড অগ্রাধিকার), নাহলে সবচেয়ে পুরনো লট (FIFO) */
  TL.defaultLot = (p, cartLines) => {
    const lots = TL.lotsOf(p.id); if(!lots.length) return null;
    const used = (cartLines||[]).filter(l=>String(l.productId)===String(p.id) && l.lotId).map(l=>TL.findLot(l.lotId)).filter(Boolean);
    if(used.length){ const sameShade = lots.find(l=>String(l.shade||'')===String(used[0].shade||'')); if(sameShade) return sameShade; }
    return lots[0];
  };
  TL.shadeMismatch = (p, lot, cartLines) => {
    if(!lot) return null;
    const other = (cartLines||[]).filter(l=>String(l.productId)===String(p.id) && l.lotId && l.shade!=null && String(l.shade)!==String(lot.shade||''));
    return other.length ? other[0].shade : null;
  };
  TL.remnantsOf = pid => ((D().remnants)||[]).filter(r=>String(r.productId)===String(pid) && r.status==='available' && Number(r.remainingSft)>1e-9);

  /* কাটিং পরিকল্পনা (খাঁটি গণনা): soldSft SFT বিক্রি। পূর্ণ পিস + (ভগ্নাংশ থাকলে) ১টি পিস কেটে। */
  TL.planCut = (p, soldSft, o) => {
    o = o || {}; const spp = TL.spp(p); const M = U();
    const sft = Number(soldSft);
    const full = Math.floor(M.div(sft, spp, 6) + 1e-9);
    const partial = M.round(M.sub(sft, M.mul(full, spp, 6), 6), 4);
    if(partial <= 1e-6) return {needsCut:false, fullPieces:full, partialSft:0, soldSft:sft, spp};
    const remaining = M.round(M.sub(spp, partial, 6), 4);       // কাটা পিসের বাকি অংশ
    const waste = Math.min(Math.max(0, Number(o.waste)||0), remaining);
    let rem = M.round(M.sub(remaining, waste, 6), 4), wasteTotal = waste;
    const min = o.minRemnant!=null ? o.minRemnant : TL.minRemnant();
    if(rem>0 && rem < min){ wasteTotal = M.round(M.add(waste, rem, 6), 4); rem = 0; }   // সীমার নিচে → অপচয়
    return {needsCut:true, fullPieces:full, partialSft:partial, consumedPieces:1, remnantSft:rem, wasteSft:wasteTotal, soldSft:sft, spp,
            soldPieceEq: M.div(partial, spp, 6), remnantPieceEq: M.div(rem, spp, 6)};
  };
  TL.safeId = s => String(s).replace(/[\/\\\s#?\[\]]+/g,'_');
  /* 📦 পণ্যের লট ও রেমন্যান্ট তালিকা (শুধু দেখা) */
  TL.showLots = function(pid){
    const p = D().products.find(x=>x.id==pid); if(!p || !TL.isTile(p)) return;
    const M = U(), mgr = hasAccess('manager'), spp = TL.spp(p);
    const f = n => { const b = M.breakdown(p, n, ['বক্স']).filter(x=>x.qty!==0).map(x=>`${M.round(x.qty,3)} ${x.unit}`).join(' + '); return `${M.round(n,3)} পিস${b?` (${b})`:''} • ${M.convert(p,n,p.unit,'SFT',2)} SFT`; };
    const lots = ((D().lots)||[]).filter(l=>String(l.productId)===String(pid) && Number(l.qty)>1e-9).sort((a,b)=>String(a.receivedAt||'').localeCompare(String(b.receivedAt||'')));
    const un = TL.unassigned(p), rems = TL.remnantsOf(pid);
    const rows = lots.map(l=>`<tr><td>${esc(l.shade||'-')}</td><td>${esc(l.batch||'-')}</td><td>${esc(l.receivedAt||'')}</td><td class="num">${f(l.qty)}</td>${mgr?`<td class="num">${money(TL.lotCost(l))}</td>`:''}</tr>`).join('')
      + (un>0?`<tr><td colspan="3">লট ছাড়া (পুরনো স্টক)</td><td class="num">${f(un)}</td>${mgr?'<td></td>':''}</tr>`:'');
    const rrows = rems.map(r=>`<tr><td>${esc(r.shade||'-')}</td><td>${esc(r.batch||'-')}</td><td class="num">${M.round(r.remainingSft,4)} SFT</td><td>${esc(r.location||'')}</td></tr>`).join('');
    openModal(`<div class="entry-head"><h3>📦 ${esc(p.name)} — লট ও রেমন্যান্ট</h3></div><div class="entry-body">
      <div style="font-size:12.5px;color:var(--muted);margin-bottom:6px;">মোট স্টক: <b>${f(p.stock)}</b> • ১ পিস = ${spp} SFT</div>
      <div class="tbl-wrap"><table><tr><th>শেড</th><th>ব্যাচ</th><th>প্রাপ্তি</th><th class="num">স্টক</th>${mgr?'<th class="num">কস্ট/পিস</th>':''}</tr>${rows||'<tr><td colspan="5" style="color:var(--muted);">কোনো লট নেই</td></tr>'}</table></div>
      <h4 style="margin:12px 0 4px;">✂️ রেমন্যান্ট (আলাদা স্টক — পূর্ণ টাইলসের সাথে মেশে না)</h4>
      <div class="tbl-wrap"><table><tr><th>শেড</th><th>ব্যাচ</th><th class="num">অবশিষ্ট</th><th>জায়গা</th></tr>${rrows||'<tr><td colspan="4" style="color:var(--muted);">কোনো রেমন্যান্ট নেই</td></tr>'}</table></div>
    </div><div class="entry-foot"><div class="foot-btns" style="margin-left:auto;"><button class="btn btn-outline" onclick="closeModal()">বন্ধ</button></div></div>`);
    document.getElementById('modalBox').className = 'modal entry-modal';
  };
  root.showTileLots = TL.showLots;
  root.TL = TL;
  if(typeof module!=='undefined' && module.exports) module.exports = TL;
})(typeof window!=='undefined' ? window : globalThis);
