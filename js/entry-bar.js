/* ================= POS-স্টাইল এন্ট্রি বার (শেয়ার্ড — সেল ও পারচেজ দুটোতেই) =================
   পণ্য-খোঁজা/বাছাই, কার্ট-লাইন রেন্ডার, কিবোর্ড-ফ্লো (↑↓ Enter), এবং
   ক্রয়-ফর্ম থেকে নতুন পণ্য কুইক-ক্রিয়েট। sales.js ও purchase.js উভয়েই
   এই ফাইলের ফাংশন ব্যবহার করে (ENTRY_CFG দিয়ে)। */

/* =====================================================================
   POS-স্টাইল দ্রুত এন্ট্রি (বিক্রয় ও ক্রয় — দুটোতেই একই কোড)
   -------------------------------------------------------------------
   একটাই এন্ট্রি বার: পণ্য লিখুন → ↑/↓ দিয়ে তালিকা থেকে বাছাই → Enter → পরিমাণ
   → Enter = লাইনটা নিচের তালিকায় যোগ হয়ে কার্সর আবার "পণ্য" ঘরে ফিরে আসে।
   খালি পণ্য-ঘরে Enter চাপলে কার্সর সরাসরি "জমা" ঘরে চলে যায়।
   নিচের তালিকায় প্রতিটা লাইনের পাশে ✏️ এডিট ও 🗑️ মুছুন বাটন থাকে।
   মাউস/টাচে তালিকার আইটেমে ট্যাপ করলেও সাথে সাথে বাছাই হয়।
   ===================================================================== */
function productSuggestMatches(query){
  const q = query.trim().toLowerCase();
  let res;
  if(!q) res = [...DB.products].sort((a,b)=>String(a.name).localeCompare(String(b.name),'bn'));
  else {
    const words = q.split(/\s+/).filter(Boolean);
    res = DB.products.filter(p=>{
      const hay = [p.name, p.brand, p.size, p.color, p.shelf, p.code].filter(Boolean).join(' ').toLowerCase();
      return words.every(w=>hay.includes(w));
    });
  }
  const limit = q ? 30 : 50;
  const out = res.slice(0, limit); out.more = res.length > limit;
  return out;
}
function productShort(p){
  const bits = [p.brand, p.size, p.color].filter(Boolean).join(' ');
  return p.name + (bits ? ' — ' + bits : '');
}
const ENTRY_CFG = {
  sale:     { pre:'saleEnt',  cart:()=>saleCart,     price:p=>p.sellPrice, priceLbl:'বিক্রয়মূল্য', recalc:()=>calcSaleTotal(),     renderList:()=>renderSaleLines(),     paidId:'sf_paid' },
  purchase: { pre:'purchEnt', cart:()=>purchaseCart, price:p=>p.buyPrice,  priceLbl:'গড় ক্রয়মূল্য',   recalc:()=>calcPurchaseTotal(), renderList:()=>renderPurchaseLines(), paidId:'pf2_paid' }
};
const entryState = { sale:{productId:'',active:0,matches:[]}, purchase:{productId:'',active:0,matches:[]} };
/* বিক্রয় লাইনের দর: লাইনে নিজস্ব দর (দাম এডিট করা হলে) থাকলে সেটা, নাহলে পণ্যের নির্ধারিত বিক্রয়মূল্য */
function salePriceOf(l, p){ return (l && l.price!=null && !isNaN(Number(l.price)) && Number(l.price)>0) ? Number(l.price) : (p ? p.sellPrice : 0); }
function eEl(kind, suf){ return document.getElementById(ENTRY_CFG[kind].pre + suf); }
function entryReset(kind){ entryState[kind] = {productId:'', active:0, matches:[], unit:'main'}; const u = eEl(kind,'Unit'); if(u){ u.classList.add('hidden'); u.innerHTML=''; } entrySetupTile(kind); }
function entryProduct(kind){ const st = entryState[kind]; return st.productId ? DB.products.find(x=>x.id==st.productId) : null; }
function entryBase(p){ return UE.unitsOf(p).base; }
function entryUnitName(kind){   // নির্বাচিত এককের নাম ('main' = প্রধান একক; 'alt' = পুরনো বিকল্প একক)
  const p = entryProduct(kind), st = entryState[kind]; if(!p) return '';
  const base = entryBase(p);
  if(!st.unit || st.unit==='main') return base;
  if(st.unit==='alt') return p.altUnit || base;
  return st.unit;
}
function entryFactor(kind){     // ১ নির্বাচিত একক = কত প্রধান একক (শুধু দেখানোর জন্য আনুমানিক; হিসাব UE দিয়ে)
  const p = entryProduct(kind); if(!p) return 1;
  const n = entryUnitName(kind), base = entryBase(p); if(n===base) return 1;
  try{ return UE.convert(p, 1, n, base, 6); }catch(e){ return 1; }
}
function entryBaseQty(kind, qEnt){ const p = entryProduct(kind); if(!p) return 0; return UE.toBase(p, qEnt, entryUnitName(kind), 6); }
/* একটি এককের ডিফল্ট দাম — পণ্যে ওই এককের আলাদা দাম থাকলে সেটা, নাহলে প্রধান এককের দাম থেকে রূপান্তর */
function entryUnitDefaultPrice(kind, p, unitName){
  const base = entryBase(p); const bp = kind==='purchase' ? p.buyPrice : p.sellPrice;
  if(unitName===base) return r2(bp);
  const u = UE.findUnit(p, unitName);
  if(kind==='sale' && u && Number(u.sell)>0) return r2(u.sell);
  try{ return UE.priceFor(p, bp, base, unitName, 2); }catch(e){ return r2(bp); }
}
/* টাইলসে ভগ্নাংশ-পিস (SFT যা পূর্ণ পিসে মেলে না) এই ধাপে আটকানো হয় — কাটিং/রেমন্যান্ট পরের ধাপে। বার্তা ফেরত দেয়, ঠিক থাকলে '' */
function entryFractionMsg(p, baseQty, unitName){
  if(!(p && p.conv && p.conv.type==='tile')) return '';
  if(Math.abs(baseQty - Math.round(baseQty)) < 1e-6) return '';
  const spp = UE.tileCalc(p.conv.tile).sftPerPiece;
  const lo = Math.floor(baseQty), hi = Math.ceil(baseQty);
  return `${unitName} অনুযায়ী ${r2(baseQty)} পিস হয় — পূর্ণ পিস নয়। কেটে অংশ বিক্রি পরের ধাপে (কাটিং/রেমন্যান্ট) আসছে। নিকটতম পূর্ণ পিস: ${lo} পিস = ${UE.round(lo*spp,4)} SFT, অথবা ${hi} পিস = ${UE.round(hi*spp,4)} SFT।`;
}
/* পণ্যে বিকল্প একক থাকলে এন্ট্রি বারে একক-নির্বাচক দেখায় (ক্রয়ে ডিফল্ট = বিকল্প একক, বিক্রয়ে = প্রধান একক) */
function entrySetupUnit(kind, defaultUnit){
  const p = entryProduct(kind), sel = eEl(kind,'Unit'); if(!sel) return;
  const info = p ? UE.unitsOf(p) : {base:'',units:[]};
  const others = info.units.filter(u=>u.name!==info.base);
  if(p && others.length){
    sel.innerHTML = `<option value="main">${esc(info.base)}</option>` + others.map(u=>`<option value="${esc(u.name)}">${esc(u.name)}</option>`).join('');
    let pick = 'main';
    if(defaultUnit==='alt'){ const first = others.find(u=>u.name!=='SFT') || others[0]; pick = first.name; }
    else if(defaultUnit && defaultUnit!=='main'){ pick = others.some(u=>u.name===defaultUnit) ? defaultUnit : 'main'; }
    sel.classList.remove('hidden'); entryState[kind].unit = pick; sel.value = pick;
  } else { sel.classList.add('hidden'); sel.innerHTML=''; entryState[kind].unit = 'main'; }
  entryToggleExtra(kind);
}
/* বক্স/ব্যাগ-জাতীয় বড় একক বাছলে "+ খুচরা" ঘর (প্রধান এককে) দেখায় — যেমন ২ বক্স + ১ পিস */
function entryToggleExtra(kind){
  const ex = eEl(kind,'Extra'); if(!ex) return;
  const p = entryProduct(kind); const show = !!(p && UE.isBulkUnit(p, entryUnitName(kind)));
  ex.classList.toggle('hidden', !show); if(!show) ex.value = '';
  if(show) ex.placeholder = '+ ' + entryBase(p);
}
function entryShownPrice(kind, p){   // নির্বাচিত এককে প্রতি-একক ডিফল্ট দাম
  return entryUnitDefaultPrice(kind, p, entryUnitName(kind));
}
function entryUnitChanged(kind){
  const st = entryState[kind], sel = eEl(kind,'Unit'), p = entryProduct(kind); if(!p) return;
  const oldName = entryUnitName(kind), base = entryBase(p);
  st.unit = sel.value;
  const newName = entryUnitName(kind);
  if(kind==='purchase'){ const pe = eEl(kind,'Price'); const v = Number(pe.value); if(pe.value!=='' && !isNaN(v)){ try{ pe.value = UE.priceFor(p, v, oldName, newName, 2); }catch(e){} } }
  else eEl(kind,'Price').value = can('editPrice') ? entryShownPrice(kind,p) : money(entryShownPrice(kind,p));
  entryToggleExtra(kind);
  entryUpdateSub(kind);
  const q = eEl(kind,'Qty'); q.focus(); q.select();
}
/* ---------- টাইলস: লট নির্বাচন, রেমন্যান্ট, কাটিং ---------- */
function isTileP(p){ return typeof TL!=='undefined' && TL.isTile(p); }   // tiles.js না থাকলেও এন্ট্রি বার আগের মতো চলবে
function entryCartLotUse(lotId){      // কার্টে এই লট থেকে কত পিস ব্যবহার (কাটা লাইনে কাটতে ব্যবহৃত পূর্ণ পিস)
  return saleCart.filter(l=>l.lotId===lotId && !l.remnantId).reduce((s,l)=>UE.add(s, l.cut ? l.cut.pieces : l.qty, 6), 0);
}
function entryCartNoLotUse(pid){
  return saleCart.filter(l=>l.productId==pid && !l.lotId && !l.remnantId).reduce((s,l)=>UE.add(s, l.cut ? l.cut.pieces : l.qty, 6), 0);
}
function entryCartRemUse(rid){ return saleCart.filter(l=>l.remnantId===rid).reduce((s,l)=>UE.add(s, Number(l.dispQty)||0, 6), 0); }
function entrySetupTile(kind){
  const p = entryProduct(kind), tile = isTileP(p);
  if(kind==='purchase'){
    ['Shade','Batch'].forEach(x=>{ const e = eEl(kind,x); if(e){ e.classList.toggle('hidden', !tile); if(!tile) e.value=''; } });
    if(tile){
      const lots = (DB.lots||[]).filter(l=>String(l.productId)===String(p.id));
      const uniq = f => Array.from(new Set(lots.map(l=>l[f]).filter(Boolean)));
      const dls = document.getElementById('dlShades'), dlb = document.getElementById('dlBatches');
      if(dls) dls.innerHTML = uniq('shade').map(x=>`<option value="${esc(x)}">`).join('');
      if(dlb) dlb.innerHTML = uniq('batch').map(x=>`<option value="${esc(x)}">`).join('');
    }
    return;
  }
  const wrap = document.getElementById('saleEntLotWrap'), sel = eEl('sale','Lot'), cutBox = document.getElementById('saleEntCut');
  if(cutBox){ cutBox.classList.add('hidden'); }
  if(!wrap || !sel) return;
  if(!tile){ wrap.classList.add('hidden'); sel.innerHTML=''; return; }
  const lots = TL.lotsOf(p.id), un = TL.unassigned(p), rems = TL.remnantsOf(p.id), mgr = hasAccess('manager');
  if(!lots.length && !rems.length){ wrap.classList.add('hidden'); sel.innerHTML=''; return; }
  const fmt = n => { const b = UE.breakdown(p, n, ['বক্স']).filter(x=>x.qty!==0).map(x=>`${UE.round(x.qty,3)} ${x.unit}`).join(' + '); return `${n} পিস${b?` (${b})`:''}`; };
  let h = lots.map(l=>`<option value="lot:${esc(l.id)}">${esc(TL.lotLabel(l))} — ${fmt(UE.sub(l.qty, entryCartLotUse(l.id), 6))}${mgr?` • কস্ট ${money(TL.lotCost(l))}/পিস`:''}</option>`).join('');
  if(un>0) h += `<option value="none">লট ছাড়া (পুরনো স্টক) — ${fmt(UE.sub(un, entryCartNoLotUse(p.id), 6))}</option>`;
  if(rems.length) h += `<optgroup label="✂️ রেমন্যান্ট (কাটা অংশ — আলাদা স্টক)">` + rems.map(r=>`<option value="rem:${esc(r.id)}">শেড ${esc(r.shade||'-')} ব্যাচ ${esc(r.batch||'-')} — ${UE.sub(r.remainingSft, entryCartRemUse(r.id), 4)} SFT${r.location?' • '+esc(r.location):''}</option>`).join('') + `</optgroup>`;
  sel.innerHTML = h;
  const def = TL.defaultLot(p, saleCart);
  sel.value = def ? 'lot:'+def.id : (un>0 ? 'none' : (rems[0] ? 'rem:'+rems[0].id : ''));
  wrap.classList.remove('hidden');
}
function entryLotChanged(kind){
  const p = entryProduct(kind); if(!p) return;
  const v = eEl(kind,'Lot').value;
  if(v.startsWith('rem:')){
    const r = (DB.remnants||[]).find(x=>x.id===v.slice(4));
    const u = eEl(kind,'Unit'); if(u && !u.classList.contains('hidden')){ u.value='SFT'; entryUnitChanged(kind); }
    if(r){ eEl(kind,'Qty').value = UE.sub(r.remainingSft, entryCartRemUse(r.id), 4); }
  }
  entryUpdateSub(kind);
}
/* কাটিং-প্রিভিউ: বিক্রয়ে টাইলসের পরিমাণ ভগ্নাংশ-পিস হলে (যেমন ২ SFT) */
function entryCutPlan(kind){
  if(kind!=='sale') return null; const p = entryProduct(kind); if(!isTileP(p)) return null;
  const sel = eEl('sale','Lot'); if(sel && sel.value.startsWith('rem:')) return null;
  const qEnt = Number(eEl(kind,'Qty').value)||0; if(qEnt<=0) return null;
  let tot; try{ tot = UE.add(entryBaseQty(kind,qEnt), entryExtraQty(kind), 6); }catch(e){ return null; }
  if(Math.abs(tot-Math.round(tot))<1e-6) return null;
  const waste = Number((document.getElementById('saleEntCutWaste')||{}).value)||0;
  return TL.planCut(p, UE.convert(p, tot, entryBase(p), 'SFT', 4), {waste});
}
function entryCutPanel(kind){
  const box = document.getElementById('saleEntCut'); if(!box) return;
  const plan = entryCutPlan(kind);
  if(!plan){ box.classList.add('hidden'); return; }
  const t = document.getElementById('saleEntCutTxt');
  t.innerHTML = `✂️ <b>কেটে বিক্রি</b>: ${plan.fullPieces>0?`${plan.fullPieces} পূর্ণ পিস + `:''}১টি পিস কেটে <b>${plan.partialSft} SFT</b> • অবশিষ্ট ${UE.round(plan.spp-plan.partialSft,4)} SFT → `
    + (plan.remnantSft>0 ? `<b>${plan.remnantSft} SFT রেমন্যান্ট স্টকে যাবে</b>` : '<b>রেমন্যান্ট হবে না</b>') + (plan.wasteSft>0 ? ` • অপচয় <b>${plan.wasteSft} SFT</b>${plan.remnantSft===0?` (সীমা ${TL.minRemnant()} SFT-এর নিচে)`:''}` : '');
  box.classList.remove('hidden');
}
function entryUseWholesale(kind){
  const p = entryProduct(kind); if(!p || !(Number(p.wholesaleSell)>0)) return;
  const uName = entryUnitName(kind), base = entryBase(p);
  eEl(kind,'Price').value = uName===base ? Number(p.wholesaleSell) : UE.priceFor(p, Number(p.wholesaleSell), base, uName, 2);
  entryUpdateSub(kind);
}
function entryHideSugg(kind){ const b = eEl(kind,'Sugg'); if(b){ b.classList.add('hidden'); b.innerHTML=''; } }
function entrySuggOpen(kind){ const b = eEl(kind,'Sugg'); return !!(b && !b.classList.contains('hidden') && entryState[kind].matches.length); }
function entryRenderSugg(kind){
  const st = entryState[kind], box = eEl(kind,'Sugg'), cfg = ENTRY_CFG[kind];
  if(!box) return;
  const newRow = kind==='purchase'
    ? `<div class="sugg-new" onmousedown="event.preventDefault();openQuickProduct()">➕ ${eEl(kind,'Prod').value.trim()?`"${esc(eEl(kind,'Prod').value.trim())}" নামে `:''}নতুন পণ্য যোগ করুন</div>` : '';
  if(!st.matches.length){ box.innerHTML = newRow + '<div class="sugg-empty">কোনো পণ্য পাওয়া যায়নি</div>'; box.classList.remove('hidden'); return; }
  box.innerHTML = newRow + st.matches.map((p,idx)=>{
    const bits = [p.brand, p.size, p.color].filter(Boolean).join(' ');
    const stockColor = p.stock<=0 ? 'var(--danger-text)' : (p.stock<=p.lowStock ? 'var(--amber-2)' : 'var(--success)');
    return `<div class="sugg-row ${idx===st.active?'active':''}" data-idx="${idx}"
        onmousedown="event.preventDefault();entryPick('${kind}',${p.id})"
        onmouseenter="entrySetActive('${kind}',${idx},false)">
      <div class="sugg-name">${esc(p.name)}${bits?` <span class="sugg-bits">— ${esc(bits)}</span>`:''}${p.code?` <span class="sugg-bits">#${esc(p.code)}</span>`:''}</div>
      <div class="sugg-meta"><span class="sugg-price">${cfg.priceLbl} ${money(cfg.price(p))}</span><span class="sugg-stock" style="color:${stockColor};">স্টক: ${p.stock} ${esc(p.unit||'')}</span></div>
    </div>`;
  }).join('') + (st.matches.more ? '<div class="sugg-empty">আরও পণ্য আছে — নাম লিখে খুঁজুন</div>' : '');
  box.classList.remove('hidden');
}
function entrySetActive(kind, idx, scroll){
  const st = entryState[kind], box = eEl(kind,'Sugg'); if(!box) return;
  st.active = idx; st.navigated = true;
  box.querySelectorAll('.sugg-row').forEach((r,i)=>{
    r.classList.toggle('active', i===idx);
    if(scroll && i===idx) r.scrollIntoView({block:'nearest'});
  });
}
/* পণ্য-ঘরে ক্লিক/ফোকাস করলেই তালিকা খোলে — তাই মাউসে ক্লিক করে ↑ ↓ দিয়েও বাছাই করা যায় */
function entryOpenList(kind){
  const st = entryState[kind], inp = eEl(kind,'Prod'); if(!inp) return;
  const p = entryProduct(kind);
  let list;
  if(p){ const base = productSuggestMatches(''); list = [p, ...base.filter(x=>x.id!==p.id)]; list.more = base.more; }
  else list = productSuggestMatches(inp.value);
  st.matches = list; st.active = 0; st.navigated = false;
  entryRenderSugg(kind);
}
/* ক্রয় এন্ট্রির সময়ই নতুন পণ্য তৈরি — স্টক পেজে না গিয়ে। স্টক ০ দিয়ে তৈরি হয়; এই ক্রয়ই স্টক বাড়াবে। */
function openQuickProduct(){
  const panel = document.getElementById('purchNewProd'); if(!panel) return;
  const txt = eEl('purchase','Prod').value.trim();
  panel.classList.remove('hidden'); entryHideSugg('purchase');
  const n = document.getElementById('np_name');
  if(txt && !entryState.purchase.productId) n.value = txt;
  setTimeout(()=>{ (n.value ? document.getElementById('np_buy') : n).focus(); panel.scrollIntoView({block:'nearest', behavior:'smooth'}); }, 40);
}
function closeQuickProduct(){
  const panel = document.getElementById('purchNewProd'); if(!panel) return;
  panel.classList.add('hidden');
  ['np_name','np_buy','np_sell','np_brand','np_size','np_color','np_shelf','np_alt','np_factor','np_code'].forEach(i=>{ const e = document.getElementById(i); if(e) e.value=''; });
  document.getElementById('np_unit').value = 'পিস'; document.getElementById('np_low').value = 5;
  eEl('purchase','Prod').focus();
}
function saveQuickProduct(){
  const v = id => document.getElementById(id).value.trim();
  const name = v('np_name');
  if(!name){ alert('পণ্যের নাম দিন'); document.getElementById('np_name').focus(); return; }
  const alt = v('np_alt'), factor = Number(v('np_factor'))||0;
  if(alt && !(factor>0)){ alert('বিকল্প একক দিলে "১ বিকল্প = কত?" ঘরটাও দিতে হবে'); document.getElementById('np_factor').focus(); return; }
  const brand = v('np_brand'), size = v('np_size'), color = v('np_color');
  const dup = DB.products.find(x=>x.name.trim().toLowerCase()===name.toLowerCase() && (x.brand||'').toLowerCase()===brand.toLowerCase() && (x.size||'').toLowerCase()===size.toLowerCase() && (x.color||'').toLowerCase()===color.toLowerCase());
  if(dup){ toast('✅ এই পণ্য আগে থেকেই আছে — সেটাই বাছাই করা হলো'); closeQuickProduct(); entryPick('purchase', dup.id); return; }
  const id = genId();
  let code = v('np_code');
  if(code && codeTaken(code)){ alert('এই কোড ('+code+') আরেকটা পণ্যে আছে — অন্য কোড দিন বা খালি রাখুন (নিজে তৈরি হবে)'); document.getElementById('np_code').focus(); return; }
  if(!code) code = reserveProductCode();
  const data = {id, name, code, brand, size, color, shelf:v('np_shelf'), unit: v('np_unit')||'পিস', altUnit: alt, factor: alt?factor:0,
    stock:0, buyPrice: Number(v('np_buy'))||0, sellPrice: Number(v('np_sell'))||0, lowStock: Number(v('np_low'))||5};
  DB.products.push(data);                                   // সাথে সাথে তালিকায় আসে
  fireWrite(fsDB.collection('erp_products').doc(String(id)).set(data), 'নতুন পণ্য');
  logAudit('নতুন পণ্য (ক্রয় ফর্ম থেকে)', name);
  closeQuickProduct();
  entryPick('purchase', id);
  toast('✅ নতুন পণ্য যোগ হয়েছে: '+name);
}
function entryTyped(kind){
  const st = entryState[kind];
  st.productId = ''; st.navigated = false;
  eEl(kind,'Price').value = ''; eEl(kind,'Sub').value = ''; eEl(kind,'Info').innerHTML = ''; eEl(kind,'Msg').textContent = '';
  const sellEl = eEl(kind,'Sell'); if(sellEl){ sellEl.value=''; sellEl.placeholder='অপরিবর্তিত'; }
  const _u = eEl(kind,'Unit'); if(_u){ _u.classList.add('hidden'); _u.innerHTML=''; } st.unit='main';
  st.matches = productSuggestMatches(eEl(kind,'Prod').value);
  st.active = 0;
  entryRenderSugg(kind);
}
function entryKeydown(e, kind){
  const st = entryState[kind], cfg = ENTRY_CFG[kind], open = entrySuggOpen(kind);
  const txt = eEl(kind,'Prod').value.trim();
  if(e.key==='ArrowDown'){
    e.preventDefault();
    if(open) entrySetActive(kind, (st.active+1)%st.matches.length, true);
    else entryOpenList(kind);
  } else if(e.key==='ArrowUp'){
    if(open){ e.preventDefault(); entrySetActive(kind, (st.active-1+st.matches.length)%st.matches.length, true); }
  } else if(e.key==='Enter'){
    e.preventDefault();
    if(txt && !st.productId && typeof findProductByCode==='function' && findProductByCode(txt)){ entryScanCode(kind, txt, true); return; }   // বারকোড-গান/কোড লিখে Enter
    if(open && (txt || st.navigated)){ entryPick(kind, st.matches[st.active].id); }
    else if(st.productId){ const q = eEl(kind,'Qty'); q.focus(); q.select(); }
    else if(kind==='purchase' && txt && !st.matches.length){ openQuickProduct(); }
    else if(!txt && cfg.cart().length){ const pe = document.getElementById(cfg.paidId); if(pe){ pe.focus(); pe.select(); } }
  } else if(e.key==='Tab' && !e.shiftKey && open && !st.productId && txt){
    e.preventDefault(); entryPick(kind, st.matches[st.active].id);
  } else if(e.key==='Escape' && !eEl(kind,'Sugg').classList.contains('hidden')){
    e.stopPropagation(); entryHideSugg(kind);
  }
}
function entryPick(kind, id){
  const p = DB.products.find(x=>x.id==id); if(!p) return;
  const st = entryState[kind], cfg = ENTRY_CFG[kind];
  st.productId = p.id;
  eEl(kind,'Prod').value = productShort(p);
  entryHideSugg(kind);
  entrySetupUnit(kind, kind==='purchase' ? 'alt' : 'main');
  entrySetupTile(kind);
  eEl(kind,'Price').value = (kind==='purchase' || can('editPrice')) ? entryShownPrice(kind,p) : money(entryShownPrice(kind,p));
  const sellEl = eEl(kind,'Sell'); if(sellEl){ sellEl.value=''; sellEl.placeholder = money(p.sellPrice); }
  const qEl = eEl(kind,'Qty'); if(!Number(qEl.value)) qEl.value = 1;
  entryUpdateSub(kind);
  qEl.focus(); qEl.select();
}
function entryPerBase(p, shown, kind){   // নির্বাচিত এককের দাম → প্রতি-প্রধান-একক দাম
  const n = entryUnitName(kind), base = entryBase(p);
  return n===base ? Number(shown) : UE.priceFor(p, Number(shown), n, base, 6);
}
function entryPriceOf(kind){   // সবসময় প্রতি-প্রধান-এককের দাম ফেরত দেয়
  const p = entryProduct(kind);
  if(!p) return 0;
  if(kind==='purchase'){ const v = eEl(kind,'Price').value; return v===''||isNaN(Number(v)) ? p.buyPrice : entryPerBase(p, v, kind); }
  if(can('editPrice')){ const v = Number(eEl(kind,'Price').value); if(v>0) return entryPerBase(p, v, kind); }
  return entryPerBase(p, entryShownPrice(kind,p), kind);
}
function entryExtraQty(kind){ const ex = eEl(kind,'Extra'); return (ex && !ex.classList.contains('hidden')) ? (Number(ex.value)||0) : 0; }
function entryUpdateSub(kind){
  const p = entryProduct(kind);
  let sub = '';
  if(p){
    const qEnt = Number(eEl(kind,'Qty').value)||0, ex = entryExtraQty(kind);
    const main = UE.mul(entryPriceOf(kind), entryBaseQty(kind, qEnt), 2);
    // খুচরা অংশের দাম: ক্রয়ে একই প্রতি-একক দাম; বিক্রয়ে প্রধান এককের ডিফল্ট দাম
    const exPrice = kind==='purchase' ? entryPriceOf(kind) : entryUnitDefaultPrice('sale', p, entryBase(p));
    sub = money(r2(main + (ex>0 ? UE.mul(exPrice, ex, 2) : 0)));
  }
  eEl(kind,'Sub').value = sub;
  eEl(kind,'Info').innerHTML = entryInfoHtml(kind);
  entryCutPanel(kind);
}
/* ক্রয় করতে গিয়ে দাম বদলালে — নতুন "গড় ক্রয়মূল্য" (Weighted Average Cost) আগেই হিসাব করে দেখানো হয়:
   নতুন গড় = (পুরনো স্টক × পুরনো গড় + নতুন পরিমাণ × নতুন দাম) ÷ (মোট স্টক)
   এতে একই পণ্যের স্টক আলাদা না হয়েও লাভ-ক্ষতির হিসাব সঠিক থাকে। */
function purchaseProjection(){
  const st = entryState.purchase, p = st.productId ? DB.products.find(x=>x.id==st.productId) : null;
  if(!p) return null;
  const qty = entryBaseQty('purchase', Number(eEl('purchase','Qty').value)||0) + entryExtraQty('purchase');
  const price = entryPriceOf('purchase');
  const stockQty = Math.max(0, p.stock);
  const avg = (stockQty+qty)>0 ? (stockQty*p.buyPrice + qty*price)/(stockQty+qty) : price;
  const newSell = Number(eEl('purchase','Sell').value)||0;
  const sell = newSell>0 ? newSell : p.sellPrice;
  const sug = Math.ceil(p.buyPrice>0 ? avg*p.sellPrice/p.buyPrice : avg*1.1);
  return {p, qty, price, avg:Math.round(avg*100)/100, sell, newSell, margin:Math.round((sell-avg)*100)/100, pct: avg>0?(sell-avg)/avg*100:0, sug};
}
function entrySuggestSell(){
  const pr = purchaseProjection(); if(!pr) return;
  eEl('purchase','Sell').value = pr.sug;
  entryUpdateSub('purchase');
}
/* স্টক/পরিমাণকে বড় এককে ভেঙে দেখায় — যেমন ৪৩ পিস → "১০ বক্স + ৩ পিস • ১৭২ SFT" */
function stockBreakHtml(p, baseQty){
  const info = UE.unitsOf(p); const bulk = info.units.filter(u=>u.ratio>1 && u.name!==info.base).map(u=>u.name);
  if(!bulk.length && !info.units.some(u=>u.name==='SFT')) return '';
  const parts = bulk.length ? UE.breakdown(p, baseQty, bulk).filter(x=>x.qty!==0).map(x=>`${UE.round(x.qty,3)} ${esc(x.unit)}`).join(' + ') : '';
  const sft = info.units.some(u=>u.name==='SFT') ? UE.convert(p, baseQty, info.base, 'SFT', 2) : null;
  return [parts, sft!=null ? `${sft} SFT` : ''].filter(Boolean).join(' • ');
}
function entryInfoHtml(kind){
  const st = entryState[kind], p = entryProduct(kind);
  if(!p) return '';
  const f = entryFactor(kind), qEnt = Number(eEl(kind,'Qty').value)||0, uName = entryUnitName(kind), base = entryBase(p), ex = entryExtraQty(kind);
  const stockColor = p.stock<=0 ? 'var(--danger-text)' : (p.stock<=p.lowStock ? 'var(--amber-2)' : 'var(--success)');
  const brk = stockBreakHtml(p, p.stock);
  const altStock = brk ? ` (≈ ${brk})` : '';
  const stockTxt = `বর্তমান স্টক: <b style="color:${stockColor};">${p.stock} ${esc(p.unit||'')}</b>${altStock}`;
  const totalBase = (qEnt>0 ? entryBaseQty(kind, qEnt) : 0) + ex;
  const subTxt = qEnt>0 ? `<span class="info-sub"> • সাবটোটাল <b>${document.getElementById(ENTRY_CFG[kind].pre+'Sub').value||''}</b></span>` : '';
  let conv = '';
  if(qEnt>0 && (uName!==base || ex>0)){
    const eq = [`<b>${UE.round(totalBase,3)} ${esc(base)}</b>`];
    if(p.conv && p.conv.type==='tile'){ const t = UE.tileLinked(p,{pieces:totalBase}); eq.push(`<b>${t.sft} SFT</b>`); }
    conv = `<div style="margin-top:3px;">🔁 ${qEnt} ${esc(uName)}${ex>0?` + ${ex} ${esc(base)}`:''} = ${eq.join(' = ')} (স্টক/হিসাবে প্রধান এককে যাবে)</div>`;
    const fm = entryFractionMsg(p, totalBase, uName);
    if(fm && !(kind==='sale' && entryCutPlan('sale'))) conv += `<div style="color:var(--danger-text);font-weight:700;margin-top:3px;">⚠️ ${esc(fm)}</div>`;
  } else if(qEnt>0 && p.conv && p.conv.type==='tile'){
    const t = UE.tileLinked(p,{pieces:qEnt}); conv = `<div style="margin-top:3px;">🔁 ${qEnt} ${esc(base)} = <b>${t.sft} SFT</b>${t.fullBoxes?` (${t.fullBoxes} বক্স + ${t.loosePieces} পিস)`:''}</div>`;
  }
  if(kind==='sale' && Number(p.wholesaleSell)>0 && can('editPrice')){
    const wp = uName===base ? Number(p.wholesaleSell) : UE.priceFor(p, Number(p.wholesaleSell), base, uName, 2);
    conv += `<div style="margin-top:3px;">🏷️ পাইকারি: <b>${money(r2(wp))}/${esc(uName)}</b> <a href="#" onclick="entryUseWholesale('sale');return false;">[ব্যবহার করুন]</a></div>`;
  }
  if(kind==='sale'){
    const loss = entryPriceOf('sale') < p.buyPrice, mgr = hasAccess('manager');
    let h = `বিক্রয়মূল্য: <b>${money(p.sellPrice)}/${esc(p.unit)}</b>${uName!==base?` (<b>${money(entryShownPrice('sale',p))}/${esc(uName)}</b>)`:''} • ${stockTxt}${subTxt}`;
    if(mgr) h += ` • লাভ/${esc(p.unit)}: <b style="color:${loss?'var(--danger-text)':'var(--success)'};">${money(r2(entryPriceOf('sale')-p.buyPrice))}</b>`;
    h += conv;
    if(loss) h += `<div style="color:var(--danger-text);font-weight:700;margin-top:3px;">⚠️ বিক্রয়মূল্য ক্রয়মূল্যের চেয়ে কম — এই দামে বিক্রি করলে লোকসান হবে${mgr?'':' (ম্যানেজারকে জানান)'}</div>`;
    return h;
  }
  const pr = purchaseProjection();
  let h = `বর্তমান গড় ক্রয়মূল্য: <b>${money(p.buyPrice)}/${esc(p.unit)}</b> • বিক্রয়মূল্য: <b>${money(p.sellPrice)}/${esc(p.unit)}</b> • ${stockTxt}${subTxt}` + conv;
  if(pr && pr.qty>0){
    const col = pr.margin<=0 ? 'var(--danger-text)' : 'var(--success)';
    h += `<div style="margin-top:3px;">এই ক্রয়ের পর নতুন গড় ক্রয়মূল্য ≈ <b>${money(pr.avg)}/${esc(p.unit)}</b> • ${money(pr.sell)}-এ বিক্রি করলে লাভ/${esc(p.unit)}: <b style="color:${col};">${money(pr.margin)} (${pr.pct.toFixed(1)}%)</b></div>`;
    if(pr.margin<=0) h += `<div style="color:var(--danger-text);font-weight:700;margin-top:3px;">⚠️ এই দামে বিক্রয়মূল্য ≤ ক্রয়মূল্য — লোকসান! বিক্রয়মূল্য বাড়ান।</div>`;
    if(pr.newSell<=0 && Math.abs(pr.price-p.buyPrice)>0.0001 && pr.sug!==p.sellPrice){
      h += `<div style="margin-top:3px;">💡 দাম বদলেছে। আগের লাভের হার ঠিক রাখতে বিক্রয়মূল্য <a href="javascript:void(0)" onmousedown="event.preventDefault()" onclick="entrySuggestSell()" style="color:var(--teal-2);font-weight:800;text-decoration:underline;">${money(pr.sug)} বসান</a></div>`;
    }
  }
  return h;
}
function entryQtyKeydown(e, kind){
  if(e.key==='Enter'){
    e.preventDefault();
    if(kind==='purchase'){ const pe = eEl(kind,'Price'); pe.focus(); pe.select(); }  // ক্রয়ে দাম নিশ্চিত করে তারপর যোগ
    else entryAdd(kind);
  } else if(e.key==='ArrowUp'){ e.preventDefault(); eEl(kind,'Prod').focus(); }
  else if(e.key==='Backspace' && !e.target.value){ eEl(kind,'Prod').focus(); }
}
function entryPriceKeydown(e, kind){
  if(e.key==='Enter'){ e.preventDefault(); entryAdd(kind); }
}
function entryAdd(kind){
  const st = entryState[kind], cfg = ENTRY_CFG[kind];
  const msg = eEl(kind,'Msg'); msg.textContent = '';
  if(!st.productId){ msg.textContent = 'আগে তালিকা থেকে একটি পণ্য বাছাই করুন'; eEl(kind,'Prod').focus(); return false; }
  const p = DB.products.find(x=>x.id==st.productId);
  if(!p){ msg.textContent = 'পণ্যটি খুঁজে পাওয়া যায়নি'; return false; }
  const uName = entryUnitName(kind), base = entryBase(p);
  const qEnt = Number(eEl(kind,'Qty').value)||0;
  if(qEnt<=0){ msg.textContent = 'পরিমাণ ০ এর বেশি হতে হবে'; eEl(kind,'Qty').focus(); return false; }
  const exQty = entryExtraQty(kind);
  const cart = cfg.cart();
  const color = kind==='purchase' ? eEl(kind,'Color').value.trim() : '';
  const shelf = kind==='purchase' ? eEl(kind,'Shelf').value.trim() : '';

  // ---- দেখানো (এন্ট্রি-এককের) দাম ----
  let shown = 0, newSell = 0;
  if(kind==='sale'){
    shown = can('editPrice') ? (Number(eEl(kind,'Price').value)||0) : entryShownPrice(kind,p);
    if(!(shown>0)){ msg.textContent = 'দর (রেট) দিতে হবে — দর ছাড়া মেমো হবে না'; const pe = eEl(kind,'Price'); if(pe && can('editPrice')){ pe.focus(); pe.select(); } return false; }
  } else {
    const pv = eEl(kind,'Price').value;
    shown = pv==='' ? entryShownPrice(kind,p) : Number(pv);
    if(isNaN(shown) || shown<0){ msg.textContent = 'ক্রয়মূল্য সঠিক দিন'; eEl(kind,'Price').focus(); return false; }
    newSell = Number(eEl(kind,'Sell').value)||0;
  }
  // ---- লাইন-তালিকা: মূল পরিমাণ (+ খুচরা থাকলে প্রধান এককে দ্বিতীয় লাইন) ----
  let mainQty;
  try{ mainQty = UE.toBase(p, qEnt, uName, 6); }catch(e){ msg.textContent = 'একক রূপান্তর ব্যর্থ: '+e.message; return false; }
  const specs = [{qEnt, unit:uName, shown, qty:mainQty}];
  if(exQty>0){
    const exShown = kind==='purchase' ? UE.priceFor(p, shown, uName, base, 2) : entryUnitDefaultPrice('sale', p, base);
    specs.push({qEnt:exQty, unit:base, shown:exShown, qty:exQty});
  }
  const totalQty = UE.add(specs.reduce((a,x)=>UE.add(a,x.qty,6),0), 0, 6);
  const tile = isTileP(p);
  const lotSel = (kind==='sale' && tile) ? ((eEl('sale','Lot')||{}).value||'none') : 'none';
  const spp = tile ? TL.spp(p) : 0;
  const perBaseOf = (sh, un) => un!==base ? UE.priceFor(p, sh, un, base, 6) : Number(sh);
  const sftPriceOf = perBase => UE.priceFor(p, perBase, base, 'SFT', 2);

  // ---------- সর্বনিম্ন বিক্রয়মূল্য (প্রধান এককে) ----------
  if(kind==='sale' && Number(p.minSell)>0){
    const pb = perBaseOf(shown, uName);
    if(pb < Number(p.minSell) - 1e-9){
      if(!hasAccess('manager')){ msg.textContent = `দাম সর্বনিম্ন মূল্যের (${money(p.minSell)}/${base}) নিচে — ম্যানেজারের অনুমতি লাগবে`; return false; }
      if(!confirm(`⚠️ দাম ${money(r2(pb))}/${base} — সর্বনিম্ন মূল্য ${money(p.minSell)}/${base}-এর নিচে। তবুও যোগ করবেন?`)) return false;
    }
  }
  // ---------- রেমন্যান্ট বিক্রি (আলাদা স্টক, SFT-এ) ----------
  if(lotSel.startsWith('rem:')){
    const rem = (DB.remnants||[]).find(r=>r.id===lotSel.slice(4));
    if(!rem){ msg.textContent = 'রেমন্যান্টটি পাওয়া যায়নি'; return false; }
    if(uName!=='SFT'){ msg.textContent = 'রেমন্যান্ট SFT এককে বিক্রি হয় — একক "SFT" বাছুন'; return false; }
    if(exQty>0){ msg.textContent = 'রেমন্যান্টে "+খুচরা" দেওয়া যায় না'; return false; }
    const availR = UE.sub(rem.remainingSft, entryCartRemUse(rem.id), 4);
    if(qEnt > availR + 1e-9){ msg.textContent = `এই রেমন্যান্টে আর মাত্র ${availR} SFT আছে`; return false; }
    const perBase = perBaseOf(shown, 'SFT');
    cart.push({productId:p.id, qty:UE.div(qEnt, spp, 6), price:Number(perBase.toFixed(6)), buyPrice:UE.mul(rem.costPerSft||0, spp, 6), remnantId:rem.id, dispQty:qEnt, dispUnit:'SFT', dispPrice:r2(shown)});
  } else {
    // ---------- লট বাছাই (শেড/ব্যাচ) ও লট-স্টক যাচাই ----------
    let lot = null;
    if(lotSel.startsWith('lot:')){
      lot = TL.findLot(lotSel.slice(4));
      if(!lot){ msg.textContent = 'লটটি পাওয়া যায়নি'; return false; }
      const mis = TL.shadeMismatch(p, lot, cart);
      if(mis!=null && !confirm(`⚠️ এই স্লিপে এই পণ্যের আগের লাইন "শেড ${mis}"-এর, এখন "শেড ${lot.shade||'-'}" নিচ্ছেন। ভিন্ন শেডের টাইলস একসাথে দিলে রঙের তফাত হতে পারে। তবুও যোগ করবেন?`)) return false;
    }
    // ভগ্নাংশ-পিস: বিক্রয়ে টাইলস হলে কাটিং; অন্যথায় আটকানো
    const fm = entryFractionMsg(p, totalQty, uName + (exQty>0?` + ${exQty} ${base}`:''));
    let plan = null;
    if(fm){
      if(kind==='sale' && tile){
        plan = entryCutPlan('sale');
        const waste = Number((document.getElementById('saleEntCutWaste')||{}).value)||0;
        if(waste<0 || (plan && waste > UE.sub(spp, plan.partialSft, 4)+1e-9)){ msg.textContent = 'কাটার অপচয় অবশিষ্ট অংশের বেশি হতে পারে না'; return false; }
      } else { msg.textContent = `${qEnt} ${fm}`; eEl(kind,'Qty').focus(); return false; }
    }
    const needPieces = plan ? plan.fullPieces + 1 : totalQty;
    if(lot){
      const availL = UE.sub(lot.qty, entryCartLotUse(lot.id), 6);
      if(needPieces > availL + 1e-9){
        const others = TL.lotsOf(p.id).filter(l=>l.id!==lot.id).map(l=>`${TL.lotLabel(l)}: ${UE.sub(l.qty, entryCartLotUse(l.id),6)} পিস`).join(' | ');
        msg.textContent = `এই লটে (${TL.lotLabel(lot)}) আর ${availL} পিস আছে।${others?` অন্য লট: ${others} — লট বদলে আলাদা লাইনে যোগ করুন।`:''}`;
        return false;
      }
    } else if(tile && (TL.lotsOf(p.id).length || kind==='sale')){
      const availN = UE.sub(TL.unassigned(p), entryCartNoLotUse(p.id), 6);
      if(kind==='sale' && TL.lotsOf(p.id).length && needPieces > availN + 1e-9){ msg.textContent = `"লট ছাড়া" স্টকে আর ${availN} পিস আছে`; return false; }
    }
    // ---------- সাধারণ স্টক যাচাই (বিক্রয়): একই পণ্যের কার্টের সব লাইন + এই এন্ট্রি ----------
    if(kind==='sale'){
      const orig = editingSaleId ? currentSalesRows().find(x=>x.id===editingSaleId) : null;
      const origQty = orig ? orig.items.filter(it=>it.productId==p.id && !it.remnantId).reduce((s,it)=>s+(it.cut?it.cut.pieces:it.qty),0) : 0;
      const inCart = cart.filter(l=>l.productId==p.id && !l.remnantId).reduce((s,l)=>UE.add(s, l.cut?l.cut.pieces:l.qty, 6), 0);
      const avail = UE.sub(UE.add(p.stock, origQty, 6), inCart, 6);
      if(needPieces>avail){
        msg.textContent = `স্টক অপর্যাপ্ত! "${p.name}" আর সর্বোচ্চ ${Math.max(0,UE.round(avail,3))} ${p.unit||''} যোগ করা যাবে`;
        const q = eEl(kind,'Qty'); q.focus(); q.select(); return false;
      }
    }
    if(!window._noDupWarn && cart.some(l=>l.productId==p.id)){
      toast(`⚠️ "${p.name}" এই স্লিপে আগেই আছে — একই পণ্যের আরেকটি লাইন/পরিমাণ যোগ হলো`);
    }
    const lotFields = lot ? {lotId:lot.id, shade:lot.shade||'', batch:lot.batch||'', buyPrice:TL.lotCost(lot)} : {};
    const purchLot = (kind==='purchase' && tile) ? {shade:(eEl(kind,'Shade').value||'').trim(), batch:(eEl(kind,'Batch').value||'').trim()} : {};
    const pLotKey = (purchLot.shade||'')+'|'+(purchLot.batch||'');
    if(plan){
      // কাটা-বিক্রি: পূর্ণ পিস অংশ + কাটা অংশ (আলাদা লাইন)
      const perBase = perBaseOf(shown, uName), sftPrice = sftPriceOf(perBase);
      const baseCost = lot ? TL.lotCost(lot) : p.buyPrice;
      if(plan.fullPieces>0) cart.push({productId:p.id, qty:plan.fullPieces, price:Number(perBase.toFixed(6)), ...lotFields, buyPrice:baseCost, dispQty:UE.mul(plan.fullPieces, spp, 4), dispUnit:'SFT', dispPrice:sftPrice});
      cart.push({productId:p.id, qty:plan.soldPieceEq, price:Number(perBase.toFixed(6)), ...lotFields, buyPrice:baseCost, dispQty:plan.partialSft, dispUnit:'SFT', dispPrice:sftPrice,
        cut:{pieces:1, soldSft:plan.partialSft, remnantSft:plan.remnantSft, wasteSft:plan.wasteSft, spp, remnantPieceEq:plan.remnantPieceEq,
             location:((document.getElementById('saleEntCutLoc')||{}).value||'').trim(), size:((document.getElementById('saleEntCutSize')||{}).value||'').trim()}});
    } else specs.forEach(sp=>{
      const useAlt = sp.unit!==base;
      const perBase = useAlt ? UE.priceFor(p, sp.shown, sp.unit, base, 6) : Number(sp.shown);
      const price = Number(perBase.toFixed(6));
      const dispUnit = useAlt ? sp.unit : '';
      const idx = cart.findIndex(l=> l.productId==p.id && !l.cut && !l.remnantId && (kind==='sale' ? (Math.abs(salePriceOf(l,p)-price)<1e-6 && (l.dispUnit||'')===dispUnit && (l.lotId||'')===(lot?lot.id:'')) : ((l.color||'')===color && (l.shelf||'')===shelf && Number(l.price)===price && (Number(l.newSell)||0)===newSell && (l.dispUnit||'')===dispUnit && ((l.shade||'')+'|'+(l.batch||''))===pLotKey)));
      if(idx>=0){
        const l = cart[idx];
        l.qty = UE.add(l.qty, sp.qty, 6);
        if(l.dispUnit && l.dispUnit===dispUnit) l.dispQty = UE.add(l.dispQty||0, sp.qEnt, 6);
      } else {
        const line = kind==='sale' ? {productId:p.id, qty:sp.qty, ...(Math.abs(price-p.sellPrice)>1e-6?{price}:{}), ...lotFields} : {productId:p.id, qty:sp.qty, color, shelf, price, newSell, ...purchLot};
        if(useAlt){ line.dispQty = sp.qEnt; line.dispUnit = dispUnit; line.dispPrice = r2(sp.shown); }
        if(kind==='sale' && st.keepDesc && st.keepDesc.pid==p.id){ line.desc = st.keepDesc.desc; st.keepDesc = null; }
        cart.push(line);
      }
    });
  }
  entryReset(kind);
  ['Prod','Qty','Price','Sub'].forEach(x=>eEl(kind,x).value='');
  const exEl = eEl(kind,'Extra'); if(exEl){ exEl.value=''; exEl.classList.add('hidden'); }
  ['saleEntCutWaste','saleEntCutLoc','saleEntCutSize'].forEach(id=>{ const e=document.getElementById(id); if(e) e.value=''; });
  if(kind==='purchase'){ eEl(kind,'Color').value=''; eEl(kind,'Shelf').value=''; ['Shade','Batch'].forEach(x=>{ const e=eEl(kind,x); if(e) e.value=''; }); eEl(kind,'Sell').value=''; eEl(kind,'Sell').placeholder='অপরিবর্তিত'; }
  eEl(kind,'Info').innerHTML = '';
  cfg.renderList(); cfg.recalc();
  eEl(kind,'Prod').focus();
  return true;
}
/* সেভ করার আগে — এন্ট্রি বারে বাছাই করা কিন্তু "যোগ" না করা পণ্য থাকলে সেটা নিজেই যোগ হয়ে যায় */
function entryFlush(kind){
  const st = entryState[kind], txt = eEl(kind,'Prod')?.value.trim();
  if(!st.productId){
    if(txt){ eEl(kind,'Msg').textContent = `"${txt}" — তালিকা থেকে বাছাই করে ➕ যোগ করুন, অথবা লেখাটা মুছে দিন`; eEl(kind,'Prod').focus(); return false; }
    return true;
  }
  return entryAdd(kind);
}
function entryEditLine(kind, i){
  const cfg = ENTRY_CFG[kind], cart = cfg.cart(), line = cart[i]; if(!line) return;
  if(entryState[kind].productId || eEl(kind,'Prod').value.trim()){ if(!entryFlush(kind)) return; }
  const idx = cart.indexOf(line);
  cart.splice(idx,1);
  if(kind==='sale' && line.desc!=null) entryState.sale.keepDesc = {pid:line.productId, desc:line.desc};
  const p = DB.products.find(x=>x.id==line.productId);
  if(line.cut){ toast('✂️ কাটা লাইন এডিট করা যায় না — লাইনটি সরানো হলো, পরিমাণ নতুন করে দিন'); cfg.renderList(); cfg.recalc(); return; }
  entryReset(kind);
  entryState[kind].productId = line.productId;
  eEl(kind,'Prod').value = p ? productShort(p) : '';
  const unitUsed = (line.dispUnit && p && UE.findUnit(p, line.dispUnit)) ? line.dispUnit : 'main';
  entrySetupUnit(kind, unitUsed);
  const wasAlt = unitUsed!=='main';
  if(kind==='sale'){ const ls = eEl('sale','Lot'); if(ls && (line.lotId||line.remnantId)){ const want = line.remnantId ? 'rem:'+line.remnantId : 'lot:'+line.lotId; if(Array.from(ls.options).some(o=>o.value===want)) ls.value = want; } }
  eEl(kind,'Qty').value = wasAlt ? line.dispQty : line.qty;
  if(kind==='purchase'){
    eEl(kind,'Color').value = line.color||''; eEl(kind,'Shelf').value = line.shelf||'';
    { const sh = eEl(kind,'Shade'), bt = eEl(kind,'Batch'); if(sh && !sh.classList.contains('hidden')){ sh.value = line.shade||''; bt.value = line.batch||''; } }
    eEl(kind,'Price').value = wasAlt ? line.dispPrice : (line.price!=null ? line.price : (p?p.buyPrice:''));
    eEl(kind,'Sell').value = line.newSell>0 ? line.newSell : '';
    eEl(kind,'Sell').placeholder = p ? money(p.sellPrice) : 'অপরিবর্তিত';
  } else if(p){
    const shownP = wasAlt && line.dispPrice!=null ? line.dispPrice : salePriceOf(line,p);
    eEl(kind,'Price').value = can('editPrice') ? r2(shownP) : money(entryShownPrice(kind,p));
  }
  entryUpdateSub(kind);
  cfg.renderList(); cfg.recalc();
  const q = eEl(kind,'Qty'); q.focus(); q.select();
}
function cartRowsHtml(kind, cart){
  if(!cart.length) return '<div class="cart-empty">এখনো কোনো পণ্য যোগ হয়নি<br>উপরের বারে পণ্য ও পরিমাণ দিয়ে Enter চাপুন</div>';
  const cfg = ENTRY_CFG[kind];
  const delFn = kind==='sale' ? 'removeSaleLine' : 'removePurchaseLine';
  return cart.map((l,i)=>{
    const p = DB.products.find(x=>x.id==l.productId);
    const price = (kind==='purchase' && l.price!=null) ? Number(l.price) : (kind==='sale' ? salePriceOf(l,p) : (p ? cfg.price(p) : 0));
    const bits = p ? [p.brand, p.size, p.color].filter(Boolean).join(' ') : '';
    const extra = kind==='purchase'
      ? [l.color?('রং: '+l.color):'', l.shelf?('শেলফ: '+l.shelf):'', (l._landed!=null && Math.abs(l._landed-price)>0.005)?('ল্যান্ডেড দর: '+money(r2(l._landed))):'', l.newSell>0?('নতুন বিক্রয়মূল্য: '+money(l.newSell)):''].filter(Boolean).join(' • ') : '';
    return `<div class="cart-row">
      <div>
        <div class="cr-name">${i+1}. ${esc(p?p.name:'মুছে ফেলা পণ্য')}${bits?` <span class="sugg-bits">— ${esc(bits)}</span>`:''}${l.lotId?` <span class="sugg-bits">• শেড ${esc(l.shade||'-')} ব্যাচ ${esc(l.batch||'-')}</span>`:''}${(kind==='purchase'&&(l.shade||l.batch))?` <span class="sugg-bits">• শেড ${esc(l.shade||'-')} ব্যাচ ${esc(l.batch||'-')}</span>`:''}${l.cut?' <span class="sugg-bits">• ✂️ কাটা'+(l.cut.remnantSft>0?` (রেমন্যান্ট ${l.cut.remnantSft} SFT)`:'')+'</span>':''}${l.remnantId?' <span class="sugg-bits">• ✂️ রেমন্যান্ট</span>':''}</div>
        ${kind==='sale'?`<input class="cr-desc" type="text" maxlength="120" placeholder="বিবরণ" aria-label="বিবরণ" value="${esc(itemDesc(l))}" oninput="saleCart[${i}].desc=this.value" onkeydown="if(event.key==='Enter'){event.preventDefault();eEl('sale','Prod').focus();}">`:''}
        <div class="cr-meta">${l.dispUnit ? `${l.dispQty} ${esc(l.dispUnit)} (${l.qty} ${esc(p?p.unit||'':'')}) × ${money(l.dispPrice!=null?l.dispPrice:price)}/${esc(l.dispUnit)}` : `${money(r2(price))} × ${l.qty} ${esc(p?p.unit||'':'')}`}${extra?' • '+esc(extra):''}</div>
      </div>
      <div class="cr-sub">${money(r2(price*l.qty))}</div>
      <div class="cr-actions">
        <button type="button" class="icon-btn" onclick="entryEditLine('${kind}',${i})" title="এডিট (পরিমাণ/দাম বদলান)">✏️</button>
        <button type="button" class="icon-btn" onclick="${delFn}(${i})" title="মুছুন">🗑️</button>
      </div>
    </div>`;
  }).join('');
}
let saleSuggestCache = {}; // (পুরনো রেফারেন্সের জন্য — এখন ব্যবহৃত হয় না)
function renderSaleLines(){
  const box = document.getElementById('saleItemsBox'); if(!box) return;
  box.innerHTML = cartRowsHtml('sale', saleCart);
}
function removeSaleLine(i){ saleCart.splice(i,1); renderSaleLines(); calcSaleTotal(); eEl('sale','Prod')?.focus(); }
/* ডিসকাউন্ট % বা টাকা — দুটো ঘরই আছে, যেকোনো একটায় লিখলে অন্যটা
   স্বয়ংক্রিয়ভাবে হিসাব হয়ে যায় (changedField বলে দেয় কোনটা এইমাত্র বদলালো) */
function setField(id, val){ const e = document.getElementById(id); if(!e) return; if(e.tagName==='INPUT') e.value = val; else e.textContent = val; }
function calcSaleTotal(changedField){
  let subtotal = 0;
  saleCart.forEach(l=>{ if(l.productId){ const p = DB.products.find(x=>x.id==l.productId); if(p) subtotal += salePriceOf(l,p) * (l.qty||0); } });
  subtotal = r2(subtotal);
  setField('sf_subtotal', money(subtotal));

  const pctEl = document.getElementById('sf_discPct');
  const amtEl = document.getElementById('sf_discAmt');
  let pct = Number(pctEl?.value)||0;
  let amt = Number(amtEl?.value)||0;

  if(changedField==='pct'){
    pct = Math.max(0, Math.min(100, pct));
    amt = Math.round(subtotal * pct / 100);
    if(amtEl) amtEl.value = amt;
  } else if(changedField==='amt'){
    amt = Math.max(0, Math.min(subtotal, amt));
    pct = subtotal>0 ? Math.round((amt/subtotal)*10000)/100 : 0;
    if(pctEl) pctEl.value = pct;
  } else {
    // পণ্য/জমা পরিবর্তনের সময় — আগের % বজায় রেখে টাকা পুনঃগণনা
    amt = Math.round(subtotal * pct / 100);
    if(amtEl) amtEl.value = amt;
  }

  const grandTotal = Math.max(0, subtotal - amt);
  setField('sf_total', money(grandTotal));

  /* গ্রাহক সর্বমোটের চেয়ে বড় নোট/বেশি টাকা দিলে — বাকি কখনোই ঋণাত্মক দেখানো হয় না;
     বাড়তি অংশ আলাদাভাবে "ফেরত দিন" হিসেবে দেখানো হয়, আর হিসাবে (due/paid) সবসময়
     বাস্তবসম্মত (০ বা ধনাত্মক) মান থাকে — এভাবেই ঋণাত্মক-বাকির সমস্যাটা সমাধান হয়। */
  const paidRaw = Number(document.getElementById('sf_paid')?.value)||0;
  const due = Math.max(0, grandTotal - paidRaw);
  const changeBack = Math.max(0, paidRaw - grandTotal);
  setField('sf_due', money(due));
  const dueNode = document.getElementById('sf_due'); if(dueNode) dueNode.style.color = due>0 ? 'var(--warn-text)' : 'var(--success)';
  const changeRow = document.getElementById('sf_changeRow');
  if(changeRow){ if(changeBack>0){ changeRow.classList.remove('hidden'); setField('sf_change', money(changeBack)); } else changeRow.classList.add('hidden'); }

  return grandTotal;
}
function saveSale(){
  if(!entryFlush('sale')) return;
  const items = saleCart.filter(l=>l.productId && l.qty>0).map(l=>{
    const p = DB.products.find(x=>x.id==l.productId);
    const pr = salePriceOf(l,p);
    return {productId:p.id, qty:Number(l.qty), price:pr, buyPrice:(l.buyPrice!=null?Number(l.buyPrice):p.buyPrice), _stock:p.stock, _name:p.name,
      ...(l.lotId?{lotId:l.lotId, shade:l.shade||'', batch:l.batch||''}:{}), ...(l.cut?{cut:l.cut}:{}), ...(l.remnantId?{remnantId:l.remnantId}:{}), ...(l.dispUnit?{dispQty:l.dispQty,dispUnit:l.dispUnit,dispPrice:(l.dispPrice!=null?l.dispPrice:r2(pr*(p.factor>0?p.factor:1)))}:{}), desc:itemDesc(l).trim()};
  });
  if(!items.length){ alert('অন্তত একটি পণ্য যোগ করুন'); return; }
  // পরিমাণ ও দর (রেট) দুটোই বাধ্যতামূলক — না থাকলে মেমো সেভ হবে না
  const badLine = saleCart.filter(l=>l.productId).find(l=>{ const p = DB.products.find(x=>x.id==l.productId); return !(Number(l.qty)>0) || !(salePriceOf(l,p)>0); });
  if(badLine){ const bp = DB.products.find(x=>x.id==badLine.productId); alert(`"${bp?bp.name:'পণ্য'}" — পরিমাণ ও দর (রেট) দুটোই দিতে হবে, না হলে মেমো সেভ হবে না।`); return; }

  // এডিট মোডে হলে — এই বিক্রয়ে আগে যে পরিমাণ পণ্য ব্যবহার হয়েছিল সেটা প্রথমে
  // স্টকে ফেরত ধরে নিয়ে (সেভের সময় রিভার্স+পুনরায় প্রয়োগ হবে) এভেইলেবিলিটি চেক হয়
  const original = editingSaleId ? currentSalesRows().find(x=>x.id===editingSaleId) : null;
  if(original && original.items.some(it=>it.cut||it.remnantId)){ alert('কাটা টাইলস/রেমন্যান্টের লাইনসহ ভাউচার এডিট করা যায় না (স্টক ও রেমন্যান্ট মিলে যাবে না)। ভাউচারটি মুছে নতুন করে করুন।'); return; }
  const origQtyByProduct = {};
  if(original) original.items.forEach(it=>{ origQtyByProduct[it.productId] = (origQtyByProduct[it.productId]||0) + it.qty; });

  const needByProduct = {};
  items.forEach(it=>{ needByProduct[it.productId] = UE.add(needByProduct[it.productId]||0, it.remnantId ? 0 : (it.cut ? it.cut.pieces : it.qty), 6); });
  for(const it of items){
    if(it.remnantId) continue;
    const availableStock = it._stock + (origQtyByProduct[it.productId]||0);
    if(needByProduct[it.productId] > availableStock){ alert(`"${it._name}" এর স্টক অপর্যাপ্ত! সর্বোচ্চ পাওয়া যাবে: ${availableStock}`); return; }
  }
  const custId = Number(document.getElementById('sf_customer').value);
  const cust = DB.customers.find(c=>c.id===custId);
  if(!cust){ alert('এই ভাউচারের কাস্টমার মুছে ফেলা হয়েছে — তালিকা থেকে অন্য একজন কাস্টমার বেছে নিন।'); return; }
  const date = document.getElementById('sf_date').value || todayStr();
  const paidRaw = Number(document.getElementById('sf_paid').value)||0;
  const subtotal = r2(items.reduce((s,it)=>s+it.price*it.qty,0));
  const dOK = can('discount');
  const discountPercent = dOK ? Math.max(0, Math.min(100, Number(document.getElementById('sf_discPct').value)||0)) : 0;
  const discount = dOK ? Math.max(0, Math.min(subtotal, Number(document.getElementById('sf_discAmt').value)||0)) : 0;
  const total = subtotal - discount;
  const cogs = r2(items.reduce((s,it)=>s+it.buyPrice*it.qty,0));
  // গ্রাহক সর্বমোটের চেয়ে বেশি টাকা দিলে সেই বাড়তি অংশ "ফেরত" — ইনভয়েসে paid হিসেবে
  // কখনোই total-এর বেশি জমা হয় না, তাই due কখনো ঋণাত্মক হয় না এবং হিসাবে কোনো
  // অবাস্তব "নেগেটিভ বাকি" থেকে যায় না; ফেরত দেওয়া অংশ শুধু রেকর্ডের জন্য changeGiven-এ থাকে
  const paid = Math.min(paidRaw, total);
  const changeGiven = Math.max(0, paidRaw - total);
  const due = total - paid;
  const saleId = original ? original.id : genId();

  const batch = erpBatch(original ? (saleId+'~'+Date.now().toString(36)) : String(saleId));

  // ---- স্টক: পুরনো (এডিট হলে) + নতুন মিলিয়ে নিট পরিবর্তন — প্রতি পণ্যে একবারই আপডেট ----
  const netQtyChange = {}; // ধনাত্মক মানে স্টকে যোগ হবে
  const lotOf = it => it.lotId ? {shade:it.shade, batch:it.batch, cost:it.buyPrice} : undefined;
  if(original) original.items.forEach(it=>{ netQtyChange[it.productId] = UE.add(netQtyChange[it.productId]||0, it.qty, 6); });
  items.forEach(it=>{
    if(it.remnantId) return;                                   // রেমন্যান্ট বিক্রি পিস-স্টক বদলায় না
    const used = it.cut ? it.cut.pieces : it.qty;               // কাটা লাইনে কাটতে ব্যবহৃত পূর্ণ পিস
    netQtyChange[it.productId] = UE.sub(netQtyChange[it.productId]||0, used, 6);
  });
  Object.keys(netQtyChange).forEach(pid=>{
    const p = DB.products.find(x=>x.id==pid);
    if(p && netQtyChange[pid]!==0) batch.update(fsDB.collection('erp_products').doc(String(pid)), {stock: _incQ(netQtyChange[pid])});
  });
  // স্বচ্ছতার জন্য স্টক-লেজারে রিভার্স ও নতুন এন্ট্রি আলাদাভাবে লগ হয়
  if(original) original.items.forEach(it=>logStockMove(batch, {productId:it.productId, qty:it.qty, type:'sale-edit-revert', refType:'sale', refId:saleId, date:original.date, lot:lotOf(it)}));
  const cutDocs = [];
  items.forEach((it,ix)=>{
    if(it.remnantId){
      const rr = (DB.remnants||[]).find(r=>r.id===it.remnantId);
      logStockMove(batch, {productId:it.productId, qty:-it.qty, type:'remnant-sale', refType:'sale', refId:saleId, date, noStock:true});
      batch.guard(fsDB.collection('erp_remnants').doc(String(it.remnantId)), 'remainingSft', -(Number(it.dispQty)||0), 'রেমন্যান্ট স্টক', {});
      return;
    }
    if(it.cut){
      const c = it.cut, cutId = 'CUT-'+TL.safeId(saleId)+'-'+ix;
      it.cutId = cutId;
      logStockMove(batch, {productId:it.productId, qty:-c.pieces, type:'cutting', refType:'sale', refId:saleId, date, lot:lotOf(it)});
      logStockMove(batch, {productId:it.productId, qty:-it.qty, type:'sale', refType:'sale', refId:saleId, date, noStock:true});
      const remId = c.remnantSft>0 ? 'R-'+cutId : '';
      if(remId){
        logStockMove(batch, {productId:it.productId, qty:c.remnantPieceEq, type:'remnant-creation', refType:'sale', refId:saleId, date, noStock:true});
        batch.set(fsDB.collection('erp_remnants').doc(remId), {id:remId, productId:it.productId, shade:it.shade||'', batch:it.batch||'', lotId:it.lotId||'', sft:c.remnantSft, remainingSft:c.remnantSft,
          costPerSft: Math.round(it.buyPrice/c.spp*10000)/10000, location:c.location||'', size:c.size||'', status:'available', cutId, saleId, date, createdAt:new Date().toISOString(), by:currentUser?currentUser.name:''});
      }
      it.cut = {...c, remnantId:remId};
      cutDocs.push({id:cutId, saleId, productId:it.productId, lotId:it.lotId||'', shade:it.shade||'', batch:it.batch||'', pieces:c.pieces, spp:c.spp, soldSft:c.soldSft, remnantSft:c.remnantSft, wasteSft:c.wasteSft,
        wasteCost: Math.round(c.wasteSft*it.buyPrice/c.spp*100)/100, remnantId:remId, size:c.size||'', location:c.location||'', status:'active', date, by:currentUser?currentUser.name:'', createdAt:new Date().toISOString()});
      return;
    }
    logStockMove(batch, {productId:it.productId, qty:-it.qty, type: original?'sale-edit-apply':'sale', refType:'sale', refId:saleId, date, lot: it.lotId?{shade:it.shade, batch:it.batch}:undefined});
  });
  cutDocs.forEach(cd=>batch.set(fsDB.collection('erp_cutting').doc(cd.id), cd));

  // ---- কাস্টমার বাকি: পুরনো কাস্টমার থেকে রিভার্স (যদি থাকে), নতুন কাস্টমারে প্রয়োগ ----
  if(original && original.customerId===custId){
    batch.update(fsDB.collection('erp_customers').doc(String(custId)), {due: _inc(due - original.due)});
  } else {
    if(original){
      const oldCust = DB.customers.find(c=>c.id===original.customerId);
      if(oldCust) batch.update(fsDB.collection('erp_customers').doc(String(original.customerId)), {due: _inc(-original.due)});
    }
    batch.update(fsDB.collection('erp_customers').doc(String(custId)), {due: _inc(due)});
  }

  batch.set(fsDB.collection('erp_sales').doc(String(saleId)), {
    id:saleId, date, customerId:custId, customerName: cust.name,
    items: items.map(({productId,qty,price,buyPrice,dispQty,dispUnit,dispPrice,lotId,shade,batch,cut,cutId,remnantId,desc})=>({productId,qty,price,buyPrice, ...(desc?{desc}:{}), ...(dispUnit?{dispQty,dispUnit,dispPrice}:{}), ...(lotId?{lotId,shade,batch}:{}), ...(cut?{cut,cutId}:{}), ...(remnantId?{remnantId}:{})})), subtotal, discount, discountPercent,
    total, paid, due, cogs, changeGiven, ...readPayMethod('sf'),
    createdBy: original?original.createdBy:(currentUser?currentUser.name:''),
    createdByUsername: original?original.createdByUsername:(currentUser?currentUser.username:''),
    ...(original?{editedBy: currentUser?currentUser.name:'', editedAt: new Date().toISOString()}:{})
  });

  // ---- পরিসংখ্যান (দৈনিক/সর্বমোট) নিট আপডেট ----
  if(original && original.date===date){
    applyStatsDelta(batch, date, {totalSales: total-original.total, totalCogs: cogs-original.cogs});
  } else {
    if(original) applyStatsDelta(batch, original.date, {totalSales:-original.total, totalCogs:-original.cogs, salesCount:-1});
    applyStatsDelta(batch, date, {totalSales: total, totalCogs: cogs, salesCount: 1});
  }

  if(original) logAudit('বিক্রয় এন্ট্রি এডিট', `${refNo('INV', saleId)} — ${money(original.total)} → ${money(total)}`);
  closeModal();
  fireWrite(batch.commit(), original?'বিক্রয় এডিট':'বিক্রয় এন্ট্রি');
  editingSaleId = null;
}
function deleteSale(id){
  const _s0 = currentSalesRows().find(x=>x.id===id);
  if(_s0 && _s0.returnedTotal>0){ alert('এই ভাউচারে পণ্য ফেরত নেওয়া হয়েছে — তাই মোছা যায় না (স্টক দু-বার যোগ হয়ে যেত)।'); return; }
  const s = currentSalesRows().find(x=>x.id===id);
  if(!s) return;
  // কাটা লাইনের রেমন্যান্ট আংশিক/পুরো বিক্রি হয়ে গেলে ভাউচার মোছা যাবে না
  for(const it of s.items){
    if(it.cut && it.cut.remnantId){ const r = (DB.remnants||[]).find(x=>x.id===it.cut.remnantId); if(r && Number(r.remainingSft) < Number(r.sft)-1e-9){ alert('এই ভাউচারের কাটা অংশের রেমন্যান্ট ইতিমধ্যে (আংশিক) বিক্রি হয়েছে — তাই মোছা যায় না।'); return; } }
  }
  if(!confirm('এই বিক্রয় এন্ট্রি মুছে ফেলতে চান? (স্টক ফেরত যাবে)')) return;
  const batch = erpBatch(id+'~void'+Date.now().toString(36));
  const stockBack = {};
  s.items.forEach(it=>{
    const lot = it.lotId ? {shade:it.shade, batch:it.batch, cost:it.buyPrice} : undefined;
    if(it.remnantId){
      logStockMove(batch, {productId:it.productId, qty:it.qty, type:'sale-void', refType:'sale', refId:id, date:s.date, noStock:true});
      batch.guard(fsDB.collection('erp_remnants').doc(String(it.remnantId)), 'remainingSft', +(Number(it.dispQty)||0), 'রেমন্যান্ট', {status:'available'});
      return;
    }
    if(it.cut){
      stockBack[it.productId] = UE.add(stockBack[it.productId]||0, it.cut.pieces, 6);
      logStockMove(batch, {productId:it.productId, qty:it.cut.pieces, type:'sale-void', refType:'sale', refId:id, date:s.date, lot});
      logStockMove(batch, {productId:it.productId, qty:it.qty, type:'sale-void', refType:'sale', refId:id, date:s.date, noStock:true});
      if(it.cut.remnantId){
        logStockMove(batch, {productId:it.productId, qty:-it.cut.remnantPieceEq, type:'remnant-void', refType:'sale', refId:id, date:s.date, noStock:true});
        batch.guard(fsDB.collection('erp_remnants').doc(String(it.cut.remnantId)), 'remainingSft', -it.cut.remnantSft, 'রেমন্যান্ট', {status:'void'});
      }
      if(it.cutId) batch.update(fsDB.collection('erp_cutting').doc(String(it.cutId)), {status:'void', voidedAt:new Date().toISOString()});
      return;
    }
    stockBack[it.productId] = UE.add(stockBack[it.productId]||0, it.qty, 6);
    logStockMove(batch, {productId:it.productId, qty:it.qty, type:'sale-void', refType:'sale', refId:id, date: s.date, lot});
  });
  Object.keys(stockBack).forEach(pid=>{ if(DB.products.find(x=>x.id==pid)) batch.update(fsDB.collection('erp_products').doc(String(pid)), {stock: _incQ(stockBack[pid])}); });
  const cust = DB.customers.find(c=>c.id===s.customerId);
  if(cust) batch.update(fsDB.collection('erp_customers').doc(String(s.customerId)), {due: _inc(-s.due)});
  batch.delete(fsDB.collection('erp_sales').doc(String(id)));
  applyStatsDelta(batch, s.date, {totalSales: -s.total, totalCogs: -(s.cogs||0), salesCount: -1});
  logAudit('বিক্রয় এন্ট্রি মোছা', refNo('INV', id) + ' — ' + money(s.total));
  fireWrite(batch.commit(), 'বিক্রয় মোছা');
}
